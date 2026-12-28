/**
 * Settings for the on-demand WeKnora knowledge connector.
 *
 * WeKnora owns shared enterprise knowledge (documents and compiled Wiki).
 * Project/session bindings in this file only narrow which knowledge bases a
 * tool call may use; they are not project-experience memory and never cause
 * prompt injection. Read-only retrieval is always available; two additional
 * knowledge-management operations are enabled by default through
 * `management.enabled`; an explicit `false` opts out.
 * Explicit owner-authorized full control is a separate, higher-risk opt-in
 * through `control.enabled`; it requires a managed key with full_access.
 * Old per-tool switches and automatic-retrieval settings are deliberately not
 * part of the persisted schema anymore.
 */
import path from 'node:path'
import { normalizeLinkBaseUrl } from './source-links.js'

const LIMITS = Object.freeze({
  maxResults: [1, 20],
  maxChunkChars: [100, 8000],
  maxReadChars: [500, 30000],
  requestTimeoutMs: [100, 120000],
})
const TOOL_PREFIX = /^[a-z][a-z0-9_]{0,31}$/

/** Internal projection passed to the official client factory. */
export const UNIFIED_TOOLS = Object.freeze({
  listKnowledgeBases: true,
  search: true,
  readDocument: true,
  ask: false,
})

/** Managed-key capabilities needed for management tools. */
export const MANAGEMENT_CAPABILITIES = Object.freeze(['retrieve', 'ingest', 'manage_kbs'])
const KNOWN_CAPABILITIES = Object.freeze(['retrieve', 'ingest', 'manage_kbs'])

export class SettingsError extends Error {
  constructor(code) { super(code); this.name = 'SettingsError'; this.code = code }
}

const fail = (code) => { throw new SettingsError(code) }
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const oneOf = (value, fallback, [min, max], code) => {
  const result = value ?? fallback
  if (!Number.isInteger(result) || result < min || result > max) fail(code)
  return result
}
function optional(value, max, code) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') fail(code)
  const trimmed = value.trim().slice(0, max + 1)
  if (!trimmed || trimmed.length > max || /[\u0000-\u001F\u007F]/.test(trimmed)) fail(code)
  return trimmed
}

function validatedBase(value) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !value.trim()) return undefined
  let url
  try { url = new URL(value.trim()) } catch { fail('invalid_base_url') }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') fail('invalid_base_url')
  if (url.username || url.password) fail('base_url_credentials_forbidden')
  if (url.search || url.hash) fail('invalid_base_url')
  url.pathname = url.pathname.replace(/\/+$/, '')
  if (!/\/api\/v\d+$/.test(url.pathname)) url.pathname = `${url.pathname}/api/v1`
  return url.toString().replace(/\/$/, '')
}

function validatedLinkBase(value) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !value.trim() || value.length > 2048 || /[\u0000-\u001F\u007F]/.test(value)) {
    fail('invalid_link_base_url')
  }
  let url
  try { url = new URL(value.trim()) } catch { fail('invalid_link_base_url') }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') fail('invalid_link_base_url')
  if (url.username || url.password) fail('link_base_url_credentials_forbidden')
  if (url.search || url.hash) fail('invalid_link_base_url')
  const normalized = normalizeLinkBaseUrl(value)
  if (!normalized) fail('invalid_link_base_url')
  return normalized
}

function validatedKey(value) {
  if (typeof value !== 'string') fail('invalid_api_key')
  const key = value.trim()
  if (key.length < 8 || key.length > 4096 || !/^[\x21-\x7E]+$/.test(key)) fail('invalid_api_key')
  return key
}

function knowledgeIds(value, code) {
  if (!Array.isArray(value) || value.length > 500) fail(code)
  const ids = []
  for (const entry of value) {
    if (typeof entry !== 'string') fail(code)
    const id = entry.trim()
    if (!id || id.length > 128 || /[\u0000-\u001F\u007F]/.test(id)) fail(code)
    if (!ids.includes(id)) ids.push(id)
  }
  return ids
}

function normalizedProjects(value) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 100) fail('invalid_context_projects')
  const seen = new Set()
  return value.map((entry) => {
    if (!record(entry) || typeof entry.path !== 'string') fail('invalid_context_projects')
    const rawPath = entry.path.trim()
    if (!rawPath || rawPath.length > 1000 || /[\u0000-\u001F\u007F]/.test(rawPath) || !path.isAbsolute(rawPath)) {
      fail('invalid_context_projects')
    }
    const resolvedPath = path.normalize(rawPath).replace(/[\\/]+$/, '') || path.parse(rawPath).root
    const key = process.platform === 'win32' ? resolvedPath.toLowerCase() : resolvedPath
    if (seen.has(key)) fail('invalid_context_projects')
    seen.add(key)
    const label = optional(entry.label, 80, 'invalid_context_projects')
    const knowledgeBaseIds = knowledgeIds(entry.knowledgeBaseIds ?? [], 'invalid_context_projects')
    return { ...(label ? { label } : {}), path: resolvedPath, knowledgeBaseIds }
  })
}

function normalizedSessions(value) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 100) fail('invalid_context_sessions')
  const seen = new Set()
  return value.map((entry) => {
    if (!record(entry)) fail('invalid_context_sessions')
    const sessionId = optional(entry.sessionId, 256, 'invalid_context_sessions')
    if (!sessionId || seen.has(sessionId)) fail('invalid_context_sessions')
    seen.add(sessionId)
    const label = optional(entry.label, 80, 'invalid_context_sessions')
    const knowledgeBaseIds = knowledgeIds(entry.knowledgeBaseIds ?? [], 'invalid_context_sessions')
    return { ...(label ? { label } : {}), sessionId, knowledgeBaseIds }
  })
}

function normalizedScope(value) {
  if (value === undefined) value = {}
  if (!record(value)) fail('invalid_scope_bindings')
  return { projects: normalizedProjects(value.projects), sessions: normalizedSessions(value.sessions) }
}

/**
 * Read the scope used by tools and the settings view. `context` and `wiki` are
 * accepted only as migration inputs from 0.3.x; new saves write `scope` and
 * `maxReadChars` and no longer persist automatic-injection options.
 */
export function resolveKnowledgeOptions(raw) {
  if (!record(raw)) raw = {}
  const legacyContext = record(raw.context) ? raw.context : undefined
  const scopeSource = raw.scope !== undefined ? raw.scope : legacyContext
  const legacyWiki = record(raw.wiki) ? raw.wiki : undefined
  return {
    scope: normalizedScope(scopeSource),
    allowedKnowledgeBaseIds: knowledgeIds(raw.allowedKnowledgeBaseIds ?? [], 'invalid_scope'),
    maxReadChars: oneOf(raw.maxReadChars ?? legacyWiki?.maxReadChars, 12000, [500, 30000], 'invalid_max_read_chars'),
  }
}

/**
 * Merge a settings draft with existing profile values. Omitted/blank apiKey
 * keeps the saved key; clearCredential only clears a manual credential. A
 * managed key must be revoked through the dedicated authenticated action so a
 * local erase cannot silently orphan a live server credential.
 */
export function normalizeRetrievalSettings(input, existing = {}) {
  if (!record(input)) fail('invalid_settings')
  if (!record(existing)) existing = {}
  const enabled = input.enabled === undefined ? existing.enabled === true : input.enabled
  if (typeof enabled !== 'boolean') fail('invalid_enabled')
  if (input.clearCredential !== undefined && typeof input.clearCredential !== 'boolean') fail('invalid_settings')
  const hadManaged = record(existing.managed) && typeof existing.managed.keyId === 'string'
  let apiKey = typeof existing.apiKey === 'string' && existing.apiKey ? existing.apiKey : undefined
  let managed = hadManaged ? existing.managed : undefined
  if (input.apiKey !== undefined && input.apiKey !== null && input.apiKey !== '') {
    if (hadManaged) fail('managed_credential_locked')
    apiKey = validatedKey(input.apiKey)
    managed = undefined
  }
  if (input.clearCredential === true) {
    if (hadManaged) fail('managed_revoke_required')
    apiKey = undefined
    managed = undefined
  }
  const baseInput = input.baseUrl === undefined ? existing.baseUrl : input.baseUrl
  const baseUrl = validatedBase(baseInput)
  const linkInput = input.linkBaseUrl === undefined ? existing.linkBaseUrl : input.linkBaseUrl
  const linkBaseUrl = validatedLinkBase(linkInput)

  const idsInput = input.knowledgeBaseIds === undefined ? existing.knowledgeBaseIds ?? [] : input.knowledgeBaseIds
  const knowledgeBaseIds = knowledgeIds(idsInput, 'invalid_scope')
  const maxResults = oneOf(input.maxResults ?? existing.maxResults, 8, LIMITS.maxResults, 'invalid_max_results')
  const maxChunkChars = oneOf(input.maxChunkChars ?? existing.maxChunkChars, 1200, LIMITS.maxChunkChars, 'invalid_max_chunk_chars')
  const requestTimeoutMs = oneOf(input.requestTimeoutMs ?? existing.requestTimeoutMs, 30000, LIMITS.requestTimeoutMs, 'invalid_timeout')
  const toolPrefix = input.toolPrefix ?? existing.toolPrefix ?? 'weknora'
  if (typeof toolPrefix !== 'string' || !TOOL_PREFIX.test(toolPrefix)) fail('invalid_tool_prefix')
  const agentId = typeof existing.agentId === 'string' && existing.agentId ? existing.agentId.slice(0, 128) : undefined
  const tenantInput = input.tenantId === undefined ? existing.tenantId : input.tenantId
  const tenantId = optional(tenantInput, 128, 'invalid_tenant_id')
  let management = existing.management?.enabled !== false
  if (input.management !== undefined) {
    if (!record(input.management)
      || (input.management.enabled !== undefined && typeof input.management.enabled !== 'boolean')) {
      fail('invalid_management')
    }
    if (input.management.enabled !== undefined) management = input.management.enabled
  }
  let control = existing.control?.enabled === true
  if (input.control !== undefined) {
    if (!record(input.control)
      || (input.control.enabled !== undefined && typeof input.control.enabled !== 'boolean')) {
      fail('invalid_control')
    }
    if (input.control.enabled !== undefined) control = input.control.enabled
  }

  // Retained as fixed transport values for the official client. They are not
  // user-facing: this connector never registers ask/chat or resources.
  const resourceUrls = existing.resourceUrls === 'public' ? 'public' : 'handle'
  const chatTimeoutMs = oneOf(existing.chatTimeoutMs, 300000, [100, 600000], 'invalid_timeout')

  const scopeInput = input.scope !== undefined ? input.scope
    : existing.scope !== undefined ? existing.scope
      : input.context !== undefined ? input.context : existing.context
  const options = resolveKnowledgeOptions({
    scope: scopeInput,
    maxReadChars: input.maxReadChars ?? existing.maxReadChars,
    wiki: input.wiki !== undefined ? input.wiki : existing.wiki,
  })

  return {
    enabled,
    ...(apiKey ? { apiKey } : {}),
    ...(managed ? { managed } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(linkBaseUrl ? { linkBaseUrl } : {}),
    tools: { ...UNIFIED_TOOLS },
    knowledgeBaseIds,
    // Deployment policy is never taken from the browser draft.
    ...(existing.allowedKnowledgeBaseIds !== undefined
      ? { allowedKnowledgeBaseIds: knowledgeIds(existing.allowedKnowledgeBaseIds, 'invalid_scope') } : {}),
    maxResults,
    maxChunkChars,
    maxReadChars: options.maxReadChars,
    requestTimeoutMs,
    chatTimeoutMs,
    resourceUrls,
    toolPrefix,
    ...(agentId ? { agentId } : {}),
    ...(tenantId ? { tenantId } : {}),
    scope: options.scope,
    management: { enabled: management },
    control: { enabled: control },
  }
}

/** Whitelist and default a draft for the browser. This result never contains apiKey. */
export function retrievalSettingsView(raw, runtime, gatewayOrigin) {
  const source = record(raw) ? raw : {}
  const cfg = runtime?.config
  const fallbackBaseUrl = `${String(gatewayOrigin || '').replace(/\/$/, '')}/api/v1`
  const sourceScope = record(source.scope) ? source.scope : record(source.context) ? source.context : {}
  const sourceWiki = record(source.wiki) ? source.wiki : {}
  const bounded = (value, fallback, [min, max]) => Number.isInteger(value) && value >= min && value <= max ? value : fallback
  const maxResults = cfg?.maxResults ?? bounded(source.maxResults, 8, LIMITS.maxResults)
  const maxChunkChars = cfg?.maxChunkChars ?? bounded(source.maxChunkChars, 1200, LIMITS.maxChunkChars)
  const maxReadChars = runtime?.maxReadChars ?? bounded(source.maxReadChars ?? sourceWiki.maxReadChars, 12000, LIMITS.maxReadChars)
  const requestTimeoutMs = cfg?.requestTimeoutMs ?? bounded(source.requestTimeoutMs, 30000, LIMITS.requestTimeoutMs)
  const managed = record(source.managed) && typeof source.managed.keyId === 'string'
  const managedCapabilities = managed && Array.isArray(source.managed.capabilities)
    ? KNOWN_CAPABILITIES.filter((capability) => source.managed.capabilities.includes(capability))
    : []
  const managedHasManagement = MANAGEMENT_CAPABILITIES.every((capability) => managedCapabilities.includes(capability))
  const managedFullAccess = managed && source.managed.fullAccess === true
  const managementRequested = source.management?.enabled !== false
  const controlRequested = source.control?.enabled === true
  const projectRows = Array.isArray(runtime?.scope?.projects) ? runtime.scope.projects : Array.isArray(sourceScope.projects) ? sourceScope.projects : []
  const sessionRows = Array.isArray(runtime?.scope?.sessions) ? runtime.scope.sessions : Array.isArray(sourceScope.sessions) ? sourceScope.sessions : []
  return {
    enabled: source.enabled === true,
    allowedKnowledgeBaseIds: runtime?.allowedKnowledgeBaseIds ?? [],
    baseUrl: typeof source.baseUrl === 'string' ? source.baseUrl : '',
    linkBaseUrl: cfg?.linkBaseUrl || (typeof source.linkBaseUrl === 'string' ? source.linkBaseUrl : ''),
    credentialSaved: typeof source.apiKey === 'string' && source.apiKey.length > 0,
    managedCredential: managed,
    managed: managed ? {
      name: typeof source.managed.name === 'string' ? source.managed.name.slice(0, 140) : '',
      workspaceName: typeof source.managed.workspaceName === 'string' ? source.managed.workspaceName.slice(0, 100) : '',
      createdAt: typeof source.managed.createdAt === 'string' ? source.managed.createdAt.slice(0, 40) : '',
    } : null,
    knowledgeBaseIds: Array.isArray(cfg?.knowledgeBaseIds) ? [...cfg.knowledgeBaseIds]
      : Array.isArray(source.knowledgeBaseIds) ? source.knowledgeBaseIds.filter((x) => typeof x === 'string') : [],
    maxResults,
    maxChunkChars,
    maxReadChars,
    requestTimeoutMs,
    toolPrefix: cfg?.toolPrefix ?? 'weknora',
    tenantId: cfg?.tenantId ?? (typeof source.tenantId === 'string' ? source.tenantId : ''),
    management: {
      enabled: managementRequested,
      managedCapabilities,
      needsAuthorization: managed && managementRequested && !managedFullAccess && !managedHasManagement,
      needsDowngrade: managed && !managementRequested && managedHasManagement && !managedFullAccess,
    },
    control: {
      enabled: controlRequested,
      managedFullAccess,
      needsAuthorization: managed && controlRequested && !managedFullAccess,
      needsDowngrade: managed && !controlRequested && managedFullAccess,
    },
    scope: {
      projects: projectRows.filter((p) => record(p) && typeof p.path === 'string').map((p) => ({
        ...(typeof p.label === 'string' && p.label ? { label: p.label } : {}), path: p.path,
        knowledgeBaseIds: Array.isArray(p.knowledgeBaseIds) ? p.knowledgeBaseIds.filter((id) => typeof id === 'string') : [],
      })),
      sessions: sessionRows.filter((s) => record(s) && typeof s.sessionId === 'string').map((s) => ({
        ...(typeof s.label === 'string' && s.label ? { label: s.label } : {}), sessionId: s.sessionId,
        knowledgeBaseIds: Array.isArray(s.knowledgeBaseIds) ? s.knowledgeBaseIds.filter((id) => typeof id === 'string') : [],
      })),
    },
    effectiveBaseUrl: cfg?.baseUrl || (typeof source.baseUrl === 'string' && source.baseUrl) || fallbackBaseUrl,
    effectiveLinkBaseUrl: cfg?.linkBaseUrl || runtime?.openBaseUrl || normalizeLinkBaseUrl(gatewayOrigin) || '',
  }
}

/** Persistable raw after provisioning. Keeps user choices and never drops unrelated keys. */
export function withManagedCredential(settings, managed, secret) {
  return { ...settings, apiKey: secret, managed }
}
