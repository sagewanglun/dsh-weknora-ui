import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyDocumentMetadata,
  buildRetrievalFacets,
  formatLocator,
  freshnessOf,
  groupDocumentPassages,
  isIdentifierLikeQuery,
  normalizeSourceLocators,
} from '../retrieval-evidence.js'

test('source locators are normalized by type and unknown metadata is discarded', () => {
  const locators = normalizeSourceLocators([
    { type: 'pdf', page: 3, title: '设计稿', partial: true, bbox: [0.1, 0.2, 0.5, 0.3], mapping: 'secret' },
    { type: 'docx', block: 18, title: '规范\u0000' },
    { type: 'slide', slide: 12 },
    { type: 'sheet', sheet: '预算', row_start: 4, row_end: 7 },
    { type: 'sheet', sheet: '无效范围', row_start: 9, row_end: 2 },
    { type: 'text', start: 10, end: 30, quote: 'large quote excluded' },
    { type: 'time', start_ms: 61500, end_ms: 123456 },
    { type: 'section', section: 5, title: '附录' },
    { type: 'html', page: 1 },
    { type: 'pdf', page: 0 },
    { type: 'pdf' },
    { type: 'docx', block: 1.5 },
    null,
  ])
  assert.deepEqual(locators.map((item) => item.type), ['pdf', 'docx', 'slide', 'sheet', 'text', 'time', 'section'])
  assert.deepEqual(locators[0], { type: 'pdf', title: '设计稿', partial: true, page: 3, bbox: [0.1, 0.2, 0.5, 0.3] })
  assert.deepEqual(locators[1], { type: 'docx', title: '规范', block: 18 })
  assert.deepEqual(locators[3], { type: 'sheet', sheet: '预算', rowStart: 4, rowEnd: 7 })
  assert.deepEqual(locators[4], { type: 'text', start: 10, end: 30 })
  assert.deepEqual(locators[5], { type: 'time', startMs: 61500, endMs: 123456 })
  assert.equal(JSON.stringify(locators).includes('secret'), false)
  assert.equal(JSON.stringify(locators).includes('large quote'), false)
  assert.equal(normalizeSourceLocators('not-an-array').length, 0)
})

test('human locator labels cover each supported source type', () => {
  assert.equal(formatLocator({ type: 'pdf', page: 3, title: '设计稿', partial: true, bbox: [0, 0, 1, 1] }), 'PDF《设计稿》 第 3 页（区域框）（部分定位）')
  assert.equal(formatLocator({ type: 'docx', block: 18 }), 'Word 第 18 段/表')
  assert.equal(formatLocator({ type: 'slide', slide: 12 }), '幻灯片 第 12 张')
  assert.equal(formatLocator({ type: 'sheet', sheet: '预算', rowStart: 4, rowEnd: 7 }), '表格 预算 第 4–7 行')
  assert.equal(formatLocator({ type: 'text', start: 10, end: 30 }), '原文文本 字符 10–30')
  assert.equal(formatLocator({ type: 'time', startMs: 61500, endMs: 123456 }), '音视频 01:01.500–02:03.456')
  assert.equal(formatLocator({ type: 'section', section: 5, title: '附录' }), 'EPUB《附录》 第 5 节')
})

test('passages are grouped without mutating inputs and freshness is explicit', () => {
  const now = Date.parse('2026-06-01T00:00:00Z')
  const input = [
    { knowledgeId: 'doc-a', title: '指南', score: 0.5, updatedAt: '2025-01-01T00:00:00Z', snippet: 'first' },
    { knowledgeId: 'doc-b', score: 0.8, snippet: 'other' },
    { knowledgeId: 'doc-a', score: 0.9, snippet: 'second' },
  ]
  const { cards, documents } = groupDocumentPassages(input, { now })
  assert.equal(cards.length, 2)
  assert.deepEqual(documents.map((item) => item.ref), ['D1.1', 'D1.2', 'D2.1'])
  assert.equal(cards[0].chunkCount, 2)
  assert.equal(cards[0].bestScore, 0.9)
  assert.equal(cards[0].freshness.stale, true)
  assert.equal(cards[0].passages[0].ref, 'D1.1')
  assert.equal(cards[0].title, '指南')
  assert.equal(cards[1].title, 'doc-b')
  assert.equal(cards[1].freshness.ageDays, null)
  assert.equal('ref' in input[0], false, 'input passage is not mutated')
  assert.equal(freshnessOf(new Date(now - 180 * 86400000).toISOString(), now).stale, false)
  assert.equal(freshnessOf(new Date(now - 181 * 86400000).toISOString(), now).stale, true)
})

test('verified metadata refreshes cards and passages without accepting unknown fields', () => {
  const now = Date.parse('2026-06-01T00:00:00Z')
  const { cards } = groupDocumentPassages([{ knowledgeId: 'doc-a', title: '', score: 0.6, snippet: 'first' }], { now })
  const card = cards[0]
  assert.equal(card.title, 'doc-a')
  assert.equal(card.freshness.ageDays, null)
  assert.equal(applyDocumentMetadata(card, {
    title: '部署指南', file_name: 'deploy.md', description: 'x'.repeat(500),
    updated_at: '2026-05-30T00:00:00Z', api_key: 'must-not-leak',
  }, { now }), true)
  assert.equal(card.title, '部署指南')
  assert.equal(card.fileName, 'deploy.md')
  assert.equal(card.description.length, 280)
  assert.equal(card.freshness.ageDays, 2)
  assert.equal(card.passages[0].title, '部署指南')
  assert.equal(card.passages[0].freshness.ageDays, 2)
  assert.equal(JSON.stringify(card).includes('must-not-leak'), false)
  assert.equal(applyDocumentMetadata(card, { knowledge_base_id: 'kb-a' }, { now }), false)
  assert.equal(applyDocumentMetadata(card, null, { now }), false)
})

test('result facets count returned candidates by knowledge base, source type and freshness', () => {
  const now = Date.parse('2026-06-01T00:00:00Z')
  const { cards } = groupDocumentPassages([
    { knowledgeId: 'doc-a', knowledgeBaseId: 'kb-a', score: 0.8, updatedAt: '2026-05-30T00:00:00Z' },
    { knowledgeId: 'doc-a', knowledgeBaseId: 'kb-a', score: 0.7, updatedAt: '2026-05-30T00:00:00Z' },
    { knowledgeId: 'doc-b', knowledgeBaseId: 'kb-b', score: 0.6 },
    { knowledgeId: 'doc-c', knowledgeBaseId: 'kb-a', score: 0.5, updatedAt: '2025-01-01T00:00:00Z' },
  ], { now })
  const articles = [
    { title: 'A', knowledgeBaseId: 'kb-a', freshness: { ageDays: null, stale: null } },
    { title: 'B1', knowledgeBaseId: 'kb-b', freshness: { ageDays: 2, stale: false } },
    { title: 'B2', knowledgeBaseId: 'kb-b', freshness: { ageDays: 300, stale: true } },
    { title: 'unattributed', knowledgeBaseId: '', freshness: { ageDays: 300, stale: true } },
    null,
  ]
  const facets = buildRetrievalFacets({ cards, articles })
  assert.deepEqual(facets.sourceTypes, { documents: 3, documentPassages: 4, wiki: 4 })
  assert.deepEqual(facets.freshness, { fresh: 2, stale: 3, unknown: 2 })
  assert.deepEqual(facets.knowledgeBases, [
    { knowledgeBaseId: 'kb-a', documents: 2, documentPassages: 3, wiki: 1, total: 3 },
    { knowledgeBaseId: 'kb-b', documents: 1, documentPassages: 1, wiki: 2, total: 3 },
  ], 'unattributed pages remain in totals but never become a narrowing target')
  assert.deepEqual(buildRetrievalFacets(), {
    knowledgeBases: [], sourceTypes: { documents: 0, documentPassages: 0, wiki: 0 }, freshness: { fresh: 0, stale: 0, unknown: 0 },
  })
})

test('only clearly identifier-shaped queries suggest an exact keyword retry', () => {
  for (const query of [
    'knowledge_base_not_in_session_scope',
    'where is weknora_read_document defined?',
    'config.yaml parsing',
    'TypeError: cannot read property',
    'ERR_4012',
    'maxResults default',
    'HTTP 404',
    'foo.bar()',
    'src/index.js',
    '0xdeadbeef',
    '`invalid_slug`',
  ]) assert.equal(isIdentifierLikeQuery(query), true, query)
  for (const query of ['团队有哪些工作理念？', 'How do I deploy this service?', 'release v0.7.0', '什么是封闭小组？', '', null]) {
    assert.equal(isIdentifierLikeQuery(query), false, String(query))
  }
})
