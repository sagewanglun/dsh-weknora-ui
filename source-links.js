/**
 * Trusted, read-only links into the official WeKnora workspace.
 *
 * Link targets are routing metadata only: callers still enforce knowledge-base
 * scope before returning a citation. We never infer a host from content or
 * accept a model-supplied URL. The configured base or the plugin's own local
 * gateway is the sole origin, and IDs are encoded as opaque path/query values.
 */

import { randomUUID } from 'node:crypto'

const grants = new WeakMap()

// A link names one source in one live session. Neither a raw session id nor
// changing the target of an issued link grants access to another document.
export function bindReaderUrl(runtime, sessionId, url) {
  if (!url || !sessionId) return undefined
  try { if (!runtime.sessionLookup?.(sessionId)) return undefined } catch { return undefined }
  if (!grants.has(runtime)) grants.set(runtime, new Map())
  const entries = grants.get(runtime)
  const target = new URL(url)
  const path = target.pathname + target.search
  const now = Date.now()
  for (const [token, entry] of entries) {
    if (entry.expires <= now) entries.delete(token)
    else if (entry.path === path && entry.sessionId === sessionId) {
      target.searchParams.set('ref', token)
      return target.href
    }
  }
  if (entries.size >= 2048) entries.delete(entries.keys().next().value)
  const token = randomUUID()
  entries.set(token, { path, sessionId, expires: now + 24 * 60 * 60 * 1000 })
  target.searchParams.set('ref', token)
  return target.href
}

export function readerSession(runtime, target) {
  const entry = grants.get(runtime)?.get(target.searchParams.get('ref'))
  if (!entry || entry.expires <= Date.now()) return undefined
  const url = new URL(target)
  url.searchParams.delete('ref')
  if (entry.path !== url.pathname + url.search) return undefined
  try {
    return runtime.sessionLookup?.(entry.sessionId) ? entry.sessionId : undefined
  } catch { return undefined }
}

const MAX_LINK_BASE = 2048
const CONTROL = /[\u0000-\u001F\u007F]/

/**
 * Validate an administrator-provided public front end address. Unlike the API
 * base, this value is not suffixed with /api/v1 and may contain a deployment
 * subpath such as https://knowledge.example.test/weknora.
 */
export function normalizeLinkBaseUrl(value) {
  if (typeof value !== 'string') return undefined
  const raw = value.trim()
  if (!raw || raw.length > MAX_LINK_BASE || CONTROL.test(raw)) return undefined
  let url
  try {
    url = new URL(raw)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (url.username || url.password || url.search || url.hash) return undefined
  url.pathname = url.pathname.replace(/\/+$/, '') || '/'
  const normalized = url.toString().replace(/\/$/, '')
  return normalized.length <= MAX_LINK_BASE ? normalized : undefined
}

function id(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 256 || CONTROL.test(trimmed)) return ''
  return trimmed
}

function base(value) {
  return normalizeLinkBaseUrl(value)
}

function workspaceRoute(baseUrl, knowledgeBaseId) {
  const kb = id(knowledgeBaseId)
  if (!kb) return undefined
  const url = new URL(baseUrl)
  const prefix = url.pathname.replace(/\/+$/, '')
  // URL.pathname preserves our percent-encoded opaque IDs. Using the URL API
  // also gives one canonical query encoding for UUIDs, Unicode titles and Wiki
  // slugs; the official SPA reads knowledge_id, tab and slug from route.query.
  url.pathname = `${prefix}/platform/knowledge-bases/${encodeURIComponent(kb)}`
  return url
}

/** Official SPA deep link: opens the document detail drawer in its knowledge base. */
export function documentOpenUrl(baseValue, knowledgeBaseId, knowledgeId) {
  const root = base(baseValue)
  const doc = id(knowledgeId)
  const url = root && doc ? workspaceRoute(root, knowledgeBaseId) : undefined
  if (!url) return undefined
  url.searchParams.set('knowledge_id', doc)
  return url.toString()
}

/** Official SPA deep link: selects the Wiki tab and navigates to the page slug. */
export function wikiOpenUrl(baseValue, knowledgeBaseId, slug) {
  const root = base(baseValue)
  const page = id(slug)
  const url = root && page ? workspaceRoute(root, knowledgeBaseId) : undefined
  if (!url) return undefined
  url.searchParams.set('tab', 'wiki')
  url.searchParams.set('slug', page)
  return url.toString()
}

function readerRoute(baseUrl, kind, values) {
  const root = base(baseUrl)
  if (!root) return undefined
  const url = new URL(root)
  const prefix = url.pathname.replace(/\/+$/, '')
  url.pathname = `${prefix}/dsh-weknora/source/${kind}`
  for (const [key, value] of values) {
    const clean = id(value)
    if (!clean) return undefined
    url.searchParams.set(key, clean)
  }
  return url.toString()
}

/**
 * Trusted link to the plugin's loopback source viewer. The route is served by
 * the gateway itself, not by the official SPA, and never carries a credential:
 * the host reads the source with the configured retrieval key on demand.
 */
export function documentReaderUrl(baseValue, knowledgeBaseId, knowledgeId) {
  return readerRoute(baseValue, 'document', [
    ['knowledgeBaseId', knowledgeBaseId],
    ['knowledgeId', knowledgeId],
  ])
}

/** Trusted link to the read-only viewer for one versioned Wiki page. */
export function wikiReaderUrl(baseValue, knowledgeBaseId, slug) {
  return readerRoute(baseValue, 'wiki', [
    ['knowledgeBaseId', knowledgeBaseId],
    ['slug', slug],
  ])
}

/**
 * Browser-usable origin for this plugin's gateway. Wildcard listen addresses
 * are not navigable, so they map to the corresponding loopback address.
 * Explicit `linkBaseUrl` remains authoritative when DSH is accessed remotely.
 */
export function gatewayLinkBaseUrl(host, port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined
  let name = String(host || '').trim().replace(/^\[|\]$/g, '')
  if (!name || name === '0.0.0.0') name = '127.0.0.1'
  else if (name === '::') name = '::1'
  if (!/^[A-Za-z0-9._:-]+$/.test(name)) return undefined
  if (name.includes(':')) name = `[${name}]`
  return normalizeLinkBaseUrl(`http://${name}:${port}`)
}

/** Attach the same trusted link to an evidence card and each of its passages. */
export function attachEvidenceLink(cards, baseValue) {
  if (!Array.isArray(cards)) return
  for (const card of cards) {
    if (!card || typeof card !== 'object') continue
    const openUrl = documentOpenUrl(baseValue, card.knowledgeBaseId, card.knowledgeId)
    if (!openUrl) continue
    card.openUrl = openUrl
    for (const passage of Array.isArray(card.passages) ? card.passages : []) {
      if (passage && typeof passage === 'object') passage.openUrl = openUrl
    }
  }
}

/** Attach a loopback reader link (rather than an official SPA deep link). */
export function attachEvidenceReaderLink(cards, baseValue, bind = (url) => url) {
  if (!Array.isArray(cards)) return
  for (const card of cards) {
    if (!card || typeof card !== 'object') continue
    const openUrl = bind(documentReaderUrl(baseValue, card.knowledgeBaseId, card.knowledgeId))
    if (!openUrl) continue
    card.openUrl = openUrl
    for (const passage of Array.isArray(card.passages) ? card.passages : []) {
      if (passage && typeof passage === 'object') passage.openUrl = openUrl
    }
  }
}
