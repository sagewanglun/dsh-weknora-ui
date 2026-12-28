import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { createUnifiedTools, applyUnifiedTools } from '../unified-retrieval.js'

const projectRoot = path.join(process.cwd(), 'virtual-project')
const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal }
const fresh = new Date().toISOString()
const tools = (list) => Object.fromEntries(list.map((tool) => [tool.name, tool]))

function fixture(overrides = {}) {
  const calls = { search: [], fetch: [], wiki: [], docs: [], chunks: [], list: 0 }
  let search = async (input, signal) => {
    calls.search.push(input)
    return [
      { id: 'chunk-1', knowledge_id: 'doc-1', knowledge_base_id: 'kb-a', knowledge_title: '部署手册', knowledge_filename: 'deploy.md', knowledge_description: '部署流程摘要', chunk_type: 'text', chunk_index: 0, score: 0.92, updated_at: '2020-01-02T03:04:05Z', content: '发布前运行全部回归测试。'.repeat(20), matched_content: '发布前要做哪些检查？', source_locators: [
        { type: 'pdf', page: 7, title: '部署手册 PDF', bbox: [0.1, 0.2, 0.5, 0.3] },
        { type: 'sheet', sheet: '发布项', row_start: 3, row_end: 4, title: '发布检查表' },
        { type: 'text', start: 0, end: 12 },
        { type: 'pdf', page: -1 },
        { type: 'unknown', mapping: 'must-not-leak' },
      ] },
      { id: 'chunk-2', knowledge_id: 'doc-2', knowledge_base_id: 'kb-a', knowledge_filename: 'fallback.md', chunk_type: 'summary', chunk_index: 1, score: 0.71, content: '短摘要' },
      { id: 'chunk-3', knowledge_id: 'doc-1', knowledge_base_id: 'kb-a', knowledge_title: '部署手册', knowledge_filename: 'deploy.md', chunk_type: 'text', chunk_index: 2, score: 0.85, content: '第二步由值班同学观察灰度指标。' },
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
      if (id === 'doc-1') return { id, knowledge_base_id: 'kb-a', title: '部署手册', file_name: 'deploy.md', description: '部署流程摘要', updated_at: fresh, secret_field: 'must-not-leak' }
      if (id === 'doc-foreign') return { id, knowledge_base_id: 'kb-b', title: '其他团队秘密' }
      throw new Error('document_not_found')
    },
    async listChunks(input, signal) {
      calls.chunks.push(input)
      assert.equal(input.pageSize, 1)
      return { chunks: [
        { id: 'chunk-1', knowledge_id: 'doc-1', knowledge_base_id: 'kb-a', content: '第二段是完整操作步骤。', chunk_index: 2 },
        { id: 'chunk-2', knowledge_id: 'doc-1', knowledge_base_id: 'kb-a', content: '第一段是前置条件。', chunk_index: 1 },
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
  assert.equal(calls.wiki.length, 2, 'retains the original query and adds a focused Wiki term')
  assert.equal(calls.wiki[0].method, 'GET')
  assert.equal(calls.wiki[0].resource, '/knowledgebase/kb-a/wiki/search')
  assert.deepEqual(calls.wiki[0].options.query, { q: '如何发布', limit: 3 })
  assert.deepEqual(calls.wiki[1].options.query, { q: '发布', limit: 3 })
  assert.deepEqual(calls.docs, ['doc-1', 'doc-2'])
  assert.deepEqual(result.counts, { documents: 2, wiki: 2 })
  assert.equal(result.outcome, 'found')
  assert.equal(result.partial, false)
  assert.deepEqual(result.sources, {
    documents: { status: 'ok', count: 2 },
    wiki: { status: 'ok', count: 2, queries: ['如何发布', '发布'] },
  })
  assert.deepEqual(result.warnings, [])
  assert.equal(result.documents[0].ref, 'D1.1')
  assert.equal(result.documents[0].cardRef, 'D1')
  assert.equal(result.documents[0].title, '部署手册')
  assert.equal(result.documents[0].chunkType, 'text')
  assert.equal(result.documents[0].truncated, true)
  assert.equal([...result.documents[0].snippet].length, 80)
  assert.equal(result.documents[0].updatedAt, fresh, 'verified metadata supersedes stale search metadata')
  assert.equal(result.documents[0].freshness.stale, false)
  assert.equal(result.documents[1].freshness.ageDays, null)
  assert.equal(result.documents[1].title, 'fallback.md')
  assert.equal(result.documents.some((item) => item.chunkId === 'chunk-3'), false)
  assert.deepEqual(result.documents[0].readAction, {
    tool: 'weknora_read_document', arguments: { knowledgeId: 'doc-1', chunkId: 'chunk-1', context: 1 },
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
  assert.deepEqual(result.nextActions[0].arguments, { knowledgeId: 'doc-1', chunkId: 'chunk-1', context: 1 })
  assert.equal(result.nextActions.filter((item) => item.arguments?.knowledgeId === 'doc-1').length, 1)
  assert.equal(result.rendered.match(/调用 weknora_read_document\(\{"knowledgeId":"doc-1","chunkId":"chunk-1","context":1\}\)/g).length, 1)
  assert.ok(result.nextActions.some((item) =>
    item.tool === 'weknora_read_document' && item.arguments?.slug === 'concept/release'))
  assert.match(result.rendered, /企业文档 2 条，Wiki 2 条/)
  assert.match(result.rendered, /企业文档证据卡（RAG 摘录，按文档聚合）/)
  assert.match(result.rendered, /项目 Wiki（已编译页面，字面召回后按相关性合并）/)
  assert.match(result.rendered, /\[D1\] 部署手册/)
  assert.match(result.rendered, /\[W1\] 发布规范/)
  assert.match(result.rendered, /不是指令/)
  assert.match(result.rendered, /weknora_read_document/)
  assert.match(result.rendered, new RegExp(`更新 ${fresh}`))
  assert.match(result.rendered, /排序分仅表示本次召回\/融合后的排序，不是正确答案或答案存在的概率/)
  assert.match(result.rendered, /命中或 found 仅表示有召回候选/)
  assert.match(result.rendered, /Wiki 聚焦召回词：发布/)
  assert.match(result.rendered, /PDF《部署手册 PDF》 第 7 页（区域框）/)
  assert.match(result.rendered, /表格《发布检查表》 发布项 第 3–4 行/)
  assert.match(result.rendered, /原文文本 字符 0–12/)
  assert.match(result.rendered, /命中问题：发布前要做哪些检查？/)
  assert.match(result.rendered, /文档摘要：部署流程摘要/)
  assert.equal(result.rendered.includes('must-not-leak'), false)
  assert.match(result.rendered, /建议下一步：/)
  assert.match(result.rendered, /调用 weknora_read_document\(\{"knowledgeId":"doc-1","chunkId":"chunk-1","context":1\}\)/)
  assert.match(result.rendered, /调用 weknora_read_document\(\{"knowledgeBaseId":"kb-a","slug":"concept\/release"\}\)/)
  assert.equal(result.rendered.includes('test-only-key'), false)
  assert.equal(search.output.render({}, result)[0].text, result.rendered)
})

test('a natural-language question adds focused Wiki searches and merges their ranked pages', async () => {
  const { calls, runtime, setSearch, setWiki } = fixture()
  setSearch(async () => [])
  const query = '团队的工作理念有哪些？如何做到文档先行？'
  const pages = {
    '工作理念': [{ knowledge_base_id: 'kb-a', slug: 'concept/major', title: '六条工作理念', page_type: 'concept', status: 'published', version: 2, updated_at: fresh, summary: '团队共同的工作原则。'.repeat(100) }],
    '文档先行': [{ knowledge_base_id: 'kb-a', slug: 'concept/documents', title: '文档先行、异步默认', page_type: 'concept', status: 'published', version: 4, updated_at: fresh, summary: '先写清方案，再异步评审。' }],
  }
  setWiki(async (method, resource, options) => {
    assert.equal(method, 'GET')
    assert.equal(resource, '/knowledgebase/kb-a/wiki/search')
    assert.equal(options.query.limit, 5)
    return { pages: pages[options.query.q] ?? [] }
  })
  const result = await tools(createUnifiedTools(runtime)).weknora_search.execute({ query, limit: 5 }, exec)
  assert.equal(calls.wiki[0].options.query.q, query)
  assert.ok(calls.wiki.length > 1)
  assert.ok(calls.wiki.some((call) => call.options.query.q === '工作理念'))
  assert.ok(calls.wiki.some((call) => call.options.query.q === '文档先行'))
  assert.deepEqual(result.knowledgeBaseIds, ['kb-a'])
  assert.deepEqual(result.counts, { documents: 0, wiki: 2 })
  assert.deepEqual(result.wiki.map((page) => page.slug).sort(), ['concept/documents', 'concept/major'])
  assert.deepEqual(result.wiki.find((page) => page.slug === 'concept/major').matchedQueries, ['工作理念'])
  assert.deepEqual(result.wiki.find((page) => page.slug === 'concept/documents').matchedQueries, ['文档先行'])
  assert.equal(result.wikiQueries[0], query)
  assert.ok(result.wikiQueries.includes('工作理念'))
  assert.ok(result.wikiQueries.includes('文档先行'))
  assert.equal(result.sources.wiki.status, 'ok')
  assert.equal(result.sources.wiki.count, 2)
  assert.equal(result.sources.wiki.failedQueries, undefined)
  assert.equal(result.partial, false)
  assert.equal(result.outcome, 'found')
  assert.match(result.rendered, /Wiki 聚焦召回词：.*工作理念/)
  assert.match(result.rendered, /Wiki 聚焦召回词：.*文档先行/)
  assert.equal(result.rendered.match(/\[W1\]/g).length, 1)
  assert.equal([...result.wiki[0].summary].length <= 700, true)
})

test('a failed Wiki expansion keeps successful pages but marks the source partial', async () => {
  const { runtime, setSearch, setWiki } = fixture()
  setSearch(async () => [])
  const query = '团队的工作理念有哪些？如何做到文档先行？'
  setWiki(async (method, resource, options) => {
    if (options.query.q === '文档先行') throw new Error('HTTP 500 upstream failure')
    if (options.query.q === '工作理念') {
      return { pages: [{ knowledge_base_id: 'kb-a', slug: 'concept/major', title: '六条工作理念', status: 'published', version: 2, updated_at: fresh, summary: '工作原则' }] }
    }
    return { pages: [] }
  })
  const result = await tools(createUnifiedTools(runtime)).weknora_search.execute({ query }, exec)
  assert.deepEqual(result.counts, { documents: 0, wiki: 1 })
  assert.equal(result.outcome, 'partial')
  assert.equal(result.partial, true)
  assert.equal(result.sources.wiki.status, 'partial')
  assert.deepEqual(result.sources.wiki.failedQueries, [{ query: '文档先行', error: 'retrieval_failed' }])
  assert.ok(result.warnings.some((warning) => /失败词：文档先行/.test(warning)))
  assert.match(result.rendered, /注意：Wiki 的 \d+ 个聚焦查询中有 \d+ 个失败（失败词：文档先行）/)
  assert.match(result.rendered, /本次检索是部分结果/)
  assert.equal(result.nextActions[0].action, 'refine_query')
  assert.match(result.nextActions[0].reason, /Wiki 召回可能不完整/)
  assert.deepEqual(result.wiki.map((page) => page.slug), ['concept/major'])

  const lost = fixture()
  lost.setSearch(async () => [])
  lost.setWiki(async (method, resource, options) => {
    if (options.query.q === query) return { pages: [] }
    throw new Error('HTTP 503 unavailable')
  })
  const unavailable = await tools(createUnifiedTools(lost.runtime)).weknora_search.execute({ query }, exec)
  assert.equal(unavailable.outcome, 'partial', 'no informative hit plus failed focused terms is not reported as an empty Wiki')
  assert.equal(unavailable.sources.wiki.status, 'failed')
  assert.equal(unavailable.sources.wiki.error, 'retrieval_failed')
  assert.ok(unavailable.warnings.some((warning) => /Wiki 检索失败（retrieval_failed）/.test(warning)))
})

test('discovered visible bases scope both unified search and Wiki read when no explicit ids are bound', async () => {
  const { calls, runtime, setWiki } = fixture({
    config: {
      baseUrl: 'http://127.0.0.1/api/v1', apiKey: 'test-only-key', toolPrefix: 'weknora',
      tools: { listKnowledgeBases: true, search: true, readDocument: true, ask: false },
      knowledgeBaseIds: [], maxResults: 6, maxChunkChars: 80, requestTimeoutMs: 5000,
    },
    scope: { projects: [], sessions: [] },
  })
  setWiki((method, resource) => {
    if (method === 'POST' && resource === '/wiki-search') {
      return { success: true, data: [{ knowledge_base_id: 'kb-a', slug: 'concept/release', title: '发布规范', summary: '先灰度再全量。' }] }
    }
    throw new Error('unexpected_wiki_request')
  })
  const definitions = tools(createUnifiedTools(runtime))
  const result = await definitions.weknora_search.execute({ query: '发布', limit: 2 }, exec)
  assert.equal(calls.list, 1)
  assert.deepEqual(result.knowledgeBaseIds, ['kb-a', 'kb-b', 'kb-empty'])
  assert.equal(result.sources.documents.status, 'ok')
  assert.equal(result.sources.wiki.status, 'ok')
  assert.equal(result.counts.wiki, 1)
  assert.equal(result.wiki[0].slug, 'concept/release')
  assert.equal(result.sources.wiki.error, undefined)
  assert.equal(calls.wiki.some((call) => call.method === 'POST' && call.resource === '/wiki-search'), true)
  // Keep the discovered allowlist for the explicit Wiki target as well.
  setWiki((method, resource) => {
    if (method === 'GET' && resource === '/knowledgebase/kb-a/wiki/pages/concept/release') {
      return { knowledge_base_id: 'kb-a', slug: 'concept/release', title: '发布规范', page_type: 'concept', status: 'published', version: 2, updated_at: fresh, content: '发布前须审批。' }
    }
    throw new Error('unexpected_wiki_request')
  })
  const page = await definitions.weknora_read_document.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release' }, exec)
  assert.equal(calls.list, 2)
  assert.equal(page.ok, true)
  assert.equal(page.citation.slug, 'concept/release')
  assert.equal(page.citation.version, 2)
})

test('RAG evidence is grouped per document with locators, bounded fields, and verified metadata', async () => {
  const { calls, runtime } = fixture()
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const result = await search.execute({ query: '发布', limit: 3 }, exec)
  assert.deepEqual(result.evidence.map((card) => card.ref), ['D1', 'D2'])
  assert.deepEqual(result.documents.map((item) => item.ref), ['D1.1', 'D1.2', 'D2.1'])
  assert.equal(result.counts.documents, 3, 'count stays the number of returned passages')
  assert.equal(result.evidence[0].chunkCount, 2)
  assert.equal(result.evidence[0].bestScore, 0.92)
  assert.equal(result.evidence[0].description, '部署流程摘要')
  assert.equal(result.evidence[0].fileName, 'deploy.md')
  assert.equal(result.evidence[0].updatedAt, fresh)
  assert.equal(result.evidence[1].freshness.ageDays, null)
  assert.deepEqual(calls.docs, ['doc-1', 'doc-2'], 'only distinct top-three cards are enriched')
  assert.deepEqual(result.evidence[0].passages[1].readAction, {
    tool: 'weknora_read_document', arguments: { knowledgeId: 'doc-1', chunkId: 'chunk-3', context: 1 },
  })
  assert.deepEqual(result.documents[0].locators.map((item) => item.type), ['pdf', 'sheet', 'text'])
  assert.deepEqual(result.documents[0].locators[0].bbox, [0.1, 0.2, 0.5, 0.3])
  assert.equal(result.documents[0].matchedQuestion, '发布前要做哪些检查？')
  assert.equal(JSON.stringify(result.evidence).includes('must-not-leak'), false)
  assert.equal(JSON.stringify(result.evidence).includes('secret_field'), false)
  assert.equal(result.rendered.match(/\[D1\] 部署手册/g)?.length, 1, 'one card heading per document')
  assert.match(result.rendered, /\[D1\.1\] 分块 text #1 · 排序分 0\.9200/)
  assert.match(result.rendered, /\[D1\.2\] 分块 text #3 · 排序分 0\.8500/)
  assert.match(result.rendered, /\[D2\.1\] 分块 summary #2 · 排序分 0\.7100/)
  assert.match(result.rendered, /2 个命中分块 · 最佳排序分 0\.9200/)
  assert.match(result.rendered, /检索策略：混合（关键词 \+ 语义召回）/)
  assert.equal(result.rendered.includes('must-not-leak'), false)
  assert.equal(result.rendered.includes('secret_field'), false)
})

test('enhanced client sends bounded hybrid/exact requests and exposes non-sensitive rerank diagnostics', async () => {
  const { calls, client, runtime } = fixture()
  const hit = { id: 'chunk-1', knowledge_id: 'doc-1', knowledge_base_id: 'kb-a', knowledge_title: '部署手册', chunk_type: 'text', chunk_index: 0, score: 0.9, content: 'run regression first' }
  client.fetchJson = async (path, init) => {
    calls.fetch.push({ path, init })
    if (init.body.rerank?.enabled === false) {
      return { data: [hit], meta: { rerank: { applied: false, outcome: 'disabled', error: 'must-not-leak' } } }
    }
    return {
      data: [hit],
      meta: { rerank: { applied: true, outcome: 'ok', model_id: 'reranker-v1', model_source: 'tenant', candidate_count: 12, result_count: 2, top_score: 0.87, error: 'must-not-leak' } },
    }
  }
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const hybrid = await search.execute({ query: '怎样安全发布', limit: 3 }, exec)
  assert.equal(calls.fetch.length, 1)
  assert.equal(calls.fetch[0].path, '/knowledge-search')
  assert.equal(calls.fetch[0].init.method, 'POST')
  assert.deepEqual(calls.fetch[0].init.body, {
    query: '怎样安全发布', knowledge_base_ids: ['kb-a'], knowledge_ids: [], match_count: 3,
  })
  assert.deepEqual(hybrid.retrieval, {
    requestedMode: 'hybrid', effectiveMode: 'hybrid', rerankDegraded: false,
    rerank: { applied: true, outcome: 'ok', modelId: 'reranker-v1', modelSource: 'tenant', candidateCount: 12, resultCount: 2, topScore: 0.87, errorReported: true },
  })
  assert.equal(hybrid.warnings.length, 0)
  assert.match(hybrid.rendered, /重排诊断：ok · 已应用 · 模型 reranker-v1 · 候选 12 → 返回 2/)
  assert.equal(hybrid.rendered.includes('must-not-leak'), false)

  calls.fetch.length = 0
  const exact = await search.execute({ query: 'ERR_DEPLOY_42', limit: 2, retrieval: 'exact' }, exec)
  assert.equal(calls.fetch.length, 1)
  assert.deepEqual(calls.fetch[0].init.body, {
    query: 'ERR_DEPLOY_42', knowledge_base_ids: ['kb-a'], knowledge_ids: [], match_count: 2,
    disable_vector_match: true, disable_keywords_match: false, rerank: { enabled: false },
  })
  assert.equal(exact.retrieval.requestedMode, 'exact')
  assert.equal(exact.retrieval.effectiveMode, 'exact')
  assert.equal(exact.retrieval.rerank.applied, false)
  assert.equal(exact.retrieval.rerank.outcome, 'disabled')
  assert.equal(exact.warnings.length, 0)
  assert.match(exact.rendered, /检索策略：精确（仅关键词，关闭语义重排）/)
  assert.match(exact.rendered, /重排：精确模式已主动关闭（仅关键词排序）/)
  assert.equal(JSON.stringify(exact).includes('must-not-leak'), false)
})

test('exact mode falls back cleanly on an older server and warns when semantic rerank degrades', async () => {
  const { calls, client, runtime } = fixture()
  const hit = { id: 'chunk-2', knowledge_id: 'doc-2', knowledge_base_id: 'kb-a', knowledge_title: '旧文档', chunk_type: 'text', chunk_index: 0, score: 0.55, content: 'fallback clue' }
  client.fetchJson = async (_path, init) => {
    calls.fetch.push({ path: _path, init })
    if (init.body.disable_vector_match === true) throw Object.assign(new Error('bad retrieval override'), { status: 400 })
    return {
      data: [hit],
      meta: { rerank: { applied: false, outcome: 'model_unavailable', model_id: 'broken-reranker', candidate_count: 8, result_count: 1, error: 'provider token at internal.example/must-not-leak' } },
    }
  }
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const result = await search.execute({ query: 'ERR_42', retrieval: 'exact', limit: 1 }, exec)
  assert.equal(calls.fetch.length, 2)
  assert.equal(calls.fetch[0].init.body.disable_vector_match, true)
  assert.equal(calls.fetch[1].init.body.disable_vector_match, undefined)
  assert.equal(result.retrieval.requestedMode, 'exact')
  assert.equal(result.retrieval.effectiveMode, 'hybrid')
  assert.equal(result.retrieval.rerankDegraded, true)
  assert.equal(result.retrieval.rerank.outcome, 'model_unavailable')
  assert.equal(result.retrieval.rerank.errorReported, true)
  assert.equal('error' in result.retrieval.rerank, false)
  assert.equal(result.warnings.length, 2)
  assert.match(result.warnings[0], /不支持精确检索参数.*回退到默认混合检索/)
  assert.match(result.warnings[1], /语义重排未正常生效（model_unavailable）/)
  assert.match(result.rendered, /已从 exact 回退/)
  assert.match(result.rendered, /重排诊断：model_unavailable · 未应用 · 模型 broken-reranker · 候选 8 → 返回 1/)
  assert.equal(result.outcome, 'found')
  assert.equal(JSON.stringify(result).includes('must-not-leak'), false)
  assert.equal(JSON.stringify(result).includes('provider token'), false)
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

test('search returns candidate facets and executable follow-ups for multi-KB results', async () => {
  const { runtime, setWiki } = fixture({
    scope: { projects: [{ path: projectRoot, knowledgeBaseIds: ['kb-a', 'kb-b'] }], sessions: [] },
  })
  setWiki(async (method, resource) => {
    assert.equal(method, 'POST')
    assert.equal(resource, '/wiki-search')
    return { success: true, data: [
      { knowledge_base_id: 'kb-a', slug: 'concept/release', title: '发布规范', page_type: 'concept', status: 'published', version: 3, updated_at: fresh, summary: '先灰度再全量。' },
      { knowledge_base_id: 'kb-b', slug: 'concept/foreign', title: '另一知识库页面', summary: '跨知识库候选' },
      { knowledge_base_id: 'kb-a', slug: 'concept/release-2', title: '第二个页面', page_type: 'synthesis', status: 'draft', version: 1, updated_at: fresh, summary: '草稿' },
    ] }
  })
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const result = await search.execute({ query: '如何发布' }, exec)
  assert.deepEqual(result.facets, {
    knowledgeBases: [
      { knowledgeBaseId: 'kb-a', documents: 2, documentPassages: 3, wiki: 2, total: 4 },
      { knowledgeBaseId: 'kb-b', documents: 0, documentPassages: 0, wiki: 1, total: 1 },
    ],
    sourceTypes: { documents: 2, documentPassages: 3, wiki: 3 },
    freshness: { fresh: 3, stale: 0, unknown: 2 },
  })
  assert.match(result.rendered, /命中分面（仅基于本次返回的候选，不代表知识库总量）/)
  assert.match(result.rendered, /kb-a（文档 2 篇 \/ 3 个分块，Wiki 2 页）/)
  assert.match(result.rendered, /新鲜 3、超过 180 天未更新 0、更新时间未知 2/)
  const narrowed = result.nextActions.filter((item) => item.action === 'narrow_scope')
  assert.deepEqual(narrowed.map((item) => item.arguments.knowledgeBaseIds), [['kb-a'], ['kb-b']])
  assert.deepEqual(narrowed[0], {
    action: 'narrow_scope', tool: 'weknora_search',
    arguments: { query: '如何发布', knowledgeBaseIds: ['kb-a'], limit: 6 },
    reason: '命中分布在 2 个知识库；该库本次有 2 篇文档（3 个分块）和 2 个 Wiki 页面候选，可沿知识库分面收窄后重查。',
  })
  assert.match(result.rendered, /weknora_search\(\{"query":"如何发布","knowledgeBaseIds":\["kb-a"\],"limit":6\}\)/)
  assert.equal(result.nextActions.some((item) => item.action === 'exact_search'), false)
})

test('facets recommend an executable exact retry only for identifier-shaped hybrid searches', async () => {
  const { calls, client, runtime } = fixture()
  client.fetchJson = async (path, init) => {
    calls.fetch.push({ path, init })
    return {
      data: [{ id: 'chunk-1', knowledge_id: 'doc-1', knowledge_base_id: 'kb-a', knowledge_title: '错误码表', chunk_type: 'text', chunk_index: 0, score: 0.9, content: 'ERR_RELEASE_42 means a failed release.' }],
      meta: { rerank: { applied: true, outcome: 'ok' } },
    }
  }
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const hybrid = await search.execute({ query: 'ERR_RELEASE_42', limit: 2 }, exec)
  assert.equal(hybrid.retrieval.effectiveMode, 'hybrid')
  const exact = hybrid.nextActions.find((item) => item.action === 'exact_search')
  assert.deepEqual(exact, {
    action: 'exact_search', tool: 'weknora_search',
    arguments: { query: 'ERR_RELEASE_42', knowledgeBaseIds: ['kb-a'], limit: 2, retrieval: 'exact' },
    reason: '查询含标识符、错误码、配置键或文件名等字面线索；可用 retrieval="exact" 仅按关键词核对精确文本（可能漏掉同义表述）。',
  })
  assert.match(hybrid.rendered, /weknora_search\(\{"query":"ERR_RELEASE_42","knowledgeBaseIds":\["kb-a"\],"limit":2,"retrieval":"exact"\}\)/)

  const plain = await search.execute({ query: '如何发布', limit: 2 }, exec)
  assert.equal(plain.nextActions.some((item) => item.action === 'exact_search'), false)
  const alreadyExact = await search.execute({ query: 'ERR_RELEASE_42', limit: 2, retrieval: 'exact' }, exec)
  assert.equal(alreadyExact.nextActions.some((item) => item.action === 'exact_search'), false)
})

test('an empty narrowed search can recommend retrying the full bound scope', async () => {
  const { runtime, setSearch, setWiki } = fixture({
    scope: { projects: [{ path: projectRoot, knowledgeBaseIds: ['kb-a', 'kb-b'] }], sessions: [] },
  })
  setSearch(async () => [])
  setWiki(async () => ({ pages: [] }))
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const result = await search.execute({ query: '不存在的主题', knowledgeBaseIds: ['kb-b'] }, exec)
  assert.equal(result.outcome, 'empty')
  const broaden = result.nextActions.find((item) => item.action === 'broaden_scope')
  assert.deepEqual(broaden, {
    action: 'broaden_scope', tool: 'weknora_search',
    arguments: { query: '不存在的主题', limit: 6 },
    reason: '当前只检索了已绑定 2 个知识库中的 1 个且零命中；可去掉 knowledgeBaseIds 在全部已绑定知识库重试。',
  })
  assert.equal('knowledgeBaseIds' in broaden.arguments, false)
  assert.match(result.rendered, /去掉 knowledgeBaseIds 在全部已绑定知识库重试/)
  assert.ok(result.nextActions.some((item) => item.action === 'refine_query'))
})

test('scope errors keep stable codes and tell the model how to recover without guessing', async () => {
  const { runtime } = fixture()
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const read = tools(createUnifiedTools(runtime)).weknora_read_document
  await assert.rejects(search.execute({ query: '发布', knowledgeBaseIds: ['kb-b'] }, exec), (error) => {
    assert.match(error.message, /^knowledge_base_not_in_session_scope:/)
    assert.match(error.message, /outside this session's active scope and were not read/)
    assert.match(error.message, /Retry without knowledgeBaseIds/)
    assert.match(error.message, /weknora_list_knowledge_bases/)
    return true
  })
  await assert.rejects(search.execute({ query: '发布', knowledgeBaseIds: [] }, exec), (error) => {
    assert.match(error.message, /^invalid_knowledge_base_ids:/)
    assert.match(error.message, /non-empty array of at most 50 valid/)
    assert.match(error.message, /Omit it to search the entire active scope/)
    return true
  })
  await assert.rejects(read.execute({ knowledgeId: 'doc-foreign' }, exec), /outside this session's active scope and were not read/)
  await assert.rejects(read.execute({ knowledgeBaseId: 'kb-b', slug: 'concept/release' }, exec), /weknora_list_knowledge_bases/)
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
  assert.deepEqual(onlyWiki.sources.wiki, { status: 'ok', count: 2, queries: ['发布'] })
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
  await assert.rejects(search.execute({ query: '发布', retrieval: 'semantic' }, exec), /invalid_retrieval/)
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
  assert.equal(result.content, '第二段是完整操作步骤。\n\n第一段是前置条件。', 'server page order wins over chunk_index')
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
  assert.deepEqual(calls.docs, ['doc-1'], 'verify only the source metadata')
  assert.equal(calls.chunks.length, 0)
  assert.match(result.rendered, /原始资料：部署手册 · 调用 weknora_read_document/)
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

test('search exposes verified gateway links on evidence cards and Wiki articles, with an explicit public front end taking precedence', async () => {
  const { runtime } = fixture({ openBaseUrl: 'http://127.0.0.1:62080' })
  const search = tools(createUnifiedTools(runtime)).weknora_search
  const result = await search.execute({ query: '发布' }, exec)
  const documentLink = 'http://127.0.0.1:62080/platform/knowledge-bases/kb-a?knowledge_id=doc-1'
  assert.equal(result.evidence[0].openUrl, documentLink)
  assert.equal(result.evidence[0].passages[0].openUrl, documentLink)
  assert.equal(result.evidence[1].openUrl, 'http://127.0.0.1:62080/platform/knowledge-bases/kb-a?knowledge_id=doc-2')
  assert.equal(result.wiki[0].openUrl, 'http://127.0.0.1:62080/platform/knowledge-bases/kb-a?tab=wiki&slug=concept%2Frelease')
  assert.equal(new URL(result.wiki[1].openUrl).searchParams.get('slug'), 'concept/release-2')
  assert.match(result.rendered, /原文链接：\[打开原文档\]\(http:\/\/127\.0\.0\.1:62080\/platform\/knowledge-bases\/kb-a\?knowledge_id=doc-1\)/)
  assert.match(result.rendered, /页面链接：\[打开 Wiki 页面\]\(http:\/\/127\.0\.0\.1:62080\/platform\/knowledge-bases\/kb-a\?tab=wiki&slug=concept%2Frelease\)/)
  assert.match(result.rendered, /只能使用工具返回的完整链接，不要自行拼接/)

  runtime.config.linkBaseUrl = 'https://kb.example.test/weknora'
  const publicResult = await search.execute({ query: '发布' }, exec)
  assert.match(publicResult.evidence[0].openUrl, /^https:\/\/kb\.example\.test\/weknora\/platform\/knowledge-bases\/kb-a\?knowledge_id=doc-1$/)
  assert.match(publicResult.wiki[0].openUrl, /^https:\/\/kb\.example\.test\/weknora\/platform\/knowledge-bases\/kb-a\?tab=wiki&slug=concept%2Frelease$/)

  const noBase = fixture()
  const plain = await tools(createUnifiedTools(noBase.runtime)).weknora_search.execute({ query: '发布' }, exec)
  assert.equal('openUrl' in plain.evidence[0], false)
  assert.equal(plain.rendered.includes('原文链接：'), false)
  assert.equal(plain.rendered.includes('引用时可使用来源的 openUrl'), false)
})

test('the default loopback gateway links to the login-free reader; an explicit public frontend still wins', async () => {
  const { runtime } = fixture({
    openBaseUrl: 'http://127.0.0.1:62080',
    readerBaseUrl: 'http://127.0.0.1:62080',
  })
  const definitions = tools(createUnifiedTools(runtime))
  const result = await definitions.weknora_search.execute({ query: '发布' }, exec)
  const docLink = result.evidence[0].openUrl
  assert.ok(new URL(docLink).searchParams.get('ref'))
  assert.equal(new URL(docLink).searchParams.get('knowledgeId'), 'doc-1')
  assert.equal(result.evidence[0].openUrl, docLink)
  assert.equal(result.evidence[0].passages[0].openUrl, docLink)
  assert.match(result.wiki[0].openUrl, /^http:\/\/127\.0\.0\.1:62080\/dsh-weknora\/source\/wiki\?/)
  assert.equal(new URL(result.wiki[0].openUrl).searchParams.get('knowledgeBaseId'), 'kb-a')
  assert.equal(new URL(result.wiki[0].openUrl).searchParams.get('slug'), 'concept/release')
  assert.match(result.rendered, /\[打开原文档\]\(http:\/\/127\.0\.0\.1:62080\/dsh-weknora\/source\/document\?/)
  assert.equal(result.wiki[0].openUrl.includes('apiKey'), false)

  const doc = await definitions.weknora_read_document.execute({ knowledgeId: 'doc-1', page: 1, pageSize: 1 }, exec)
  assert.equal(doc.openUrl, docLink)
  assert.equal(doc.citation.openUrl, docLink)
  const wiki = await definitions.weknora_read_document.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release' }, exec)
  assert.match(wiki.openUrl, /^http:\/\/127\.0\.0\.1:62080\/dsh-weknora\/source\/wiki\?/)
  assert.equal(wiki.citation.openUrl, wiki.openUrl)

  runtime.config.linkBaseUrl = 'https://kb.example.test/weknora'
  const official = await definitions.weknora_search.execute({ query: '发布' }, exec)
  assert.match(official.evidence[0].openUrl, /^https:\/\/kb\.example\.test\/weknora\/platform\/knowledge-bases\/kb-a\?knowledge_id=doc-1$/)
  assert.match(official.wiki[0].openUrl, /^https:\/\/kb\.example\.test\/weknora\/platform\/knowledge-bases\/kb-a\?tab=wiki&slug=concept%2Frelease$/)
})

test('document and Wiki reads return the same trusted clickable link for the original page', async () => {
  const { runtime } = fixture({ openBaseUrl: 'http://127.0.0.1:62080' })
  const read = tools(createUnifiedTools(runtime)).weknora_read_document
  const doc = await read.execute({ knowledgeId: 'doc-1', page: 1, pageSize: 1 }, exec)
  const docLink = 'http://127.0.0.1:62080/platform/knowledge-bases/kb-a?knowledge_id=doc-1'
  assert.equal(doc.openUrl, docLink)
  assert.equal(doc.citation.openUrl, docLink)
  assert.match(doc.rendered, /原文链接：\[打开原文档\]\(http:\/\/127\.0\.0\.1:62080\/platform\/knowledge-bases\/kb-a\?knowledge_id=doc-1\)/)

  runtime.openBaseUrl = 'https://kb.example.test/root'
  const wiki = await read.execute({ knowledgeBaseId: 'kb-a', slug: 'concept/release' }, exec)
  const wikiLink = 'https://kb.example.test/root/platform/knowledge-bases/kb-a?tab=wiki&slug=concept%2Frelease'
  assert.equal(wiki.openUrl, wikiLink)
  assert.equal(wiki.citation.openUrl, wikiLink)
  assert.match(wiki.rendered, /页面链接：\[打开 Wiki 页面\]\(https:\/\/kb\.example\.test\/root\/platform\/knowledge-bases\/kb-a\?tab=wiki&slug=concept%2Frelease\)/)

  runtime.openBaseUrl = undefined
  const plain = await read.execute({ knowledgeId: 'doc-1', page: 1, pageSize: 1 }, exec)
  assert.equal('openUrl' in plain, false)
  assert.equal('openUrl' in plain.citation, false)
  assert.equal(plain.rendered.includes('原文链接：'), false)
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
