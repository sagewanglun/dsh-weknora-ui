import test from 'node:test'
import assert from 'node:assert/strict'
import { createUnifiedTools } from '../unified-retrieval.js'
import { createSourceReader } from '../source-reader.js'
import { createManagementTools } from '../knowledge-management.js'
import { createWorkspaceControlTools } from '../workspace-control.js'
import { createTurnController } from '../conversation.js'
import { resolveToolScope } from '../knowledge-context.js'
import { normalizeRetrievalSettings } from '../retrieval-settings.js'

const session = { id: 'current', header: { cwd: process.cwd() } }
const exec = { agent: { id: 'agent', session }, signal: new AbortController().signal, callId: 'c1' }
function fixture() {
  const calls = []
  const chunks = Array.from({ length: 20 }, (_, i) => ({
    id: 'c' + i, knowledge_id: 'doc', knowledge_base_id: 'a', chunk_index: 80 - i,
    pre_chunk_id: i ? 'c' + (i - 1) : '', next_chunk_id: i < 19 ? 'c' + (i + 1) : '',
    content: '段' + i + '😀'.repeat(798) + (i === 19 ? '最后例外条款' : ''),
  }))
  const runtime = {
    configured: true,
    config: { knowledgeBaseIds: ['a', 'b'], maxChunkChars: 1200, toolPrefix: 'wk', requestTimeoutMs: 3000,
      apiKey: 'test-key', baseUrl: 'https://example.test/api/v1' },
    readerBaseUrl: 'http://127.0.0.1:62080',
    sessionLookup: id => id === session.id ? session : undefined,
    client: {
      async listKnowledgeBases() {
        calls.push('list')
        return [{ id: 'a', name: '研发', generated_profile: { gist: '内部研发', topics: ['发布'], typical_questions: ['如何灰度？'], error: 'private' } }, { id: 'b' }]
      },
      async getDocument(id) {
        calls.push('meta')
        return { id, knowledge_base_id: id === 'other' ? 'b' : 'a', title: '发布要求' }
      },
      async search(input) { calls.push(input); return [chunks[19]] },
      async listChunks({ page, pageSize }) {
        calls.push('chunks')
        return { page, pageSize, total: chunks.length, chunks: chunks.slice((page - 1) * pageSize, page * pageSize) }
      },
    },
    async wikiTransport(method, url, opts) {
      calls.push(url)
      return url.endsWith('search') ? { pages: [], data: [] } : {
        knowledge_base_id: 'a', slug: 'rules', title: '规范', content: 'Wiki',
        source_refs: ['doc|伪造的标题', 'other|不可见', 'doc|重复'],
      }
    },
  }
  const [search, read, list] = createUnifiedTools(runtime)
  return { runtime, calls, chunks, search, read, list }
}

test('last-clause hit uses the real chunk id and paged continuation never skips Unicode text', async () => {
  const { search, read, chunks } = fixture()
  const hit = (await search.execute({ query: '发布' }, exec)).evidence[0]
  assert.equal(hit.readAction.arguments.chunkId, 'c19')
  const detail = await read.execute(hit.readAction.arguments, exec)
  assert.match(detail.content, /最后例外条款/)
  assert.match(detail.content, /段18/)
  let result = await read.execute({ knowledgeId: 'doc' }, exec)
  assert.equal(result.truncated, true)
  assert.equal(result.hasMore, true)
  assert.ok(result.returnedChunks < 20)
  assert.match(result.rendered, /charOffset/)
  const rest = await read.execute(result.nextActions[0].arguments, exec)
  assert.equal(rest.hasMore, false)
  assert.equal(result.content + rest.content, chunks.map(row => row.content).join('\n\n'))
})

test('a single oversized hit can be resumed and an unrelated neighbour is rejected', async () => {
  const { runtime, read, chunks } = fixture()
  runtime.client.fetchJson = async path => ({ data: chunks.find(c => path.endsWith('/' + c.id)) })
  chunks[1].content = '😀'.repeat(24001) + '最后'
  const first = await read.execute({ knowledgeId: 'doc', chunkId: 'c1' }, exec)
  const second = await read.execute(first.nextActions[0].arguments, exec)
  const end = await read.execute(second.nextActions[0].arguments, exec)
  assert.equal(first.content + second.content + end.content, chunks[1].content)
  assert.equal(end.nextActions[0].arguments.chunkId, 'c2')
  chunks[2].knowledge_id = 'unrelated'
  await assert.rejects(read.execute({ knowledgeId: 'doc', chunkId: 'c1' }, exec), /chunk_not_in_document/)
})

test('profile data and Wiki originals are filtered and actionable in Native and PTC', async () => {
  const { runtime, read, list } = fixture()
  runtime.allowedKnowledgeBaseIds = ['a']
  const bases = await list.execute({}, exec)
  assert.equal(bases.count, 1)
  assert.match(bases.rendered, /内部研发.*发布.*如何灰度/)
  assert.doesNotMatch(JSON.stringify(bases), /private/)
  const wiki = await read.execute({ knowledgeBaseId: 'a', slug: 'rules' }, exec)
  assert.deepEqual(wiki.sourceRefs, ['doc|发布要求'])
  assert.match(read.output.render({}, wiki)[0].text, /wk_read_document.*knowledgeId.*doc/)
  assert.doesNotMatch(JSON.stringify(wiki), /不可见|伪造|other/)
  assert.equal((await read.execute(wiki.originals[0].readAction.arguments, exec)).knowledgeId, 'doc')
})

test('Wiki covers 51+ bases in bounded batches, reports failed ids and keeps usable results', async () => {
  const { runtime, search } = fixture()
  runtime.config.knowledgeBaseIds = Array.from({ length: 251 }, (_, i) => 'k' + i)
  let inFlight = 0, peak = 0, count = 0
  runtime.wikiTransport = async (method, url, { body }) => {
    count++
    peak = Math.max(peak, ++inFlight)
    await new Promise(resolve => setImmediate(resolve))
    inFlight--
    if (method === 'GET') throw new Error('failed_group')
    assert.ok(body.knowledge_base_ids.length <= 50)
    return { data: [{ slug: 'x', knowledge_base_id: body.knowledge_base_ids[0], title: '发布' }] }
  }
  const result = await search.execute({ query: '发布' }, exec)
  assert.equal(result.outcome, 'partial')
  assert.equal(count, 6)
  assert.equal(peak, 4)
  assert.equal(result.wiki.length, 5)
  assert.deepEqual(result.sources.wiki.failedQueries[0].knowledgeBaseIds, ['k250'])
  assert.match(result.rendered, /未完整覆盖的知识库：k250/)
})

test('a strong early match avoids low-specificity queries, exhaustive mode remains comparable', async () => {
  const { runtime, search } = fixture()
  const query = '团队的工作理念有哪些？如何做到文档先行？'
  runtime.wikiTransport = async () => ({ data: [{ slug: 'x', knowledge_base_id: 'a', title: query }] })
  const fast = await search.execute({ query }, exec)
  runtime.exhaustiveWiki = true
  const full = await search.execute({ query }, exec)
  assert.equal(fast.wikiQueries.length, 3)
  assert.ok(full.wikiQueries.length > 3)
  assert.equal(fast.wiki[0].title, full.wiki[0].title)
})

test('deployment ceiling survives settings changes and disjoint selection fails closed', async () => {
  const { runtime, calls, search } = fixture()
  runtime.allowedKnowledgeBaseIds = ['a']
  const draft = normalizeRetrievalSettings({ allowedKnowledgeBaseIds: ['b'] }, { allowedKnowledgeBaseIds: ['a'] })
  assert.deepEqual(draft.allowedKnowledgeBaseIds, ['a'])
  runtime.scope = { sessions: [{ sessionId: session.id, knowledgeBaseIds: ['b'] }] }
  await assert.rejects(search.execute({ query: 'x' }, exec), /no_knowledge_base_in_scope/)
  assert.deepEqual(calls, [])
})

test('local source link rechecks the issuing session, exact target and latest project binding', async () => {
  const { runtime, read, calls } = fixture()
  runtime.config.knowledgeBaseIds = ['b']
  runtime.scope = { projects: [{ path: process.cwd(), knowledgeBaseIds: ['a'] }] }
  runtime.client.fetchJson = async path => ({ data: await runtime.wikiTransport('GET', path) })
  const link = (await read.execute({ knowledgeId: 'doc' }, exec)).openUrl
  const wiki = (await read.execute({ knowledgeBaseId: 'a', slug: 'rules' }, exec)).openUrl
  async function status(url) {
    let status
    await createSourceReader(runtime)({ method: 'GET', url }, { writeHead(code) { status = code }, end() {} })
    return status
  }
  assert.equal(await status(link), 200)
  assert.equal(await status(wiki), 200)
  calls.length = 0
  assert.equal(await status(link.split('&ref=')[0]), 403)
  assert.equal(await status(link.replace('knowledgeId=doc', 'knowledgeId=other')), 403)
  runtime.scope.projects[0].knowledgeBaseIds = ['b']
  assert.equal(await status(link), 403)
  assert.equal(await status(wiki), 403)
  runtime.sessionLookup = () => undefined
  assert.equal(await status(link), 403)
  assert.equal(calls.length, 0)
})

function controller(runtime) {
  const handlers = {}
  runtime.turns = createTurnController({ on: (event, fn) => { handlers[event] = fn } }, runtime)
  const submit = (input) => runtime.turns.handle({ operation: 'set', sessionId: session.id, ...input })
  const step = async (turn, kind = 'user', signal = exec.signal) => {
    const messages = [{ id: 'm', source: { kind }, content: [{ type: 'text', text: 'private chat draft' }] }]
    return handlers['agent/pre-step']({ ...exec, turn, signal, messages }, async () => ({ kind: 'enter', messages }))
  }
  const event = (type, data = {}) => handlers['session/event'](session, { type, ...data })
  const end = turn => event('turn/end', { turn })
  return { submit, step, end, event }
}

test('browsing documents for the next turn ignores only the currently active turn policy', async (t) => {
  const { runtime } = fixture()
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    success: true, data: [{ id: 'doc-next', knowledge_base_id: 'b', title: '下一轮参考', parse_status: 'completed' }], total: 1, page: 1, page_size: 30,
  }), { status: 200, headers: { 'content-type': 'application/json' } }))
  const { submit, step } = controller(runtime)
  runtime.control = { enabled: true }
  await submit({ mode: 'off' })
  await step(1)
  const [api] = createWorkspaceControlTools(runtime)
  await assert.rejects(api.execute({ path: 'knowledge-bases' }, exec), /weknora_disabled_for_turn/)
  const result = await runtime.turns.handle({ operation: 'documents', sessionId: session.id, knowledgeBaseId: 'b' })
  assert.deepEqual(result, { ok: true, documents: [{ id: 'doc-next', title: '下一轮参考' }] })
})

test('outcomes stay with their turn and cancellation never records a failed lookup', async () => {
  const { runtime } = fixture()
  const { submit, step, end, event } = controller(runtime)
  await submit({ mode: 'required', knowledgeBaseIds: ['a'], query: '发布' })
  await step(1)
  assert.equal((await submit({ operation: 'status' })).outcome, 'found')
  await end(1)
  assert.equal((await submit({ operation: 'status' })).outcome, 'found')
  await event('turn/start', { turn: 2 })
  assert.equal((await submit({ operation: 'status' })).outcome, null)

  const abort = new AbortController()
  let lookupStarted
  const ready = new Promise(resolve => { lookupStarted = resolve })
  runtime.client.search = () => new Promise((resolve, reject) => {
    abort.signal.addEventListener('abort', () => reject(abort.signal.reason), { once: true })
    lookupStarted()
  })
  await submit({ mode: 'required', knowledgeBaseIds: ['a'], query: '发布' })
  const pending = step(3, 'user', abort.signal)
  await ready
  abort.abort(new Error('cancelled-by-user'))
  await assert.rejects(pending, /cancelled-by-user/)
  assert.equal((await submit({ operation: 'status' })).outcome, null)
})

test('off denies every plugin entry point for one user turn, then restores on-demand mode', async () => {
  const { runtime, search, read, list, calls } = fixture()
  const { submit, step, end } = controller(runtime)
  runtime.control = { enabled: true }
  await submit({ mode: 'off' })
  await step(1, 'runtime-context')
  assert.equal(runtime.turns.active(session.id), undefined)
  await step(2)
  const [create, docs, upload] = createManagementTools(runtime)
  const [api] = createWorkspaceControlTools(runtime)
  for (const [tool, args] of [[search, { query: 'x' }], [read, { knowledgeId: 'doc' }],
    [list, {}], [create, { name: 'Team' }], [docs, { knowledgeBaseId: 'a' }],
    [upload, { knowledgeBaseId: 'a', filePath: 'readme.md' }], [api, { path: 'knowledge-bases' }]]) {
    await assert.rejects(tool.execute(args, exec), /weknora_disabled_for_turn/)
  }
  end()
  assert.equal((await step(3)).messages.length, 1)
  assert.equal(calls.length, 0)
  assert.deepEqual(resolveToolScope(runtime, session.id).knowledgeBaseIds, ['a', 'b'])
})

test('required query runs exactly once, sends no draft and reports partial / failed lookup', async () => {
  const { runtime, calls } = fixture()
  const { submit, step, end } = controller(runtime)
  await assert.rejects(submit({ mode: 'required', query: ' ' }))
  await assert.rejects(submit({ mode: 'auto', knowledgeBaseIds: ['c'] }))
  await submit({ mode: 'required', knowledgeBaseIds: ['a'], query: '发布' })
  const first = await step(1)
  assert.match(first.messages[1].content[0].text, /候选资料.*\n.*wk_read_document/)
  assert.equal((await step(1)).messages.length, 1)
  assert.doesNotMatch(JSON.stringify(calls), /private chat draft/)
  assert.equal(calls.filter(row => row.query === '发布').length, 1)
  assert.deepEqual(resolveToolScope(runtime, session.id).knowledgeBaseIds, ['a'])
  end()
  assert.equal((await step(2)).messages.length, 1)
  runtime.wikiTransport = async () => { throw new Error('down') }
  await submit({ mode: 'required', query: '发布' })
  assert.match((await step(3)).messages[1].content[0].text, /部分结果/)
  end()
  runtime.client.search = async () => { throw new Error('private service error') }
  await submit({ mode: 'required', query: '发布' })
  assert.match((await step(4)).messages[1].content[0].text, /查阅失败/)
  assert.equal((await submit({ operation: 'status' })).outcome, 'failed')
})

test('document selection only reads the chosen in-scope document and never performs search', async () => {
  const { runtime, calls } = fixture()
  const { submit, step, end } = controller(runtime)
  await submit({ mode: 'required', knowledgeBaseIds: ['a'], knowledgeId: 'doc' })
  assert.match((await step(1)).messages[1].content[0].text, /发布要求/)
  assert.deepEqual(calls, ['meta', 'chunks'])
  end()
  await submit({ mode: 'required', knowledgeBaseIds: ['a'], knowledgeId: 'other' })
  assert.match((await step(2)).messages[1].content[0].text, /查阅失败/)
  assert.deepEqual(calls, ['meta', 'chunks', 'meta'])
})

test('scope checks and rejected, cancelled or missing approvals stop mutations before transport', async () => {
  const { runtime } = fixture()
  runtime.control = { enabled: true }
  const sent = []
  const deps = { fetchImpl: async () => { sent.push(true); throw new Error('network') } }
  const [create, docs, upload] = createManagementTools(runtime, deps)
  const [api] = createWorkspaceControlTools(runtime, deps)
  await assert.rejects(docs.execute({ knowledgeBaseId: 'c' }, exec), /not_in_session_scope/)
  await assert.rejects(upload.execute({ knowledgeBaseId: 'c', filePath: 'README.md' }, exec), /not_in_session_scope/)
  await assert.rejects(api.execute({ path: 'knowledge-bases' }, exec), /not_in_session_scope/)
  runtime.config.knowledgeBaseIds = []
  await assert.rejects(create.execute({ name: 'Docs' }, exec), /approval_unavailable/)
  for (const response of ['rejected', 'cancelled', 'unavailable']) {
    const approvals = []
    runtime.requestApproval = req => { approvals.push(req); return response }
    await assert.rejects(create.execute({ name: 'Docs' }, exec), /approval_/)
    await assert.rejects(upload.execute({ knowledgeBaseId: 'a', filePath: 'README.md' }, exec), /approval_/)
    await assert.rejects(api.execute({ method: 'DELETE', path: 'knowledge-bases/a' }, exec), /approval_/)
    assert.equal(approvals.length, 3)
    assert.match(approvals[1].reason, /README.md.*知识库 a/)
    assert.equal(approvals[2].callId, exec.callId)
    assert.match(approvals[2].reason, /DELETE.*knowledge-bases\/a/)
  }
  assert.deepEqual(sent, [])
})
