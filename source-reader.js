/**
 * Loopback, read-only source reader for citations opened from DSH.
 *
 * The official WeKnora SPA authenticates a person with its own login session.
 * Retrieval uses a separate host-side API credential, so sending the browser
 * to an SPA deep link should not be expected to sign that browser in. This
 * module serves a small standalone page from the gateway instead. It reads the
 * source with the existing credential on the host, renders text inertly and
 * never puts a credential in the URL, HTML, logs or browser storage.
 */

import { readerSession } from './source-links.js'
import { resolveToolScope } from './knowledge-context.js'
import { validateWikiSlug } from './wiki-tools.js'

const SOURCE_PREFIX = '/dsh-weknora/source/'
const DOCUMENT_PATH = `${SOURCE_PREFIX}document`
const WIKI_PATH = `${SOURCE_PREFIX}wiki`
const PAGE_SIZE = 100
const MAX_PAGES = 500
const MAX_CHARS = 2_000_000
const MAX_ID = 256
const CONTROL = /[\u0000-\u001F\u007F]/

const PAGE_STYLE = `
:root { color-scheme: light; --bg:#f2f5f1; --sheet:#fff; --ink:#21322d; --muted:#687b73; --line:#dce6e0; --accent:#176b59; --wash:#eef8f3; --warn:#8a4d12; --warn-bg:#fff5e8; }
@media (prefers-color-scheme: dark) { :root { color-scheme: dark; --bg:#131a18; --sheet:#1b2622; --ink:#e6f0eb; --muted:#a0b5ac; --line:#31463d; --accent:#78d6b8; --wash:#1d3831; --warn:#ffd49a; --warn-bg:#382b1c; } }
* { box-sizing:border-box; }
body { margin:0; color:var(--ink); background:var(--bg); font:16px/1.8 "Segoe UI","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif; }
.topbar { max-width:920px; margin:0 auto; padding:18px 24px 10px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.brand { display:flex; align-items:center; gap:10px; font-weight:650; letter-spacing:.01em; color:var(--ink); }
.brand .dot { width:11px; height:11px; border-radius:4px 4px 4px 1px; background:#2fa78a; box-shadow:0 0 0 3px rgba(47,167,138,.14); }
.brand small { color:var(--muted); font-weight:500; }
.badge { display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border:1px solid var(--line); border-radius:999px; background:var(--wash); color:var(--accent); font-size:12px; font-weight:650; line-height:1.5; }
.sheet { max-width:920px; margin:0 auto 36px; background:var(--sheet); border:1px solid var(--line); border-radius:18px; padding:30px clamp(22px,5vw,52px) 36px; box-shadow:0 12px 36px rgba(27,62,51,.07); }
.kind { color:var(--accent); font-size:12px; font-weight:700; letter-spacing:.08em; }
h1 { font-size:clamp(24px,3.3vw,34px); line-height:1.35; margin:8px 0 18px; font-weight:700; letter-spacing:-.015em; }
.meta { display:flex; flex-wrap:wrap; gap:8px 10px; padding:0 0 20px; border-bottom:1px solid var(--line); margin-bottom:24px; }
.meta span { font-size:12px; color:var(--muted); background:var(--bg); border:1px solid var(--line); border-radius:7px; padding:3px 9px; }
.callout { margin:0 0 24px; border:1px solid var(--line); border-left:4px solid var(--accent); border-radius:10px; padding:14px 18px; background:var(--wash); color:var(--ink); font-size:14px; }
.callout strong { display:block; margin-bottom:4px; color:var(--accent); font-size:12px; letter-spacing:.04em; }
.prose { overflow-wrap:anywhere; font-size:16px; line-height:1.9; }
.prose h1,.prose h2,.prose h3,.prose h4,.prose h5,.prose h6 { line-height:1.45; margin:1.55em 0 .55em; letter-spacing:-.01em; }
.prose h1 { font-size:1.65em; padding-bottom:.28em; border-bottom:1px solid var(--line); }
.prose h2 { font-size:1.36em; padding-bottom:.24em; border-bottom:1px solid var(--line); }
.prose h3 { font-size:1.16em; } .prose h4,.prose h5,.prose h6 { font-size:1em; }
.prose p { margin:.7em 0; } .prose strong { font-weight:700; }
.prose code { font: .88em/1.6 "Cascadia Code","SFMono-Regular",Consolas,monospace; background:var(--bg); border:1px solid var(--line); border-radius:5px; padding:.12em .38em; }
.prose pre { overflow:auto; margin:1em 0; padding:16px 18px; background:var(--bg); border:1px solid var(--line); border-radius:10px; }
.prose pre code { border:0; background:transparent; padding:0; white-space:pre; }
.prose blockquote { margin:1em 0; padding:.2em 16px; border-left:3px solid var(--accent); color:var(--muted); }
.prose ul,.prose ol { margin:.65em 0; padding-left:1.65em; } .prose li { margin:.24em 0; }
.prose hr { border:0; border-top:1px solid var(--line); margin:1.6em 0; }
.table-wrap { overflow-x:auto; margin:1.1em 0; border:1px solid var(--line); border-radius:10px; }
.prose table { width:100%; border-collapse:collapse; font-size:.93em; }
.prose th,.prose td { text-align:left; vertical-align:top; padding:9px 13px; border-bottom:1px solid var(--line); border-right:1px solid var(--line); }
.prose th { background:var(--wash); font-weight:650; white-space:nowrap; } .prose tr:last-child td { border-bottom:0; } .prose td:last-child,.prose th:last-child { border-right:0; }
.prose a { color:var(--accent); text-decoration:underline; text-underline-offset:2px; }
.notice { margin:0 0 20px; padding:12px 15px; border-radius:9px; background:var(--warn-bg); color:var(--warn); font-size:13px; }
.notice.bad { border:1px solid var(--warn); }
.footer { margin-top:34px; padding-top:18px; border-top:1px solid var(--line); color:var(--muted); font-size:12px; line-height:1.8; }
.error h1 { margin-top:14px; } .error p { color:var(--muted); }
@media (max-width:600px) { .topbar { padding:14px 16px 9px; } .sheet { margin:0 12px 24px; border-radius:14px; padding:24px 20px 28px; } .meta { gap:6px; } }
`

const ERROR_COPY = {
  expired: [403, '此引用已失效', '请回到原 DSH 会话重新检索并打开新引用。'],
  invalid_target: [400, '来源地址不完整', '缺少有效的来源标识，请从 DSH 对话中的引用重新打开。'],
  not_configured: [503, '尚未配置知识检索', '此阅读页使用插件已有的只读检索凭据；请先在 DSH 插件设置中完成配置。'],
  outside_scope: [403, '此来源不在当前知识范围内', '为避免暴露范围外的内容，阅读页只展示插件当前绑定的知识库中的资料。'],
  unreachable: [502, '暂时无法连接 WeKnora', '没有取到资料来源，请稍后重试。'],
  timeout: [504, '读取来源超时', 'WeKnora 在限定时间内没有返回完整内容，请稍后重试。'],
  unexpected: [502, '无法展示此来源', 'WeKnora 没有返回可读取的原文档，请稍后重试。'],
}

class ReaderError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inlineMarkdown(value) {
  const slots = []
  let text = escapeHtml(String(value ?? '').replace(/\u0000/g, '')).replace(/`([^`\n]+)`/g, (_match, code) => {
    const index = slots.push(`<code>${code}</code>`) - 1
    return `\u0001${index}\u0002`
  })
  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/(^|[^\w])__([^_\n]+)__(?=$|[^\w])/g, '$1<strong>$2</strong>')
  return text.replace(/\u0001(\d+)\u0002/g, (_match, index) => slots[Number(index)] ?? '')
}

function tableCells(line) {
  if (!line.includes('|')) return null
  let text = line.trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|')) text = text.slice(0, -1)
  return text.split('|').map((cell) => cell.trim())
}

function isTableSeparator(line) {
  const cells = tableCells(line)
  return Boolean(cells?.length && cells.every((cell) => /^:?-{3,}:?$/.test(cell)))
}

function isBlockStart(line) {
  return /^\s*(```|#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/.test(line)
    || /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)
}

/** A deliberately small Markdown-to-HTML renderer. Every source character is escaped. */
function renderMarkdown(source) {
  const lines = String(source ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }

    if (/^\s*```/.test(line)) {
      const language = line.trim().slice(3).trim()
      const code = []
      i++
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++])
      if (i < lines.length) i++
      out.push(`<pre><code${language ? ` data-language="${escapeHtml(language.slice(0, 40))}"` : ''}>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }

    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading) {
      const level = heading[1].length
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`)
      i++
      continue
    }

    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      out.push('<hr>')
      i++
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const head = tableCells(line)
      i += 2
      const rows = []
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(tableCells(lines[i++]))
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${head.map((_cell, index) => `<td>${inlineMarkdown(row[index] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)
      continue
    }

    if (/^\s*>\s?/.test(line)) {
      const quoted = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) quoted.push(inlineMarkdown(lines[i++].replace(/^\s*>\s?/, '')))
      out.push(`<blockquote><p>${quoted.join('<br>')}</p></blockquote>`)
      continue
    }

    const listItem = /^\s*(?:([-*+])|(\d+)[.)])\s+(.+)$/.exec(line)
    if (listItem) {
      const ordered = Boolean(listItem[2])
      const items = []
      while (i < lines.length) {
        const item = /^\s*(?:([-*+])|(\d+)[.)])\s+(.+)$/.exec(lines[i])
        if (!item || Boolean(item[2]) !== ordered) break
        items.push(`<li>${inlineMarkdown(item[3])}</li>`)
        i++
      }
      out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`)
      continue
    }

    const paragraph = [line]
    i++
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])
      && !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))) {
      paragraph.push(lines[i++])
    }
    out.push(`<p>${paragraph.map(inlineMarkdown).join('<br>')}</p>`)
  }
  return out.join('\n')
}

function displayTime(value) {
  if (typeof value !== 'string' || !value) return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  } catch {
    return date.toISOString()
  }
}

function metaPills(entries) {
  return entries.filter(Boolean).map((text) => `<span>${escapeHtml(text)}</span>`).join('')
}

function pageShell({ title, kind, pills, notice, summary, contentHtml, footer }) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${escapeHtml(title)} · WeKnora 原文</title><style>${PAGE_STYLE}</style></head>
<body><header class="topbar"><div class="brand"><span class="dot" aria-hidden="true"></span>WeKnora <small>知识原文</small></div><span class="badge">免登录 · 只读</span></header>
<main class="sheet"><div class="kind">${escapeHtml(kind)}</div><h1>${escapeHtml(title)}</h1><div class="meta">${metaPills(pills)}</div>
${notice ? `<div class="notice">${escapeHtml(notice)}</div>` : ''}
${summary ? `<div class="callout"><strong>文档摘要</strong>${escapeHtml(summary)}</div>` : ''}
<article class="prose">${contentHtml}</article>
<div class="footer">${escapeHtml(footer || '本页由 DSH 的 WeKnora 插件使用已配置的只读检索凭据从知识库读取并展示，浏览器不会获得该凭据。此页只展示知识原文，不是 WeKnora 工作台的登录会话，不能在此编辑知识库。')}</div>
</main></body></html>`
}

function errorPage(status, code) {
  const [fallbackStatus, title, detail] = ERROR_COPY[code] || ERROR_COPY.unexpected
  return {
    status: status || fallbackStatus,
    html: pageShell({
      title,
      kind: 'WeKnora · 来源阅读',
      pills: [],
      notice: detail,
      contentHtml: `<p>${escapeHtml(detail)}</p>`,
      footer: '没有显示原文。若问题持续存在，可在 DSH 中重新检索该来源，或检查 WeKnora 插件的连接状态。',
    }),
  }
}

function validArgument(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID && value.trim() === value && !CONTROL.test(value)
}

function uniqueIds(values) {
  return [...new Set((Array.isArray(values) ? values : []).filter((value) => typeof value === 'string' && value))]
}

async function allowedKnowledgeBases(runtime, params, signal) {
  const sessionId = readerSession(runtime, params.target)
  if (!sessionId) throw new ReaderError('expired')
  let configured
  try { configured = resolveToolScope(runtime, sessionId).knowledgeBaseIds }
  catch { throw new ReaderError('outside_scope') }
  if (configured.length) return configured
  if (typeof runtime.client.listKnowledgeBases !== 'function') return []
  const bases = await runtime.client.listKnowledgeBases(signal)
  return uniqueIds((Array.isArray(bases) ? bases : []).map((base) => base?.id))
}

function orderedChunks(chunks) {
  return (Array.isArray(chunks) ? chunks : [])
    .map((chunk, index) => ({ chunk, index, order: Number.isFinite(Number(chunk?.chunk_index)) ? Number(chunk.chunk_index) : Number.MAX_SAFE_INTEGER }))
    .sort((left, right) => left.order - right.order || left.index - right.index)
    .map((entry) => entry.chunk)
}

async function loadDocument(runtime, params, signal) {
  const allowed = await allowedKnowledgeBases(runtime, params, signal)
  if (!allowed.includes(params.knowledgeBaseId)) throw new ReaderError('outside_scope')
  const metadata = await runtime.client.getDocument(params.knowledgeId, signal)
  if (!metadata || typeof metadata !== 'object' || metadata.knowledge_base_id !== params.knowledgeBaseId) {
    throw new ReaderError('outside_scope')
  }
  const pieces = []
  let chars = 0
  let truncated = false
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await runtime.client.listChunks({ knowledgeId: params.knowledgeId, page, pageSize: PAGE_SIZE }, signal)
    const chunks = orderedChunks(result?.chunks)
    for (const chunk of chunks) {
      const text = typeof chunk?.content === 'string' ? chunk.content : ''
      if (!text) continue
      pieces.push(text)
      chars += text.length
      if (chars >= MAX_CHARS) { truncated = true; break }
    }
    if (truncated) break
    const total = Number.isFinite(result?.total) ? result.total : undefined
    const pageNumber = Number.isFinite(result?.page) ? result.page : page
    const pageSize = Number.isFinite(result?.pageSize) ? result.pageSize : PAGE_SIZE
    const hasMore = total === undefined ? chunks.length === pageSize : pageNumber * pageSize < total
    if (!hasMore || chunks.length === 0) break
    if (page === MAX_PAGES) { truncated = true; break }
  }
  let content = pieces.join('\n\n')
  if (content.length > MAX_CHARS) { content = content.slice(0, MAX_CHARS); truncated = true }
  const title = String(metadata.title || metadata.file_name || params.knowledgeId)
  const updated = displayTime(metadata.updated_at)
  const summary = typeof metadata.description === 'string' ? metadata.description.trim().slice(0, 1800) : ''
  const pills = [
    updated ? `更新于 ${updated}` : '',
    typeof metadata.file_name === 'string' && metadata.file_name ? `文件 ${metadata.file_name}` : '',
    `文档 ID ${params.knowledgeId}`,
    `知识库 ${params.knowledgeBaseId}`,
  ]
  return {
    status: 200,
    html: pageShell({
      title,
      kind: '企业文档 · 原文',
      pills,
      notice: truncated ? `原文较长，本页仅展示前 ${MAX_CHARS.toLocaleString('en-US')} 个字符。可回到 DSH 中分段读取未展示的内容。` : '',
      summary,
      contentHtml: content ? renderMarkdown(content) : '<p>该文档当前没有可展示的正文分块。</p>',
    }),
  }
}

async function loadWiki(runtime, params, signal) {
  const allowed = await allowedKnowledgeBases(runtime, params, signal)
  if (!allowed.includes(params.knowledgeBaseId)) throw new ReaderError('outside_scope')
  const path = `/knowledgebase/${encodeURIComponent(params.knowledgeBaseId)}/wiki/pages/${params.slug.split('/').map(encodeURIComponent).join('/')}`
  const response = await runtime.client.fetchJson(path, { method: 'GET' }, signal)
  const page = response && typeof response === 'object' && response.data && typeof response.data === 'object' ? response.data : response
  if (!page || typeof page !== 'object' || page.knowledge_base_id !== params.knowledgeBaseId) throw new ReaderError('outside_scope')
  const status = typeof page.status === 'string' ? page.status : undefined
  const version = Number.isInteger(page.version) ? `版本 v${page.version}` : undefined
  const updated = displayTime(page.updated_at)
  const statusLabel = status === 'published' ? '已发布' : status === 'draft' ? '草稿（可能尚未定稿）' : status === 'archived' ? '已归档（可能已过时）' : status
  const title = String(page.title || page.slug || params.slug)
  const raw = typeof page.content === 'string' ? page.content : ''
  let content = raw
  let notice = ''
  if (raw.length > MAX_CHARS) { content = raw.slice(0, MAX_CHARS); notice = `页面较长，本页仅展示前 ${MAX_CHARS.toLocaleString('en-US')} 个字符。` }
  if (status === 'draft' || status === 'archived') notice = `${notice ? `${notice} ` : ''}此页面状态为「${status === 'draft' ? '草稿' : '已归档'}」，内容可能尚未定稿或已经过时，请以最新审核结果为准。`
  return {
    status: 200,
    html: pageShell({
      title,
      kind: '项目 Wiki · 页面原文',
      pills: [
        statusLabel ? `状态 ${statusLabel}` : '',
        version,
        updated ? `更新于 ${updated}` : '',
        typeof page.page_type === 'string' && page.page_type ? `类型 ${page.page_type}` : '',
        `Wiki slug ${page.slug || params.slug}`,
        `知识库 ${params.knowledgeBaseId}`,
      ],
      notice,
      summary: typeof page.summary === 'string' && page.summary.trim() ? page.summary.trim().slice(0, 1000) : '',
      contentHtml: content ? renderMarkdown(content) : '<p>该 Wiki 页面当前没有可展示的正文。</p>',
    }),
  }
}

function sendHtml(req, res, status, html) {
  const body = Buffer.from(html, 'utf8')
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    // No frame-ancestors restriction: DSH may show links in its own embedded
    // browser panel (the same reason the gateway strips upstream framing CSP).
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}

/**
 * Create the gateway's local request hook. It returns true only for its own
 * namespace; every other request continues to the unmodified WeKnora proxy.
 */
export function createSourceReader(runtime) {
  return async function handleSourceReader(req, res) {
    let target
    try {
      target = new URL(req.url || '/', 'http://dsh-weknora.invalid')
    } catch {
      return false
    }
    if (!target.pathname.startsWith(SOURCE_PREFIX)) return false

    const fail = (code, status) => {
      const page = errorPage(status, code)
      sendHtml(req, res, page.status, page.html)
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader?.('allow', 'GET, HEAD')
      fail('unexpected', 405)
      return true
    }
    if (!runtime?.configured || !runtime.client) {
      fail('not_configured', 503)
      return true
    }

    const params = {
      target,
      knowledgeBaseId: target.searchParams.get('knowledgeBaseId') ?? '',
      knowledgeId: target.searchParams.get('knowledgeId') ?? '',
      slug: target.searchParams.get('slug') ?? '',
    }
    try {
      let result
      if (target.pathname === DOCUMENT_PATH) {
        if (!validArgument(params.knowledgeBaseId) || !validArgument(params.knowledgeId)) throw new ReaderError('invalid_target')
        result = await loadDocument(runtime, params, AbortSignal.timeout(45_000))
      } else if (target.pathname === WIKI_PATH) {
        if (!validArgument(params.knowledgeBaseId) || !validArgument(params.slug)) throw new ReaderError('invalid_target')
        try { validateWikiSlug(params.slug) } catch { throw new ReaderError('invalid_target') }
        result = await loadWiki(runtime, params, AbortSignal.timeout(45_000))
      } else {
        throw new ReaderError('invalid_target')
      }
      sendHtml(req, res, result.status, result.html)
    } catch (error) {
      if (error instanceof ReaderError) {
        fail(error.code, error.code === 'outside_scope' ? 403 : error.code === 'invalid_target' ? 400 : undefined)
      } else if (error?.status === 401 || error?.status === 403 || error?.statusCode === 401 || error?.statusCode === 403) {
        fail('outside_scope', 403)
      } else if (error?.name === 'TimeoutError' || error?.name === 'AbortError' || /timed?\s*out|timeout/i.test(String(error?.message || ''))) {
        fail('timeout', 504)
      } else if (typeof error?.status === 'number' || typeof error?.statusCode === 'number') {
        fail('unreachable', 502)
      } else {
        fail('unexpected')
      }
    }
    return true
  }
}

export const __test__ = { renderMarkdown, escapeHtml }
