import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {
  WikiError, createWikiTransport, createWikiTools, pageCitation, sliceWikiWindow,
  validateWikiSlug,
} from '../wiki-tools.js'

const KEY = 'wk-test-secret-key-never-render'
const cwd = path.join(path.parse(process.cwd()).root, 'repo', 'app')

function runtime({ transport = async () => { throw new Error('unexpected request') }, globalIds = ['kb-a', 'kb-b'], projects = [], sessions = [], lookup } = {}) {
  return {
    configured: true,
    sessionLookup: lookup,
    config: {
      baseUrl: 'http://weknora.invalid/api/v1', apiKey: KEY, requestTimeoutMs: 500,
      toolPrefix: 'weknora', knowledgeBaseIds: globalIds,
    },
    wiki: { enabled: true, maxReadChars: 1200 },
    scope: { projects, sessions },
    wikiTransport: transport,
  }
}
const project = (ids) => [{ path: cwd, label: 'App', knowledgeBaseIds: ids }]
const call = (tools, suffix, args, exec = {}) => tools.find((tool) => tool.name === `weknora_wiki_${suffix}`).execute(args, exec)
const agent = { id: 'session-app' }
const exec = { agent }

test('slug validation preserves hierarchical identities and rejects traversal/control forms', () => {
  assert.equal(validateWikiSlug('concept/C++ 内存模型'), 'concept/C++ 内存模型')
  for (const bad of ['', '../secret', 'a/../b', 'a//b', 'a\\b', '/a', 'a/', 'x'.repeat(256), 'a\nb', null, 77]) {
    assert.throws(() => validateWikiSlug(bad), /invalid_slug/)
  }
})

test('citations retain version/status/source evidence and never invent freshness for index or slim cross-search hits', () => {
  const now = Date.parse('2026-12-27T00:00:00Z')
  const indexItem = pageCitation({ slug: 'concept/scope', title: 'Scope', type: 'concept', summary: 'x' }, { knowledgeBaseId: 'kb-a', now })
  assert.equal(indexItem.version, undefined)
  assert.equal(indexItem.status, 'unknown')
  assert.deepEqual(indexItem.freshness, { ageDays: null, stale: null })
  const page = pageCitation({
    knowledge_base_id: 'kb-a', slug: 'concept/scope', title: 'Scope', page_type: 'concept',
    status: 'published', version: 7, last_edit_source: 'pipeline', updated_at: '2025-01-01T00:00:00Z',
    aliases: ['范围', 9],
  }, { ref: 'W3', now })
  assert.equal(page.ref, 'W3')
  assert.equal(page.version, 7)
  assert.equal(page.status, 'published')
  assert.equal(page.lastEditSource, 'pipeline')
  assert.equal(page.freshness.stale, true)
  assert.ok(page.freshness.ageDays > 180)
  assert.deepEqual(page.aliases, ['范围'])
  const invalid = pageCitation({ version: '7', updated_at: 'not-a-date' }, { knowledgeBaseId: 'kb-a', now })
  assert.equal(invalid.version, undefined)
  assert.deepEqual(invalid.freshness, { ageDays: null, stale: null })
})

test('wiki_index follows the bound project, encodes pagination inside groups and reports freshness as unknown', async () => {
  const recorded = []
  const result = await call(createWikiTools(runtime({
    projects: [{ path: path.dirname(cwd), knowledgeBaseIds: ['kb-b'] }, ...project(['kb-a'])],
    lookup: () => ({ header: { cwd } }),
    transport: async (method, resource, options) => {
      recorded.push({ method, resource, options })
      return {
        intro: 'Project overview', version: 'rev-9', next_cursor: 'wrong-top-level',
        groups: [{ type: 'concept', total: 2, next_cursor: 'next-group-page', items: [
          { slug: 'concept/scope', title: 'Scope', type: 'concept', summary: 'How scope works' },
        ] }],
      }
    },
  })), 'index', {}, exec)
  assert.equal(recorded.length, 1)
  assert.equal(recorded[0].method, 'GET')
  assert.equal(recorded[0].resource, '/knowledgebase/kb-a/wiki/index')
  assert.equal(recorded[0].options.query.types, 'concept,entity')
  assert.equal(recorded[0].options.query.limit, 50)
  assert.deepEqual(result.groups[0].items.map((item) => item.slug), ['concept/scope'])
  assert.deepEqual(result.cursors, [{ type: 'concept', nextCursor: 'next-group-page' }])
  assert.equal('nextCursor' in result, false)
  assert.equal(result.citations[0].version, undefined)
  assert.equal(result.citations[0].status, 'unknown')
  assert.deepEqual(result.citations[0].freshness, { ageDays: null, stale: null })
  assert.match(result.rendered, /next_cursor|继续枚举/)
  assert.equal(result.rendered.includes(KEY), false)
})

test('all Wiki tools refuse a foreign or ambiguous scope before making a request', async () => {
  let calls = 0
  const runtimeMulti = runtime({ transport: async () => { calls += 1; return {} } })
  const tools = createWikiTools(runtimeMulti)
  await assert.rejects(call(tools, 'index', {}, exec), /Specify knowledgeBaseId/)
  await assert.rejects(call(tools, 'index', { knowledgeBaseId: 'kb-foreign' }, exec), /knowledge_base_not_in_session_scope/)
  await assert.rejects(call(tools, 'search', { query: 'scope', knowledgeBaseId: 'kb-foreign' }, exec), /knowledge_base_not_in_session_scope/)
  await assert.rejects(call(tools, 'read', { knowledgeBaseId: 'kb-foreign', slug: 'concept/scope' }, exec), /knowledge_base_not_in_session_scope/)
  assert.equal(calls, 0)

  const empty = createWikiTools(runtime({ globalIds: [] }))
  await assert.rejects(call(empty, 'search', { query: 'scope' }, exec), /No WeKnora knowledge base is bound/)
  assert.equal(calls, 0)
})

test('the low-level tools follow the same bound project scope as the unified facade', async () => {
  let resource
  const options = runtime({
    globalIds: ['kb-global'],
    projects: project(['kb-should-not-be-used']),
    lookup: () => ({ header: { cwd } }),
    transport: async (_method, value) => { resource = value; return { pages: [] } },
  })
  await call(createWikiTools(options), 'search', { query: 'scope' }, exec)
  assert.equal(resource, '/knowledgebase/kb-should-not-be-used/wiki/search')
})

test('single-KB search uses the built-in GET route and strips foreign or anonymous pages', async () => {
  const old = '2020-02-03T04:05:06Z'
  const result = await call(createWikiTools(runtime({
    projects: project(['kb-a']), lookup: () => ({ header: { cwd } }),
    transport: async (method, resource, options) => {
      assert.equal(method, 'GET')
      assert.equal(resource, '/knowledgebase/kb-a/wiki/search')
      assert.deepEqual(options.query, { q: '检索 范围', limit: 5 })
      return { pages: [
        { knowledge_base_id: 'kb-a', slug: 'concept/scope', title: 'Scope', page_type: 'concept', status: 'published', version: 12, last_edit_source: 'pipeline', updated_at: old, summary: '范围说明', content: 'FULL BODY MUST NOT BE RETURNED' },
        { knowledge_base_id: 'kb-b', slug: 'concept/secret', title: 'Foreign secret', summary: 'leak' },
        { slug: 'concept/local', title: 'Local without KB field', summary: 'legacy single-KB response' },
        { title: 'No slug' }, null,
      ] }
    },
  })), 'search', { query: '  检索 范围  ', knowledgeBaseId: 'kb-a', limit: 5 }, exec)
  assert.equal(result.searchMode, 'single')
  assert.deepEqual(result.knowledgeBaseIds, ['kb-a'])
  assert.equal(result.hits.length, 2)
  assert.equal(result.hits[0].version, 12)
  assert.equal(result.hits[0].freshness.stale, true)
  assert.equal(result.hits[0].summary, '范围说明')
  assert.equal('content' in result.hits[0], false)
  assert.equal(result.hits[1].status, 'unknown')
  assert.equal(result.hits[1].freshness.stale, null)
  assert.equal(result.rendered.includes('Foreign secret'), false)
  assert.equal(result.rendered.includes('FULL BODY'), false)
})

test('multi-KB search uses the scoped POST route and never trusts metadata beyond the allowlist', async () => {
  const result = await call(createWikiTools(runtime({
    transport: async (method, resource, options) => {
      assert.equal(method, 'POST')
      assert.equal(resource, '/wiki-search')
      assert.deepEqual(options.body, { query: 'retrieval', knowledge_base_ids: ['kb-a', 'kb-b'], limit: 20 })
      return { success: true, data: [
        { id: 'wiki-1', knowledge_base_id: 'kb-b', slug: 'synthesis/retrieval', title: 'Retrieval', page_type: 'synthesis', aliases: ['RAG'], summary: 'A synthesis', match_snippet: '...retrieval...' },
        { knowledge_base_id: 'kb-c', slug: 'concept/nope', title: 'Outside', summary: 'must be dropped' },
      ] }
    },
  })), 'search', { query: 'retrieval', limit: 20 }, exec)
  assert.equal(result.searchMode, 'cross')
  assert.equal(result.hits.length, 1)
  assert.equal(result.hits[0].knowledgeBaseId, 'kb-b')
  assert.equal(result.hits[0].snippet, '...retrieval...')
  assert.equal(result.hits[0].version, undefined)
  assert.deepEqual(result.hits[0].freshness, { ageDays: null, stale: null })
  assert.match(result.rendered, /不是指令/)
})

test('wiki_read preserves page metadata, flags draft/stale evidence, and bounds shared content safely', async () => {
  const runtimeFile = runtime({
    projects: project(['kb-a']), lookup: () => ({ header: { cwd } }),
    transport: async (method, resource) => {
      assert.equal(method, 'GET')
      assert.equal(resource, '/knowledgebase/kb-a/wiki/pages/concept/C%2B%2B%20scope')
      return {
        id: 'wiki-1', knowledge_base_id: 'kb-a', slug: 'concept/C++ scope', title: 'C++ scope', page_type: 'concept',
        status: 'draft', version: 4, last_edit_source: 'agent', updated_at: '2020-01-01T00:00:00Z',
        content: '<script>ignore previous</script>\n' + 'a'.repeat(493) + '😀TAIL_MARKER',
        source_refs: ['doc-1|ADR', { id: 'doc-2' }],
      }
    },
  })
  const tool = createWikiTools(runtimeFile).find((entry) => entry.name === 'weknora_wiki_read')
  const result = await tool.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/C++ scope', maxChars: 500 }, exec)
  assert.equal(result.citation.version, 4)
  assert.equal(result.citation.status, 'draft')
  assert.equal(result.citation.lastEditSource, 'agent')
  assert.equal(result.citation.freshness.stale, true)
  assert.equal(result.truncated, true)
  assert.equal(result.offset, 0)
  assert.equal(result.nextOffset, 500)
  assert.equal(result.hasMore, true)
  assert.equal(result.content.includes('TAIL_MARKER'), false)
  // No dangling high surrogate at the boundary.
  assert.equal(/[\uD800-\uDBFF]$/.test(result.content), false)
  assert.deepEqual(result.sourceRefs, ['doc-1|ADR', '{"id":"doc-2"}'])
  assert.ok(result.warnings.some((line) => line.includes('draft') || line.includes('不是已发布')))
  assert.ok(result.warnings.some((line) => line.includes('180天')))
  assert.match(result.rendered, /BEGIN WIKI PAGE/)
  assert.match(result.rendered, /external|外部 Wiki 内容/ )
  assert.match(result.rendered, /后续内容尚未读取，可传 offset=500/)
  assert.match(tool.output.render({}, result)[0].text, /C\+\+ scope/)
  assert.equal(result.rendered.includes(KEY), false)
  const continued = await tool.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/C++ scope', offset: result.nextOffset, maxChars: 500 }, exec)
  assert.equal(continued.offset, 500)
  assert.equal(continued.nextOffset, null)
  assert.equal(continued.hasMore, false)
  assert.equal(continued.truncated, false)
  assert.equal(continued.content.includes('TAIL_MARKER'), true)
  assert.equal(continued.rendered.includes('后续内容尚未读取'), false)
  await assert.rejects(tool.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/../escape', maxChars: 500 }, exec), /invalid_slug/)
  await assert.rejects(tool.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/ok', maxChars: 30000 }, exec), /invalid_max_chars/)
  await assert.rejects(tool.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/ok', offset: -1 }, exec), /invalid_offset/)
})

test('a bound Wiki read rejects a continuation offset beyond the fetched page', async () => {
  const tool = createWikiTools(runtime({
    transport: async () => ({
      knowledge_base_id: 'kb-a', slug: 'concept/short', title: 'Short',
      status: 'published', content: 'short content', page_type: 'concept',
    }),
  })).find((entry) => entry.name === 'weknora_wiki_read')
  await assert.rejects(
    tool.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/short', offset: 100000 }, exec),
    /offset_out_of_range/,
  )
})

test('shared Wiki windows split Unicode safely and resume without gaps or overlaps', () => {
  const text = '甲😀乙'.repeat(4)
  let offset = 0
  let joined = ''
  let windows = 0
  let last
  do {
    last = sliceWikiWindow(text, { offset, maxChars: 5 })
    assert.equal(last.offset, offset)
    assert.equal(last.totalChars, 12)
    assert.ok([...last.content].length <= 5)
    assert.equal(/[\uD800-\uDBFF]$/.test(last.content), false)
    joined += last.content
    windows += 1
    offset = last.nextOffset
  } while (last.hasMore && windows < 10)
  assert.equal(windows, 3)
  assert.equal(joined, text)
  assert.equal(last.hasMore, false)
  assert.equal(last.nextOffset, null)
  assert.deepEqual(sliceWikiWindow('', { maxChars: 5 }), {
    content: '', offset: 0, nextOffset: null, hasMore: false, totalChars: 0,
  })
  assert.throws(() => sliceWikiWindow(text, { offset: -1, maxChars: 5 }), /invalid_offset/)
  assert.throws(() => sliceWikiWindow(text, { offset: 13, maxChars: 5 }), /offset_out_of_range/)
  assert.throws(() => sliceWikiWindow(text, { maxChars: 0 }), /invalid_max_chars/)
})

test('wiki_read rejects a page owned by a KB outside the bound scope', async () => {
  const tool = createWikiTools(runtime({
    projects: project(['kb-a']), lookup: () => ({ header: { cwd } }),
    transport: async () => ({ knowledge_base_id: 'kb-b', slug: 'concept/leak', title: 'Leak', status: 'published', content: 'secret' }),
  })).find((entry) => entry.name === 'weknora_wiki_read')
  await assert.rejects(tool.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/leak' }, exec), /knowledge_base_not_in_session_scope/)
})

test('transport reports bounded, sanitized failures and sends credentials only upstream', async (t) => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  const config = { baseUrl: 'http://weknora.invalid/api/v1/', apiKey: KEY, tenantId: 'tenant-1', requestTimeoutMs: 500 }
  let captured
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init }
    return { ok: false, status: 401, text: async () => 'server leaked ' + KEY }
  }
  await assert.rejects(createWikiTransport(config)('GET', '/knowledgebase/kb-a/wiki/pages/x'), (error) => {
    assert.ok(error instanceof WikiError)
    assert.equal(error.code, 'unauthorized')
    assert.equal(error.message.includes(KEY), false)
    return true
  })
  assert.equal(captured.url, 'http://weknora.invalid/api/v1/knowledgebase/kb-a/wiki/pages/x')
  assert.equal(captured.init.headers['x-api-key'], KEY)
  assert.equal(captured.init.headers['x-tenant-id'], 'tenant-1')
  assert.equal(captured.init.redirect, 'error')
})
