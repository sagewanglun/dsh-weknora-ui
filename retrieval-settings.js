/**
 * Pure validation for the retrieval section saved through the DSH settings UI.
 * Secrets are accepted as input but are never returned by the view function.
 */
const LIMITS = Object.freeze({
  maxResults: [1, 50],
  maxChunkChars: [100, 8000],
  requestTimeoutMs: [100, 120000],
  chatTimeoutMs: [100, 600000],
})
const TOOL_PREFIX = /^[a-z][a-z0-9_]{0,31}$/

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
function bool(value, fallback, code) {
  if (value === undefined) return fallback
  if (typeof value !== 'boolean') fail(code)
  return value
}

function validatedBase(value) {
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

function validatedKey(value) {
  if (typeof value !== 'string') fail('invalid_api_key')
  const key = value.trim()
  if (key.length < 8 || key.length > 4096 || !/^[\x21-\x7E]+$/.test(key)) fail('invalid_api_key')
  return key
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
  const enabled = bool(input.enabled, false, 'invalid_enabled')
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
  const baseUrl = validatedBase(input.baseUrl)

  if (!record(input.tools)) fail('invalid_tools')
  for (const name of ['listKnowledgeBases', 'search', 'readDocument', 'ask']) {
    if (typeof input.tools[name] !== 'boolean') fail('invalid_tools')
  }
  const tools = {
    listKnowledgeBases: input.tools.listKnowledgeBases,
    search: input.tools.search,
    readDocument: input.tools.readDocument,
    ask: input.tools.ask,
  }
  if (!Object.values(tools).some(Boolean)) fail('no_tools')
  if (managed && tools.ask) fail('managed_readonly_tools')

  if (!Array.isArray(input.knowledgeBaseIds)) fail('invalid_scope')
  const knowledgeBaseIds = []
  for (const entry of input.knowledgeBaseIds) {
    if (typeof entry !== 'string') fail('invalid_scope')
    const id = entry.trim()
    if (!id || id.length > 128 || /[\u0000-\u001F\u007F]/.test(id)) fail('invalid_scope')
    if (!knowledgeBaseIds.includes(id)) knowledgeBaseIds.push(id)
  }
  if (knowledgeBaseIds.length > 500) fail('invalid_scope')

  const maxResults = oneOf(input.maxResults, 8, LIMITS.maxResults, 'invalid_max_results')
  const maxChunkChars = oneOf(input.maxChunkChars, 1200, LIMITS.maxChunkChars, 'invalid_max_chunk_chars')
  const requestTimeoutMs = oneOf(input.requestTimeoutMs, 30000, LIMITS.requestTimeoutMs, 'invalid_timeout')
  const chatTimeoutMs = oneOf(input.chatTimeoutMs, 300000, LIMITS.chatTimeoutMs, 'invalid_timeout')
  if (input.resourceUrls !== 'handle' && input.resourceUrls !== 'public') fail('invalid_resource_urls')
  if (typeof input.toolPrefix !== 'string' || !TOOL_PREFIX.test(input.toolPrefix)) fail('invalid_tool_prefix')
  const agentId = optional(input.agentId, 128, 'invalid_agent_id')
  const tenantId = optional(input.tenantId, 128, 'invalid_tenant_id')

  const autoInput = input.auto
  if (!record(autoInput) || typeof autoInput.enabled !== 'boolean') fail('invalid_auto')
  const auto = autoInput.enabled ? {
    enabled: true,
    maxResults: oneOf(autoInput.maxResults, Math.min(4, maxResults), [1, maxResults], 'invalid_auto'),
    maxChunkChars: oneOf(autoInput.maxChunkChars, Math.min(1200, maxChunkChars), [100, maxChunkChars], 'invalid_auto'),
    timeoutMs: oneOf(autoInput.timeoutMs, Math.min(8000, requestTimeoutMs), [50, requestTimeoutMs], 'invalid_auto'),
    minQueryChars: oneOf(autoInput.minQueryChars, 4, [1, 100], 'invalid_auto'),
  } : { enabled: false }

  return {
    enabled,
    ...(apiKey ? { apiKey } : {}),
    ...(managed ? { managed } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    tools,
    knowledgeBaseIds,
    maxResults,
    maxChunkChars,
    requestTimeoutMs,
    chatTimeoutMs,
    resourceUrls: input.resourceUrls,
    toolPrefix: input.toolPrefix,
    ...(agentId ? { agentId } : {}),
    ...(tenantId ? { tenantId } : {}),
    auto,
  }
}

/** Whitelist and default a draft for the browser. This result never contains apiKey. */
export function retrievalSettingsView(raw, runtime, gatewayOrigin) {
  const source = record(raw) ? raw : {}
  const cfg = runtime?.config
  const fallbackBaseUrl = `${String(gatewayOrigin || '').replace(/\/$/, '')}/api/v1`
  const auto = runtime?.auto?.enabled ? runtime.auto : { enabled: false }
  const rawAuto = record(source.auto) ? source.auto : {}
  const bounded = (value, fallback, [min, max]) => Number.isInteger(value) && value >= min && value <= max ? value : fallback
  const maxResults = cfg?.maxResults ?? bounded(source.maxResults, 8, LIMITS.maxResults)
  const maxChunkChars = cfg?.maxChunkChars ?? bounded(source.maxChunkChars, 1200, LIMITS.maxChunkChars)
  const requestTimeoutMs = cfg?.requestTimeoutMs ?? bounded(source.requestTimeoutMs, 30000, LIMITS.requestTimeoutMs)
  const managed = record(source.managed) && typeof source.managed.keyId === 'string'
  return {
    enabled: source.enabled === true,
    baseUrl: typeof source.baseUrl === 'string' ? source.baseUrl : '',
    credentialSaved: typeof source.apiKey === 'string' && source.apiKey.length > 0,
    managedCredential: managed,
    managed: managed ? {
      name: typeof source.managed.name === 'string' ? source.managed.name.slice(0, 140) : '',
      workspaceName: typeof source.managed.workspaceName === 'string' ? source.managed.workspaceName.slice(0, 100) : '',
      createdAt: typeof source.managed.createdAt === 'string' ? source.managed.createdAt.slice(0, 40) : '',
    } : null,
    tools: {
      listKnowledgeBases: cfg?.tools.listKnowledgeBases ?? (source.tools?.listKnowledgeBases !== false),
      search: cfg?.tools.search ?? (source.tools?.search !== false),
      readDocument: cfg?.tools.readDocument ?? (source.tools?.readDocument !== false),
      ask: cfg?.tools.ask ?? (source.tools?.ask === true),
    },
    knowledgeBaseIds: Array.isArray(cfg?.knowledgeBaseIds) ? [...cfg.knowledgeBaseIds]
      : Array.isArray(source.knowledgeBaseIds) ? source.knowledgeBaseIds.filter((x) => typeof x === 'string') : [],
    maxResults,
    maxChunkChars,
    requestTimeoutMs,
    chatTimeoutMs: cfg?.chatTimeoutMs ?? bounded(source.chatTimeoutMs, 300000, LIMITS.chatTimeoutMs),
    resourceUrls: cfg?.resourceUrls ?? (source.resourceUrls === 'public' ? 'public' : 'handle'),
    toolPrefix: cfg?.toolPrefix ?? 'weknora',
    agentId: cfg?.agentId ?? (typeof source.agentId === 'string' ? source.agentId : ''),
    tenantId: cfg?.tenantId ?? (typeof source.tenantId === 'string' ? source.tenantId : ''),
    auto: auto.enabled ? {
      enabled: true, maxResults: auto.maxResults, maxChunkChars: auto.maxChunkChars,
      timeoutMs: auto.timeoutMs, minQueryChars: auto.minQueryChars,
    } : {
      enabled: false,
      maxResults: typeof rawAuto.maxResults === 'number' ? rawAuto.maxResults : Math.min(4, maxResults),
      maxChunkChars: typeof rawAuto.maxChunkChars === 'number' ? rawAuto.maxChunkChars : Math.min(1200, maxChunkChars),
      timeoutMs: typeof rawAuto.timeoutMs === 'number' ? rawAuto.timeoutMs : Math.min(8000, requestTimeoutMs),
      minQueryChars: typeof rawAuto.minQueryChars === 'number' ? rawAuto.minQueryChars : 4,
    },
    // A configured runtime without an explicit baseUrl uses the default
    // WeKnora endpoint derived from the local gateway, not the gateway as API.
    effectiveBaseUrl: cfg?.baseUrl || (typeof source.baseUrl === 'string' && source.baseUrl) || fallbackBaseUrl,
  }
}

/** Persistable raw after provisioning. Keeps user choices and never drops unrelated keys. */
export function withManagedCredential(settings, managed, secret) {
  const next = { ...settings, apiKey: secret, managed }
  return next
}
