/**
 * Pure evidence shaping for WeKnora RAG search results. Keeps model-facing
 * citations compact and stable while preserving structured source locations
 * for clients that need to jump to the original passage.
 */

const LOCATOR_TYPES = new Set(['pdf', 'docx', 'slide', 'sheet', 'text', 'time', 'section'])
const MAX_LOCATORS = 16

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export function clipText(value, max) {
  const chars = Array.from(typeof value === 'string' ? value : '')
  return chars.slice(0, max).join('')
}

function safeString(value, max) {
  if (typeof value !== 'string') return undefined
  const text = clipText(value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim(), max)
  return text || undefined
}

function safeInt(value, min = 0, max = 1_000_000_000) {
  return Number.isInteger(value) && value >= min && value <= max ? value : undefined
}

function safeBbox(value) {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((item) => Number.isFinite(item))) return undefined
  if (value.some((item) => item < -0.01 || item > 1.01)) return undefined
  return value.map((item) => Math.round(Math.min(1, Math.max(0, item)) * 1_000_000) / 1_000_000)
}

function normalizeLocator(raw) {
  if (!isRecord(raw) || !LOCATOR_TYPES.has(raw.type)) return null
  const locator = { type: raw.type }
  const title = safeString(raw.title, 160)
  if (title) locator.title = title
  if (raw.partial === true) locator.partial = true
  switch (raw.type) {
    case 'pdf': {
      const page = safeInt(raw.page, 1, 1_000_000)
      const bbox = safeBbox(raw.bbox)
      if (page === undefined && bbox === undefined) return null
      if (page !== undefined) locator.page = page
      if (bbox !== undefined) locator.bbox = bbox
      return locator
    }
    case 'docx': {
      const block = safeInt(raw.block, 1, 1_000_000_000)
      if (block === undefined) return null
      locator.block = block
      return locator
    }
    case 'slide': {
      const slide = safeInt(raw.slide, 1, 1_000_000)
      if (slide === undefined) return null
      locator.slide = slide
      return locator
    }
    case 'sheet': {
      const sheet = safeString(raw.sheet, 128)
      const rowStart = safeInt(raw.row_start, 1, 100_000_000)
      const rowEnd = safeInt(raw.row_end, 1, 100_000_000)
      if (!sheet && rowStart === undefined) return null
      if (rowEnd !== undefined && rowStart === undefined) return null
      if (rowStart !== undefined && rowEnd !== undefined && rowEnd < rowStart) return null
      if (sheet) locator.sheet = sheet
      if (rowStart !== undefined) locator.rowStart = rowStart
      if (rowEnd !== undefined) locator.rowEnd = rowEnd
      return locator
    }
    case 'text': {
      const start = safeInt(raw.start, 0, 1_000_000_000)
      const end = safeInt(raw.end, 1, 1_000_000_000)
      if (end === undefined) return null
      if (start !== undefined && start > end) return null
      locator.start = start ?? 0
      locator.end = end
      return locator
    }
    case 'time': {
      const startMs = safeInt(raw.start_ms, 0, 1_000_000_000_000)
      const endMs = safeInt(raw.end_ms, 1, 1_000_000_000_000)
      if (endMs === undefined) return null
      if (startMs !== undefined && startMs > endMs) return null
      locator.startMs = startMs ?? 0
      locator.endMs = endMs
      return locator
    }
    case 'section': {
      const section = safeInt(raw.section, 1, 1_000_000)
      if (section === undefined) return null
      locator.section = section
      return locator
    }
    default:
      return null
  }
}

/** Keep only source positions that are meaningful and safe to render. */
export function normalizeSourceLocators(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result = []
  for (const item of value.slice(0, MAX_LOCATORS * 2)) {
    const locator = normalizeLocator(item)
    if (!locator) continue
    const key = JSON.stringify(locator)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(locator)
    if (result.length >= MAX_LOCATORS) break
  }
  return result
}

function formatTime(ms) {
  const total = Math.floor(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const millis = ms % 1000
  const base = `${hours > 0 ? `${String(hours).padStart(2, '0')}:` : ''}${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return millis ? `${base}.${String(millis).padStart(3, '0')}` : base
}

/** One-line human-readable source position for model-facing citation cards. */
export function formatLocator(locator) {
  const title = locator.title ? `《${locator.title}》` : ''
  let label
  switch (locator.type) {
    case 'pdf': label = `PDF${title}${locator.page === undefined ? '' : ` 第 ${locator.page} 页`}${locator.bbox ? '（区域框）' : ''}`; break
    case 'docx': label = `Word${title} 第 ${locator.block} 段/表`; break
    case 'slide': label = `幻灯片${title} 第 ${locator.slide} 张`; break
    case 'sheet': label = `表格${title} ${locator.sheet ? `${locator.sheet} ` : ''}${locator.rowStart === undefined ? '' : locator.rowEnd !== undefined && locator.rowEnd !== locator.rowStart ? `第 ${locator.rowStart}–${locator.rowEnd} 行` : `第 ${locator.rowStart} 行`}`; break
    case 'text': label = `原文文本${title} 字符 ${locator.start}–${locator.end}`; break
    case 'time': label = `音视频${title} ${formatTime(locator.startMs)}–${formatTime(locator.endMs)}`; break
    case 'section': label = `EPUB${title} 第 ${locator.section} 节`; break
    default: label = '原始位置'
  }
  return `${label.trim()}${locator.partial ? '（部分定位）' : ''}`
}

export function freshnessOf(updatedAt, now = Date.now()) {
  const timestamp = Date.parse(updatedAt ?? '')
  const age = Number.isFinite(timestamp) ? Math.max(0, Math.floor((now - timestamp) / 86400000)) : undefined
  return age === undefined ? { ageDays: null, stale: null } : { ageDays: age, stale: age > 180 }
}

/**
 * Count only the candidates returned by one search, not the total contents of
 * a knowledge base. These facets give the model a bounded way to decide which
 * scope or retrieval mode is worth trying next.
 */
export function buildRetrievalFacets({ cards = [], articles = [] } = {}) {
  const bases = new Map()
  const freshness = { fresh: 0, stale: 0, unknown: 0 }
  let documentPassages = 0
  const bucket = (value) => value?.stale === true ? 'stale' : value?.stale === false ? 'fresh' : 'unknown'
  const entry = (knowledgeBaseId) => {
    if (!bases.has(knowledgeBaseId)) {
      bases.set(knowledgeBaseId, { knowledgeBaseId, documents: 0, documentPassages: 0, wiki: 0 })
    }
    return bases.get(knowledgeBaseId)
  }
  for (const card of Array.isArray(cards) ? cards : []) {
    if (!isRecord(card)) continue
    const passages = Array.isArray(card.passages) ? card.passages.length : 0
    documentPassages += passages
    freshness[bucket(card.freshness)] += 1
    if (!safeString(card.knowledgeBaseId, 128)) continue
    const row = entry(card.knowledgeBaseId)
    row.documents += 1
    row.documentPassages += passages
  }
  for (const article of Array.isArray(articles) ? articles : []) {
    if (!isRecord(article)) continue
    freshness[bucket(article.freshness)] += 1
    if (!safeString(article.knowledgeBaseId, 128)) continue
    entry(article.knowledgeBaseId).wiki += 1
  }
  const knowledgeBases = [...bases.values()]
    .map((row) => ({ ...row, total: row.documents + row.wiki }))
    .sort((a, b) => b.total - a.total || b.documentPassages - a.documentPassages || a.knowledgeBaseId.localeCompare(b.knowledgeBaseId))
  return {
    knowledgeBases,
    sourceTypes: {
      documents: Array.isArray(cards) ? cards.filter(isRecord).length : 0,
      documentPassages,
      wiki: Array.isArray(articles) ? articles.filter(isRecord).length : 0,
    },
    freshness,
  }
}

/**
 * Conservative signal that a keyword-only exact retry may help. Ordinary
 * natural-language questions deliberately return false to avoid needless
 * searches in a mode that cannot recall paraphrases.
 */
export function isIdentifierLikeQuery(query) {
  if (typeof query !== 'string' || !query.trim() || query.length > 300) return false
  const text = query.trim()
  return [
    /`[^`\n]{2,}`/,
    /[\w.-]+\.(?:jsonl?|ya?ml|toml|md|tsx?|jsx?|mjs|cjs|go|py|java|rs|env|sql|html|css|log|svg|sh|ps1|txt|csv)\b/i,
    /\b[a-z][a-z0-9]*(?:_[a-z0-9]+){1,}\b/i,
    /\b[A-Za-z][A-Za-z0-9]*(?:Error|Exception)\b/,
    /\b[A-Z]{2,}[A-Z0-9]*(?:[-_ ]?\d+)\b/,
    /\b[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*\b/,
    /\b(?:[A-Z][a-z0-9]+){2,}\b/,
    /\b0x[0-9a-f]+\b/i,
    /\b[a-zA-Z_]\w*\((?:[^()\n]*)\)/,
    /\b(?:[a-z]+:\/\/|\/[\w.-]+\/[\w./-]+)/i,
  ].some((pattern) => pattern.test(text))
}

/**
 * Group ranked RAG passages into one evidence card per document. Input passage
 * objects are not mutated; refs are D1..Dn for documents and Dn.m for chunks.
 */
export function groupDocumentPassages(passages, { now = Date.now() } = {}) {
  const groups = new Map()
  for (const [index, passage] of passages.entries()) {
    const key = passage.knowledgeId ? `id:${passage.knowledgeId}` : `single:${index}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(passage)
  }
  const cards = []
  const documents = []
  let cardNumber = 0
  for (const grouped of groups.values()) {
    cardNumber += 1
    const ref = `D${cardNumber}`
    const first = grouped[0]
    const title = grouped.map((item) => item.title).find(Boolean)
      || grouped.map((item) => item.fileName).find(Boolean)
      || first.knowledgeId || '未命名文档'
    const updatedAt = grouped.map((item) => item.updatedAt).find((value) => typeof value === 'string' && value)
    const bestScore = Math.max(...grouped.map((item) => Number.isFinite(item.score) ? item.score : 0))
    const childPassages = grouped.map((item, index) => ({
      ...item,
      ref: `${ref}.${index + 1}`,
      cardRef: ref,
      title,
      ...(item.updatedAt ? { freshness: freshnessOf(item.updatedAt, now) } : { freshness: { ageDays: null, stale: null } }),
    }))
    const card = {
      ref,
      source: 'document',
      title,
      knowledgeId: first.knowledgeId || '',
      knowledgeBaseId: grouped.map((item) => item.knowledgeBaseId).find(Boolean) || '',
      chunkCount: grouped.length,
      bestScore,
      ...(grouped.map((item) => item.fileName).find(Boolean) ? { fileName: grouped.map((item) => item.fileName).find(Boolean) } : {}),
      ...(grouped.map((item) => item.documentDescription).find(Boolean) ? { description: grouped.map((item) => item.documentDescription).find(Boolean) } : {}),
      ...(updatedAt ? { updatedAt } : {}),
      freshness: freshnessOf(updatedAt, now),
      passages: childPassages,
      ...(first.readAction ? { readAction: first.readAction } : {}),
      fetchedAt: new Date(now).toISOString(),
    }
    cards.push(card)
    documents.push(...childPassages)
  }
  return { cards, documents }
}

/** Apply verified getDocument metadata to top cards without trusting foreign KBs. */
export function applyDocumentMetadata(card, metadata, { now = Date.now() } = {}) {
  if (!isRecord(metadata) || typeof metadata.title !== 'string' && typeof metadata.file_name !== 'string' && typeof metadata.updated_at !== 'string') return false
  const title = (typeof metadata.title === 'string' && metadata.title.trim())
    || (typeof metadata.file_name === 'string' && metadata.file_name.trim())
    || card.title
  const fileName = typeof metadata.file_name === 'string' && metadata.file_name.trim() ? metadata.file_name.trim() : card.fileName
  const updatedAt = typeof metadata.updated_at === 'string' && metadata.updated_at
    ? metadata.updated_at : typeof metadata.updatedAt === 'string' && metadata.updatedAt ? metadata.updatedAt : card.updatedAt
  const description = typeof metadata.description === 'string' && metadata.description.trim()
    ? clipText(metadata.description.trim(), 280) : card.description
  card.title = title
  if (fileName) card.fileName = fileName
  if (updatedAt) card.updatedAt = updatedAt
  if (description) card.description = description
  card.freshness = freshnessOf(updatedAt, now)
  for (const passage of card.passages) {
    passage.title = title
    if (updatedAt) passage.updatedAt = updatedAt
    passage.freshness = card.freshness
  }
  return true
}
