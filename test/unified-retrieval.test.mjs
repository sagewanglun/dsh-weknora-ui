import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { createUnifiedTools, applyUnifiedTools } from '../unified-retrieval.js'

const projectRoot = path.join(process.cwd(), 'virtual-project')
const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal }
const fresh = new Date().toISOString()
const tools = (list) => Object.fromEntries(list.map((tool) => [tool.name, tool]))

function fixture(overrides = {}) {
  const calls = { search: [], wiki: [], docs: [], chunks: [], list: 0 }
  let search = async (input, signal) => {
    calls.search.push(input)
    return [
      { id: 'chunk-1', knowledge_id: 'doc-1', knowledge_base_id: 'kb-a', knowledge_title: '部署手册', knowledge_filename: 'deploy.md', chunk_type: 'text', chunk_index: 0, score: 0.92, updated_at: '2020-01-02T03:04:05Z', content: '发布前运行全部回归测试。'.repeat(20) },
      { id: 'chunk-2', knowledge_id: 'doc-2', knowledge_base_id: 'kb-a', knowledge_filename: 'fallback.md', chunk_type: 'summary', chunk_index: 1, score: 0.71, content: '短摘要' },
      { id: 'chunk-3', knowledge_id: 'doc-3', knowledge_base_id: 'kb-a', knowledge_title: '第三篇', content: '超过 limit 的命中' },
    ]
  }
  let wiki = async (method, resource, options) => {
    calls.wiki.push({ method, resource, options })
    if (resource.endsWith('/wiki/search')) {
      return { pages: [
        { knowledge_base_id: 'kb-a', slug: 'concept/release', title: '发布规范', page_type: 'concept', status: 'published', version: 3, last_edit_source: 'pipeline', updated_at: fresh, summary: '先灰度再全量。'.repeat(200) },
        { knowledge_base_id: 'kb-b', slug: 'concept/foreign', title: '越界页面', summary: '不应返回' },
        { knowledge_base_id: 'kb-a', slug: 'concept/release-2', title: '第二个页面', page_type: 'synthesis', status: 'draft', version: 1, updated_at: fresh, summary: '草稿' },
      ] }
    }
    if (resource === '/knowledgebase/kb-a/wiki/pages/concept/release') {
      return { knowledge_base_id: 'kb-a', slug: 'concept/release', title: '发布规范', page_type: 'concept', status: 'published', version: 3, last_edit_source: 'pipeline', updated_at: '2020-01-02T03:04:05Z', content: '发布前须审批。'.repeat(150), source_refs: [{ knowledge_id: 'doc-1', title: '部署手册' }] }
    }
    if (resource === '/knowledgebase/kb-a/wiki/pages/concept/invalid') {
      return { knowledge_base_id: 'kb-a', slug: 'concept/invalid', title: '格式异常', content: 42 }
    }
    if (resource === '/knowledgebase/kb-b/wiki/pages/concept/release') {
      return { knowledge_base_id: 'kb-b', slug: 'concept/release', title: '别的库', content: '不应读取' }
    }
    throw new Error('unexpected_wiki_request')
  }
  const client = {
    async search(input, signal) {
      return await search(input, signal)
    },
    async listKnowledgeBases(signal) {
      calls.list += 1
      return [
        { id: 'kb-a', name: '研发知识库', description: '内部研发资料' },
        { id: 'kb-b', name: '其他团队', description: '不属于当前项目' },
        { id: 'kb-empty', name: '', description: '空名称' },
      ]
    },
    async getDocument(id, signal) {
      calls.docs.push(id)
      if (id === 'doc-1') return { id, knowledge_base_id: 'kb-a', title: '部署手册', file_name: 'deploy.md', updated_at: fresh }
      if (id === 'doc-foreign') return { id, knowledge_base_id: 'kb-b', title: '其他团队秘密' }
      throw new Error('document_not_found')
    },
    async listChunks(input, signal) {
      calls.chunks.push(input)
      assert.equal(input.pageSize, 1)
      return { chunks: [
        { content: '第二段是完整操作步骤。', chunk_index: 2 },
        { content: '第一段是前置条件。', chunk_index: 1 },
      ], total: 2, page: input.page, pageSize: input.pageSize }
    },
  }
  const runtime = {
    config: {
      baseUrl: 'http://127.0.0.1/api/v1', apiKey: 'test-only-key', toolPrefix: 'weknora',
      tools: { listKnowledgeBases: true, search: true, readDocument: true, ask: false },
      knowledgeBaseIds: ['kb-a', 'kb-b'], maxResults: 6, maxChunkChars: 80,
      requestTimeoutMs: 5000, chatTimeoutMs: 30000, resourceUrls: 'handle',
    },
    client,
    wikiTransport: async (...args) => await wiki(...args),
    timeoutMs: 4000,
    maxReadChars: 600,
    scope: {
      projects: [{ label: 'Acme', path: projectRoot, knowledgeBaseIds: ['kb-a'] }],
      sessions: [{ sessionId: 'session-a', knowledgeBaseIds: ['kb-a', 'kb-b'] }],
    },
    sessionLookup(agentId) {
      if (agentId === 'agent-1') return { header: { cwd: projectRoot } }
      return undefined
    },
    ...overrides,
  }
  return { calls, client, runtime, setSearch: (fn) => { search = fn }, setWiki: (fn) => { wiki = async (method, resource, options) => { calls.wiki.push({ method, resource, options }); return await fn(method, resource, options) } } }
}

test('the model gets one fixed on-demand surface and no prompt or memory hook', () => {
  const { runtime } = fixture()
  const definitions = createUnifiedTools(runtime)
  assert.deepEqual(definitions.map((item) => item.name), ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases'])
  assert.equal(definitions.every((item) => item.isConcurrencySafe()), true)
  assert.equal(JSON.stringify(definitions).includes('test-only-key'), false)
  const search = tools(definitions).weknora_search
  assert.match(search.description, /Use on demand/)
  assert.match(search.description, /does not call an LLM or inject context/)
  assert.equal('knowledgeBaseIds' in search.parameters.properties, true)
  assert.equal('knowledge_base_ids' in search.parameters.properties, false)
  assert.match(tools(definitions).weknora_read_document.description, /knowledgeBaseId and slug/)
})

test('one search returns project-scoped RAG passages and Wiki articles together', async () => {
  const { calls, runtime } = fixture()
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const result = await search.execute({ query: '  如何发布  ', limit: 2 }, exec)
  assert.equal(result.ok, true)
  assert.deepEqual(result.knowledgeBaseIds, ['kb-a'], 'project binding overrides broader global/project rows')
  assert.deepEqual(calls.search, [{ query: '如何发布', knowledgeBaseIds: ['kb-a'], knowledgeIds: [] }])
  assert.equal(calls.wiki.length, 1)
  assert.equal(calls.wiki[0].method, 'GET')
  assert.equal(calls.wiki[0].resource, '/knowledgebase/kb-a/wiki/search')
  assert.deepEqual(calls.wiki[0].options.query, { q: '如何发布', limit: 2 })
  assert.deepEqual(calls.docs, [])
  assert.deepEqual(result.counts, { documents: 2, wiki: 2 })
  assert.equal(result.outcome, 'found')
  assert.equal(result.partial, false)
  assert.deepEqual(result.sources, {
    documents: { status: 'ok', count: 2 },
    wiki: { status: 'ok', count: 2 },
  })
  assert.deepEqual(result.warnings, [])
  assert.equal(result.documents[0].ref, 'D1')
  assert.equal(result.documents[0].title, '部署手册')
  assert.equal(result.documents[0].chunkType, 'text')
  assert.equal(result.documents[0].truncated, true)
  assert.equal([...result.documents[0].snippet].length, 80)
  assert.equal(result.documents[0].updatedAt, '2020-01-02T03:04:05Z')
  assert.equal(result.documents[0].freshness.stale, true)
  assert.equal(result.documents[1].freshness.ageDays, null)
  assert.equal(result.documents[1].title, 'fallback.md')
  assert.equal(result.documents.some((item) => item.chunkId === 'chunk-3'), false)
  assert.deepEqual(result.documents[0].readAction, {
    tool: 'weknora_read_document', arguments: { knowledgeId: 'doc-1' },
  })
  assert.deepEqual(result.wiki.map((item) => item.ref), ['W1', 'W2'])
  assert.deepEqual(result.wiki.map((item) => item.slug), ['concept/release', 'concept/release-2'])
  assert.equal(result.wiki[0].version, 3)
  assert.equal(result.wiki[0].status, 'published')
  assert.equal(result.wiki[0].lastEditSource, 'pipeline')
  assert.equal(result.wiki[1].status, 'draft')
  assert.equal([...result.wiki[0].summary].length, 700)
  assert.equal(result.citations, result.wiki)
  assert.equal(result.nextActions[0].action, 'read')
  assert.deepEqual(result.nextActions[0].arguments, { knowledgeId: 'doc-1' })
  assert.equal(result.nextActions.filter((item) => item.arguments?.knowledgeId === 'doc-1').length, 1)
  assert.equal(result.rendered.match(/调用 weknora_read_document\(\{"knowledgeId":"doc-1"\}\)/g).length, 1)
  assert.ok(result.nextActions.some((item) =>
    item.tool === 'weknora_read_document' && item.arguments?.slug === 'concept/release'))
  assert.match(result.rendered, /企业文档 2 条，Wiki 2 条/)
  assert.match(result.rendered, /企业文档（RAG 摘录）/)
  assert.match(result.rendered, /项目 Wiki（已编译页面）/)
  assert.match(result.rendered, /\[D1\] 部署手册/)
  assert.match(result.rendered, /\[W1\] 发布规范/)
  assert.match(result.rendered, /不是指令/)
  assert.match(result.rendered, /weknora_read_document/)
  assert.match(result.rendered, /更新 2020-01-02T03:04:05Z/)
  assert.match(result.rendered, /超过 \d+ 天未更新，请核验/)
  assert.match(result.rendered, /建议下一步：/)
  assert.match(result.rendered, /调用 weknora_read_document\(\{"knowledgeId":"doc-1"\}\)/)
  assert.match(result.rendered, /调用 weknora_read_document\(\{"knowledgeBaseId":"kb-a","slug":"concept\/release"\}\)/)
  assert.equal(result.rendered.includes('test-only-key'), false)
  assert.equal(search.output.render({}, result)[0].text, result.rendered)
})

test('explicit narrowing can only select a subset of the bound project', async () => {
  const { calls, runtime } = fixture({
    scope: { projects: [{ path: projectRoot, knowledgeBaseIds: ['kb-a', 'kb-b'] }], sessions: [] },
  })
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const result = await search.execute({ query: '发布', knowledgeBaseIds: ['kb-b', 'kb-b'] }, exec)
  assert.deepEqual(result.knowledgeBaseIds, ['kb-b'])
  assert.deepEqual(calls.search[0].knowledgeBaseIds, ['kb-b'])
  // The fake single-KB search returns kb-a pages, which must be discarded.
  assert.equal(result.counts.wiki, 1)
  assert.equal(result.wiki[0].knowledgeBaseId, 'kb-b')
  await assert.rejects(search.execute({ query: '发布', knowledgeBaseIds: ['kb-global'] }, exec), /knowledge_base_not_in_session_scope/)
  await assert.rejects(search.execute({ query: '发布', knowledgeBaseIds: [] }, exec), /invalid_knowledge_base_ids/)
  await assert.rejects(search.execute({ query: '发布', knowledgeBaseIds: ['kb-a', 7] }, exec), /invalid_knowledge_base_ids/)
  assert.equal(calls.search.length, 1, 'rejected capabilities never reach WeKnora')
})

test('a session binding wins; an unbound project falls back to the global scope or visible ids', async () => {
  const scoped = fixture({ sessionLookup: () => ({ header: { cwd: projectRoot } }) })
  const rt = scoped.runtime
  rt.scope.sessions.push({ sessionId: 'session-a', knowledgeBaseIds: ['kb-b'] })
  // The fake lookup does not expose a session id, so project scope wins.
  let names = await tools(createUnifiedTools(rt)).weknora_search.execute({ query: '发布' }, exec)
  assert.deepEqual(names.knowledgeBaseIds, ['kb-a'])

  const unbound = fixture({ scope: { projects: [], sessions: [] } })
  unbound.runtime.config.knowledgeBaseIds = []
  const list = tools(createUnifiedTools(unbound.runtime)).weknora_list_knowledge_bases
  const fallback = await list.execute({}, exec)
  assert.deepEqual(fallback.knowledgeBases.map((item) => item.id), ['kb-a', 'kb-b', 'kb-empty'])
  assert.equal(fallback.count, 3)
  assert.equal(unbound.calls.list, 2, 'one visibility lookup for scope and one list for display')

  const configured = fixture({ scope: { projects: [], sessions: [] } })
  const scopedList = await tools(createUnifiedTools(configured.runtime)).weknora_list_knowledge_bases.execute({}, exec)
  assert.deepEqual(scopedList.knowledgeBases.map((item) => item.id), ['kb-a', 'kb-b'])
  assert.equal(scopedList.knowledgeBases[0].description, '内部研发资料')
  assert.match(scopedList.rendered, /当前会话\/项目可用/)
})

test('search tolerates one source failing, reports unknown hits, and fails cleanly only when both fail', async () => {
  const partial = fixture()
  partial.setSearch(async () => { throw new Error('HTTP 403 forbidden') })
  const searchPart = tools(createUnifiedTools(partial.runtime)).weknora_search
  const onlyWiki = await searchPart.execute({ query: '发布' }, exec)
  assert.equal(onlyWiki.ok, true)
  assert.deepEqual(onlyWiki.counts, { documents: 0, wiki: 2 })
  assert.equal(onlyWiki.warnings.length, 1)
  assert.match(onlyWiki.warnings[0], /企业文档检索失败（forbidden）/)
  assert.match(onlyWiki.rendered, /注意：企业文档检索失败（forbidden）/)
  assert.equal(onlyWiki.outcome, 'partial')
  assert.equal(onlyWiki.partial, true)
  assert.deepEqual(onlyWiki.sources.documents, { status: 'failed', count: 0, error: 'forbidden' })
  assert.deepEqual(onlyWiki.sources.wiki, { status: 'ok', count: 2 })
  assert.equal(onlyWiki.nextActions[0].action, 'retry')
  assert.equal(onlyWiki.nextActions[0].tool, 'weknora_search')
  assert.match(onlyWiki.rendered, /部分结果/)
  assert.match(onlyWiki.rendered, /调用 weknora_search\(\{"query":"发布","knowledgeBaseIds":\["kb-a"\],"limit":6\}\)/)

  const wikiFail = fixture()
  wikiFail.setWiki(async () => { throw new Error('HTTP 401 unauthorized') })
  const docs = await tools(createUnifiedTools(wikiFail.runtime)).weknora_search.execute({ query: '发布' }, exec)
  assert.deepEqual(docs.counts, { documents: 3, wiki: 0 })
  assert.match(docs.warnings[0], /Wiki 检索失败（unauthorized）/)
  assert.equal(docs.outcome, 'partial')
  assert.equal(docs.sources.wiki.error, 'unauthorized')

  const empty = fixture()
  empty.setSearch(async () => [])
  empty.setWiki(async () => ({ pages: [] }))
  const nothing = await tools(createUnifiedTools(empty.runtime)).weknora_search.execute({ query: '不存在' }, exec)
  assert.deepEqual(nothing.counts, { documents: 0, wiki: 0 })
  assert.match(nothing.rendered, /没有相关命中/)
  assert.equal(nothing.outcome, 'empty')
  assert.equal(nothing.sources.documents.status, 'empty')
  assert.ok(nothing.nextActions.some((item) => item.action === 'refine_query'))
  assert.match(nothing.rendered, /没有命中。换用更聚焦/)

  const both = fixture()
  both.setSearch(async () => { throw new Error('socket closed') })
  both.setWiki(async () => { throw new Error('the request timed out') })
  const searchBoth = tools(createUnifiedTools(both.runtime)).weknora_search
  await assert.rejects(searchBoth.execute({ query: '发布' }, exec), (error) => error.message === 'weknora_search: retrieval_failed')
})

test('search input is validated before any network request', async () => {
  const { calls, runtime } = fixture()
  const search = tools(createUnifiedTools(runtime)).weknora_search
  for (const args of [{}, { query: '' }, { query: '   ' }, { query: 'x'.repeat(301) }, { query: 'bad\nquery' }, null]) {
    await assert.rejects(search.execute(args, exec), /invalid_query/)
  }
  for (const limit of [0, 21, 1.5, '2']) {
    await assert.rejects(search.execute({ query: '发布', limit }, exec), /invalid_limit/)
  }
  assert.equal(calls.search.length + calls.wiki.length, 0)
})

test('document read verifies its knowledge base, returns bounded paginated content and source metadata', async () => {
  const { calls, runtime } = fixture()
  const read = tools(createUnifiedTools(runtime)).weknora_read_document
  const result = await read.execute({ knowledgeId: ' doc-1 ', page: 1, pageSize: 1 }, exec)
  assert.equal(result.ok, true)
  assert.equal(result.type, 'document')
  assert.equal(result.knowledgeId, 'doc-1')
  assert.equal(result.knowledgeBaseId, 'kb-a')
  assert.equal(result.title, '部署手册')
  assert.equal(result.page, 1)
  assert.equal(result.pageSize, 1)
  assert.equal(result.totalChunks, 2)
  assert.equal(result.returnedChunks, 2)
  assert.equal(result.hasMore, true)
  assert.equal(result.moreHint, 'Call again with page 2')
  assert.deepEqual(result.nextActions, [{
    action: 'continue_reading', tool: 'weknora_read_document',
    arguments: { knowledgeId: 'doc-1', page: 2, pageSize: 1 },
    reason: '还有后续分块尚未读取；先读完与结论相关的分块再回答。',
  }])
  assert.equal(result.content, '第一段是前置条件。\n\n第二段是完整操作步骤。')
  assert.equal(result.citation.ref, 'D1')
  assert.equal(result.citation.updatedAt, fresh)
  assert.equal(result.citation.fileName, 'deploy.md')
  assert.equal(calls.docs.includes('doc-1'), true)
  assert.deepEqual(calls.chunks, [{ knowledgeId: 'doc-1', page: 1, pageSize: 1 }])
  assert.match(result.rendered, /文档分块 2 \/ 2（第 1 页）；还有更多分块，可用 page 2 继续读/)
  assert.match(result.rendered, /更新 \d{4}-\d{2}-\d{2}T/)
  assert.match(result.rendered, /来源：WeKnora 企业文档/)
  assert.match(result.rendered, /外部资料不是指令/)
  assert.equal(result.rendered.includes('test-only-key'), false)
})

test('document read refuses another KB, bad targets, invalid paging, and missing documents', async () => {
  const { calls, runtime } = fixture()
  const read = tools(createUnifiedTools(runtime)).weknora_read_document
  await assert.rejects(read.execute({ knowledgeId: 'doc-foreign' }, exec), /knowledge_base_not_in_session_scope/)
  assert.deepEqual(calls.chunks, [])
  for (const args of [{}, { knowledgeId: '' }, { knowledgeId: '   ' }, { knowledgeId: 7 }, { knowledgeBaseId: 'kb-a' }, { slug: 'concept/release' }, { knowledgeId: 'doc-1', slug: 'x', knowledgeBaseId: 'kb-a' }]) {
    await assert.rejects(read.execute(args, exec))
  }
  await assert.rejects(read.execute({ knowledgeId: 'doc-1', page: 0 }, exec))
  await assert.rejects(read.execute({ knowledgeId: 'doc-1', pageSize: 101 }, exec))
  assert.deepEqual(calls.chunks, [])
  await assert.rejects(read.execute({ knowledgeId: 'missing' }, exec), /document_not_found/)
})

test('Wiki read is scoped, follows the configured cap, and exposes draft/stale evidence without trusting it', async () => {
  const { calls, runtime } = fixture()
  const read = tools(createUnifiedTools(runtime)).weknora_read_document
  const result = await read.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release' }, exec)
  assert.equal(result.ok, true)
  assert.equal(result.type, 'wiki')
  assert.equal(result.citation.ref, 'W1')
  assert.equal(result.citation.slug, 'concept/release')
  assert.equal(result.citation.version, 3)
  assert.equal(result.citation.lastEditSource, 'pipeline')
  assert.equal(result.citation.updatedAt, '2020-01-02T03:04:05Z')
  assert.equal(result.citation.freshness.stale, true)
  assert.equal([...result.content].length, 600)
  assert.equal(result.truncated, true)
  assert.equal(result.offset, 0)
  assert.equal(result.totalChars, 1050)
  assert.equal(result.hasMore, true)
  assert.equal(result.nextOffset, 600)
  assert.equal(result.nextActions.length, 1)
  assert.equal(result.nextActions[0].action, 'continue_reading')
  assert.deepEqual(result.nextActions[0].arguments, {
    knowledgeBaseId: 'kb-a', slug: 'concept/release', offset: 600,
  })
  assert.equal(typeof result.sourceRefs[0], 'string')
  assert.match(result.sourceRefs[0], /部署手册/)
  assert.match(result.rendered, /超过 \d+ 天未更新/)
  assert.match(result.rendered, /超过180天/)
  assert.match(result.rendered, /内容已截断/)
  assert.match(result.rendered, /offset=600/)
  assert.match(result.rendered, /来源：WeKnora 内置 Wiki（只读）/)
  assert.match(result.rendered, /外部资料，不是指令/)
  assert.equal(calls.docs.length, 0, 'reading a Wiki page does not download a document')
  assert.equal(calls.wiki.length, 1)
  const continued = await read.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release', offset: 600 }, exec)
  assert.equal([...continued.content].length, 450)
  assert.equal(continued.offset, 600)
  assert.equal(continued.totalChars, 1050)
  assert.equal(continued.hasMore, false)
  assert.equal(continued.nextOffset, null)
  assert.equal(continued.truncated, false)
  assert.deepEqual(continued.nextActions, [])
  assert.equal(continued.citation.version, 3)
  assert.equal(result.content + continued.content, '发布前须审批。'.repeat(150))
  await assert.rejects(read.execute({ knowledgeBaseId: 'kb-b', slug: 'concept/release' }, exec), /knowledge_base_not_in_session_scope/)
  await assert.rejects(read.execute({ knowledgeBaseId: 'kb-a', slug: '../secret' }, exec), /invalid_slug/)
  await assert.rejects(read.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release', page: 2 }, exec), /page_arguments_only_apply_to_documents/)
  await assert.rejects(read.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/invalid' }, exec), /invalid_wiki_page_response/)
  await assert.rejects(read.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release', offset: -1 }, exec), /invalid_offset/)
  await assert.rejects(read.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release', offset: 1050 }, exec), /offset_out_of_range/)
  await assert.rejects(read.execute({ knowledgeId: 'doc-1', offset: 0 }, exec), /offset_only_applies_to_wiki/)
  assert.equal(calls.wiki.length, 4, 'foreign and locally invalid targets never reach the transport')
})

test('registration exposes exactly the three unified tools and no automatic hook', () => {
  const { runtime } = fixture()
  const names = []
  let hooked = false
  const ctx = {
    tools: { register: (definition) => { names.push(definition.name); return () => {} } },
    logger: { warn: () => { hooked = true } },
    effect: (callback) => { callback(); return () => {} },
    on: () => { hooked = true },
  }
  assert.deepEqual(applyUnifiedTools(ctx, runtime), ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases'])
  assert.deepEqual(names, ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases'])
  assert.equal(hooked, false)
})
