/**
 * Trusted, read-only links into the official WeKnora workspace.
 *
 * Link targets are routing metadata only: callers still enforce knowledge-base
 * scope before returning a citation. We never infer a host from content or
 * accept a model-supplied URL. The configured base or the plugin's own local
 * gateway is the sole origin, and IDs are encoded as opaque path/query values.
 */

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
