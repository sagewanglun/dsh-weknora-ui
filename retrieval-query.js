/**
 * Query planning for WeKnora's built-in Wiki search.
 *
 * The Wiki endpoint matches a literal fragment (LIKE on SQLite, a regular
 * expression on PostgreSQL) against title, slug, summary and content. It does
 * not segment a long natural-language question or perform vector retrieval.
 * RAG remains the semantic entry point; this helper only derives a small,
 * bounded set of focused phrases so the same unified search can also reach
 * compiled Wiki pages.
 */

const HAN = /\p{Script=Han}/u
const HAN_ONLY = /^\p{Script=Han}+$/u
const MAX_QUERY = 300
const MAX_TERM = 64

// Function words and generic question scaffolding. These are boundaries, not
// evidence: removing them lets adjacent domain terms such as 工作 + 理念 form a
// searchable phrase. The list deliberately stays small and language-scoped.
const CJK_STOP = new Set([
  '的', '了', '和', '与', '及', '或', '而', '在', '是', '有', '为', '对', '把', '被',
  '就', '也', '都', '很', '等', '要', '从', '到', '向', '于', '之', '其', '这', '那',
  '哪', '谁', '几', '吗', '呢', '啊', '吧', '呀', '并', '让', '给', '请', '帮', '我',
  '你', '他', '她', '它', '们', '个', '每', '各', '些', '可', '能', '想', '看', '找',
  '查', '问', '说', '做', '用', '么', '经过', '做到', '了解', '之间', '作用', '什么',
  '哪些', '哪个', '怎么', '如何', '为什么', '为何', '是否', '能否', '可以', '需要',
  '请问', '一下', '一个', '一些', '这个', '那个', '这些', '那些', '我们', '你们',
  '他们', '它们', '有关', '关于', '以及', '或者', '并且', '但是', '如果', '那么',
  '因为', '所以', '情况', '方面', '多少', '最大', '最好', '应该', '怎样', '时候', '区别', '解决',
])

const EN_STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'this', 'that', 'these', 'those', 'how', 'what',
  'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'whether', 'do', 'does',
  'did', 'should', 'could', 'would', 'can', 'may', 'might', 'will', 'shall', 'i', 'we',
  'you', 'they', 'it', 'he', 'she', 'them', 'us', 'our', 'your', 'their', 'my', 'me',
  'about', 'from', 'by', 'as', 'at', 'into', 'than', 'then', 'there', 'here', 'please',
  'tell', 'find', 'search', 'regarding', 'run', 'make', 'use',
])

const isHanText = (text) => [...text].every((char) => HAN.test(char))

/** Collapse whitespace without changing searchable identifiers or CJK text. */
export function normalizeQueryText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

/**
 * Derive focused lexical terms for the built-in Wiki. Returns [] for a short
 * query that is already itself (only the original query is sent) or when the
 * runtime has no Intl.Segmenter. The caller always keeps the original query.
 */
export function planWikiQueries(query, { maxTerms = 10 } = {}) {
  const raw = normalizeQueryText(query)
  if (!raw || raw.length > MAX_QUERY || typeof Intl?.Segmenter !== 'function') return []
  const cap = Math.max(1, Math.min(20, Number.isInteger(maxTerms) ? maxTerms : 10))

  let parts
  try {
    parts = [...new Intl.Segmenter('zh-CN', { granularity: 'word' }).segment(raw)]
  } catch {
    return []
  }

  // A unit keeps whether it was directly adjacent to the previous content
  // token. Whitespace is not a hard boundary for English phrases; punctuation
  // and function words are. Consecutive single Han characters are recombined
  // because ICU often splits domain compounds (产/研/排/期, 文/档/先/行).
  const units = []
  let run = null
  let boundary = true
  const pushUnit = (text, adjacent, merged = false) => {
    boundary = false
    if (!text || text.length < 2 || text.length > MAX_TERM) {
      boundary = true
      return
    }
    units.push({ text, adjacent, merged })
  }
  const flush = () => {
    if (!run) return
    pushUnit(run.text, run.adjacent, run.merged)
    run = null
  }

  for (const part of parts) {
    const token = normalizeQueryText(part.segment)
    if (!part.isWordLike) {
      if (!token) continue // plain whitespace between words
      flush()
      boundary = true
      continue
    }
    if (!token) continue
    const lower = token.toLowerCase()
    if (CJK_STOP.has(token) || CJK_STOP.has(lower) || EN_STOP.has(lower)) {
      flush()
      boundary = true
      continue
    }
    const hanOnly = HAN_ONLY.test(token)
    if (hanOnly && [...token].length === 1) {
      if (!run) run = { text: token, adjacent: !boundary, merged: true }
      else {
        run.text += token
        run.merged = true
      }
      boundary = false
      continue
    }
    flush()
    if (!hanOnly && [...token].length < 2) {
      boundary = true
      continue
    }
    pushUnit(token, !boundary)
  }
  flush()

  const merged = units.filter((unit) => unit.merged).map((unit) => unit.text)
  const phrases = []
  for (let i = 0; i + 1 < units.length; i += 1) {
    const left = units[i]
    const right = units[i + 1]
    if (!right.adjacent || left.text.length > 24 || right.text.length > 24) continue
    const bothHan = isHanText(left.text) && isHanText(right.text)
    // Combine adjacent CJK words or adjacent English words, never a code
    // identifier with a surrounding language token (e.g. pageSize 参数).
    if (!bothHan && (isHanText(left.text) || isHanText(right.text)
      || left.text.includes('_') || right.text.includes('_'))) continue
    const separator = bothHan ? '' : ' '
    phrases.push(`${left.text}${separator}${right.text}`)
  }
  const singles = units.map((unit) => unit.text)

  const seen = new Set([raw.toLowerCase()])
  const planned = []
  for (const term of [...merged, ...phrases, ...singles]) {
    const normalized = normalizeQueryText(term)
    if (!normalized || normalized.length > MAX_QUERY) continue
    const key = normalized.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    planned.push(normalized)
    if (planned.length >= cap) break
  }
  return planned
}

function normalizedTitle(value) {
  return typeof value === 'string'
    ? value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
    : ''
}

/**
 * Merge per-term Wiki result lists without mutating transport hits. Exact or
 * leading title matches and repeated appearances across focused terms are
 * stronger signals than a single appearance deep in a broad term's results.
 * Returned Wiki citations keep the original page metadata; callers reassign
 * stable W1… references after applying their final result limit.
 */
export function mergeWikiBatches(batches, { limit = 8 } = {}) {
  const max = Math.max(1, Math.min(20, Number.isInteger(limit) ? limit : 8))
  const merged = new Map()
  let ordinal = 0
  for (const batch of Array.isArray(batches) ? batches : []) {
    const needle = normalizedTitle(batch?.query)
    const hits = Array.isArray(batch?.hits) ? batch.hits : []
    const count = Math.max(1, hits.length)
    hits.forEach((hit, rank) => {
      if (!hit || typeof hit.slug !== 'string' || !hit.slug) return
      const base = typeof hit.knowledgeBaseId === 'string' ? hit.knowledgeBaseId : ''
      const key = `${base}\u0000${hit.slug}`
      let contribution = ((count - rank) / count) * 2
      const title = normalizedTitle(hit.title)
      if (needle && title) {
        if (title === needle) contribution += 5
        else if (title.startsWith(needle)) contribution += 3
        else if (title.includes(needle)) contribution += 1.5
      }
      if (needle && typeof hit.slug === 'string' && hit.slug.toLowerCase().includes(needle)) contribution += 1
      ordinal += 1
      const existing = merged.get(key)
      if (!existing) {
        merged.set(key, {
          hit: { ...hit },
          score: contribution,
          first: ordinal,
          matched: [needle],
          best: contribution,
        })
        return
      }
      existing.score += contribution
      if (needle) existing.matched.push(needle)
      // Prefer the excerpt produced by the query that matched this page most
      // strongly, while keeping the page's original official metadata.
      if (contribution > existing.best) {
        existing.best = contribution
        existing.hit = { ...hit }
      }
    })
  }
  return [...merged.values()]
    .sort((a, b) => b.score - a.score || a.first - b.first)
    .slice(0, max)
    .map((entry) => ({ ...entry.hit, matchedQueries: [...new Set(entry.matched)] }))
}
