import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeWikiBatches, normalizeQueryText, planWikiQueries } from '../retrieval-query.js'

const page = (knowledgeBaseId, slug, title, extra = {}) => ({
  knowledgeBaseId, slug, title, summary: criteria(title), pageType: 'concept', status: 'published', version: 1, ...extra,
})
const criteria = (title) => `${title} 的页面摘要`

test('a long natural-language question is split into bounded, focused Wiki terms', () => {
  assert.deepEqual(planWikiQueries(
    '产品从需求到上线要经过哪些阶段，每个阶段谁负责、产出是什么？',
  ), ['产出', '产品', '需求', '上线', '阶段', '负责'])
  assert.deepEqual(planWikiQueries('什么是产研排期？谁负责明确优先级？'), [
    '产研排期', '负责明确', '明确优先', '负责', '明确', '优先',
  ])
  assert.deepEqual(planWikiQueries('团队的工作理念有哪些？如何做到文档先行？'), [
    '文档', '工作理念', '文档先行', '团队', '工作', '理念', '先行',
  ])
  assert.deepEqual(planWikiQueries('研发团队的代码规范和技术分享是什么？'), [
    '研发团队', '代码规范', '技术分享', '研发', '团队', '代码', '规范', '技术', '分享',
  ])
})

test('planner keeps mixed identifiers, does not repeat the original query, and respects its cap', () => {
  assert.deepEqual(planWikiQueries('how do we run a code review for new services?'), [
    'code review', 'new services', 'code', 'review', 'new', 'services',
  ])
  assert.deepEqual(planWikiQueries('weknora_read_document 的 pageSize 参数最大是多少？'), [
    'weknora_read_document', 'pageSize', '参数',
  ])
  assert.deepEqual(planWikiQueries('发布'), [])
  assert.deepEqual(planWikiQueries('  发布  '), [])
  assert.deepEqual(planWikiQueries('如何发布'), ['发布'], 'short function-word wrappers still yield a focused term')
  assert.equal(planWikiQueries('研发流程 团队周会 工作理念 代码规范 技术分享 会议结论 新人入职 导师 排期', { maxTerms: 3 }).length, 3)
  assert.deepEqual(planWikiQueries('x'.repeat(301)), [])
  assert.deepEqual(planWikiQueries(null), [])
  assert.equal(normalizeQueryText('  a\t b\n c  '), 'a b c')
})

test('merged Wiki hits are deduplicated across terms and ranked by title match and repeated evidence', () => {
  const a = page('kb-a', 'concept/zhouhui', '团队周会')
  const b = page('kb-a', 'summary/zhouhui', '07-团队周会.md - Summary')
  const c = page('kb-a', 'entity/tuandui', '研发团队')
  const batches = [
    { query: '团队周会', hits: [a, b] },
    { query: '团队', hits: [c, a] },
    { query: '周会', hits: [a, b] },
  ]
  const snapshot = structuredClone(batches)
  const merged = mergeWikiBatches(batches, { limit: 3 })
  assert.deepEqual(batches, snapshot, 'transport hits are never mutated')
  assert.equal(merged.length, 3)
  assert.equal(merged[0].slug, 'concept/zhouhui')
  assert.deepEqual(merged[0].matchedQueries, ['团队周会', '团队', '周会'])
  assert.deepEqual(merged.map((hit) => hit.slug).sort(), ['concept/zhouhui', 'entity/tuandui', 'summary/zhouhui'])
  assert.equal(merged[0].version, 1)
  assert.equal(merged[0].title, '团队周会')
})

test('merge keeps pages from distinct knowledge bases and ignores malformed entries', () => {
  const one = page('kb-a', 'concept/same', '同名页面')
  const two = page('kb-b', 'concept/same', '同名页面')
  const merged = mergeWikiBatches([
    { query: '同名', hits: [one, { title: 'missing slug' }, null] },
    { query: '页面', hits: [two] },
  ])
  assert.equal(merged.length, 2)
  assert.deepEqual(new Set(merged.map((hit) => hit.knowledgeBaseId)), new Set(['kb-a', 'kb-b']))
  assert.equal(merged.every((hit) => hit.slug === 'concept/same'), true)
  assert.deepEqual(mergeWikiBatches(null), [])
  assert.deepEqual(mergeWikiBatches([{ query: 'x', hits: [] }]), [])
  assert.equal(mergeWikiBatches([
    { query: '同名', hits: Array.from({ length: 20 }, (_, index) => page('kb-a', `p/${index}`, `同名 ${index}`)) },
  ], { limit: 99 }).length, 20)
})
