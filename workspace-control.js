/**
 * Opt-in, owner-authorized workspace control through WeKnora's REST API.
 *
 * This is deliberately not part of the default retrieval surface. A managed
 * full-access key is minted only after the signed-in workspace owner changes
 * the setting and confirms the warning. The generic tool remains scoped to the
 * configured WeKnora origin and /api/v1 base, cannot reach account or tenant
 * administration routes, and never accepts an arbitrary URL or credential.
 */
import { approve, checkTarget } from './knowledge-access.js'

export const WORKSPACE_API_SUFFIX = 'workspace_api'
export const MAX_RESPONSE_BYTES = 512 * 1024
export const MAX_RESULT_CHARS = 48_000
const MAX_BODY_BYTES = 128 * 1024
const METHODS = Object.freeze(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
const SECRET_FIELD = /^(?:api[_-]?key|apikey|token|access[_-]?token|refresh[_-]?token|password|passwd|secret|client[_-]?secret|authorization|cookie|set[_-]?cookie)$/i
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const control = /[\u0000-\u001F\u007F]/

export class WorkspaceControlError extends Error {
  constructor(code, status = 0) {
    super(code)
    this.name = 'WorkspaceControlError'
    this.code = code
    this.status = status
  }
}

export const workspaceControlErrorCode = (error) => error instanceof WorkspaceControlError ? error.code : 'unexpected'
const chars = (value) => Array.from(value)
const bounded = (value, max) => chars(value).slice(0, max).join('')
const clean = (value, max) => bounded(String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' '), max).trim()

/** Resolve a workspace-relative REST path, rejecting URL escapes and admin-only route families. */
export function resolveWorkspacePath(baseUrl, inputPath) {
  if (typeof inputPath !== 'string') throw new WorkspaceControlError('invalid_path')
  const trimmed = inputPath.trim()
  if (!trimmed || trimmed.length > 2000 || trimmed.startsWith('//') || control.test(trimmed) || /[\\?#]/.test(trimmed) || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    throw new WorkspaceControlError('invalid_path')
  }
  let base
  try { base = new URL(baseUrl) } catch { throw new WorkspaceControlError('invalid_base_url') }
  if ((base.protocol !== 'http:' && base.protocol !== 'https:') || base.username || base.password || base.search || base.hash) {
    throw new WorkspaceControlError('invalid_base_url')
  }
  const baseSegments = base.pathname.split('/').filter(Boolean)
  const given = trimmed.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!given || given.includes('//')) throw new WorkspaceControlError('invalid_path')
  let segments
  try {
    segments = given.split('/').map((segment) => decodeURIComponent(segment))
  } catch {
    throw new WorkspaceControlError('invalid_path')
  }
  // Accept either a path relative to the configured /api/v1 root or an
  // explicitly /api/v1-prefixed path. Never accept a second origin.
  if (segments.length > baseSegments.length && baseSegments.every((part, index) => segments[index] === part)) {
    segments = segments.slice(baseSegments.length)
  } else if (segments[0] === 'api' && /^v\d+$/.test(segments[1] || '')) {
    segments = segments.slice(2)
  }
  if (segments.length === 0) throw new WorkspaceControlError('invalid_path')
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || /[\\/\u0000-\u001F\u007F]/.test(segment)) {
      throw new WorkspaceControlError('invalid_path')
    }
  }
  const first = segments[0].toLowerCase()
  const lower = segments.map((segment) => segment.toLowerCase())
  if (first === 'auth' || first === 'system' || first === 'platform' || first === 'tenants' || first === 'users' || first === 'user' || first === 'me'
    || lower.some((segment) => segment === 'api-keys' || segment.startsWith('api-principal'))) {
    throw new WorkspaceControlError('path_forbidden')
  }
  const encoded = segments.map((segment) => encodeURIComponent(segment)).join('/')
  const prefix = base.pathname.replace(/\/+$/, '')
  const url = new URL(`${base.origin}${prefix}/${encoded}`)
  if (url.origin !== base.origin || !url.pathname.startsWith(`${prefix}/`)) {
    throw new WorkspaceControlError('invalid_path')
  }
  return { url, path: `/${encoded}` }
}

export function normalizeWorkspaceQuery(query) {
  const entries = query === undefined || query === null ? [] : isRecord(query) ? Object.entries(query) : null
  if (!entries || entries.length > 50) throw new WorkspaceControlError('invalid_query')
  const result = []
  for (const [key, raw] of entries) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_.-]{0,79}$/.test(key)) throw new WorkspaceControlError('invalid_query')
    const values = Array.isArray(raw) ? raw : [raw]
    if (values.length === 0 || values.length > 20) throw new WorkspaceControlError('invalid_query')
    for (const value of values) {
      if (typeof value === 'string') {
        if (value.length > 2000 || control.test(value)) throw new WorkspaceControlError('invalid_query')
        result.push([key, value])
      } else if (typeof value === 'number' && Number.isFinite(value)) {
        result.push([key, String(value)])
      } else if (typeof value === 'boolean') {
        result.push([key, value ? 'true' : 'false'])
      } else {
        throw new WorkspaceControlError('invalid_query')
      }
    }
  }
  return result
}

export function normalizeWorkspaceBody(body) {
  if (body === undefined || body === null) return undefined
  if (typeof body !== 'object' || Array.isArray(body)) throw new WorkspaceControlError('invalid_body')
  let json
  try { json = JSON.stringify(body) } catch { throw new WorkspaceControlError('invalid_body') }
  if (!json || Buffer.byteLength(json, 'utf8') > MAX_BODY_BYTES) throw new WorkspaceControlError('body_too_large')
  // Ensure the request carries plain JSON, not getters or other object values.
  try { return JSON.parse(json) } catch { throw new WorkspaceControlError('invalid_body') }
}

/** Remove common credential fields recursively before a workspace object reaches the model. */
export function sanitizeWorkspaceValue(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value
  if (depth > 24) return '[depth limit]'
  if (seen.has(value)) return '[circular]'
  seen.add(value)
  if (Array.isArray(value)) return value.map((entry) => sanitizeWorkspaceValue(entry, depth + 1, seen))
  const result = {}
  for (const [key, entry] of Object.entries(value)) {
    if (SECRET_FIELD.test(key) && typeof entry === 'string' && entry.length > 0) result[key] = '[redacted]'
    else result[key] = sanitizeWorkspaceValue(entry, depth + 1, seen)
  }
  return result
}

/** A bounded, credential-redacted view of the exact request being approved. */
export function approvalParameterPreview(query, body) {
  const queryView = {}
  const entries = query ? [...query] : []
  for (const [key, value] of entries) {
    if (!Object.hasOwn(queryView, key)) queryView[key] = value
    else queryView[key] = Array.isArray(queryView[key]) ? [...queryView[key], value] : [queryView[key], value]
  }
  const parts = []
  if (entries.length) parts.push(`query: ${JSON.stringify(sanitizeWorkspaceValue(queryView))}`)
  if (body !== undefined) parts.push(`body: ${JSON.stringify(sanitizeWorkspaceValue(body))}`)
  if (!parts.length) return ''
  const text = parts.join('; ')
  return text.length > 1600 ? `${text.slice(0, 1597)}...` : text
}

function timeoutSignal(runtime, signal) {
  const ms = Math.max(100, Math.min(120000, Number.isInteger(runtime.config.requestTimeoutMs) ? runtime.config.requestTimeoutMs : 30000))
  const controller = new AbortController()
  let timer = null
  let onAbort = null
  if (signal?.aborted) {
    controller.abort(signal.reason)
  } else {
    if (signal) {
      onAbort = () => controller.abort(signal.reason)
      signal.addEventListener('abort', onAbort, { once: true })
    }
    // Keep the timer ref'ed while the request is pending. AbortSignal.timeout()
    // does not keep the event loop alive, so a short-lived CLI/test process can
    // exit before its request times out.
    timer = setTimeout(() => {
      controller.abort(new DOMException('workspace request timed out', 'TimeoutError'))
    }, ms)
  }
  return {
    signal: controller.signal,
    cleanup() {
      if (timer !== null) clearTimeout(timer)
      if (signal && onAbort) signal.removeEventListener('abort', onAbort)
    },
  }
}

function errorDetail(text, secret) {
  let detail = ''
  try {
    const parsed = JSON.parse(text)
    detail = clean(parsed?.error?.message ?? parsed?.message ?? parsed?.error ?? '', 600)
  } catch {
    detail = clean(text, 600)
  }
  if (secret) detail = detail.split(secret).join('[redacted]')
  return detail.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
}

function statusCode(status) {
  if (status === 400 || status === 422) return 'invalid_request'
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 409) return 'conflict'
  return 'upstream_error'
}

export function createWorkspaceControlTools(runtime, deps = {}) {
  if (runtime?.control?.enabled !== true) return []
  const config = runtime.config
  const name = `${config.toolPrefix}_${WORKSPACE_API_SUFFIX}`
  const fetchImpl = deps.fetchImpl ?? fetch
  const timeoutMs = Math.max(100, Math.min(120000, Number.isInteger(config.requestTimeoutMs) ? config.requestTimeoutMs : 30000))
  const rendered = (lines) => [{ type: 'text', text: lines.join('\n') }]

  return [{
    name,
    description: `Advanced full-control workspace operation on WeKnora when the user explicitly asks for it and the owner has enabled full control with a full-access API key. Call the WeKnora JSON REST API with a path relative to the configured /api/v1 base (for example "knowledge-bases" or "knowledge-bases/{id}"). Supports GET/POST/PUT/PATCH/DELETE; use query for filters/pagination and a JSON object for a request body. This can change or delete shared workspace data: before destructive or broad writes, verify the target and the user's intent, and never guess ids. Only API-key-authorized routes are available; account, auth, tenant/member settings, system, platform and API-key management routes are forbidden. Unavailable in a restricted knowledge scope. Writes require one-time host approval. File uploads must use ${config.toolPrefix}_upload_document. Responses are bounded, and common credential fields are redacted. No arbitrary URL is accepted.`,
    timeoutMs,
    isConcurrencySafe: () => false,
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        method: { type: 'string', enum: METHODS, description: 'HTTP method. Default GET.' },
        path: { type: 'string', description: 'Resource path relative to /api/v1, e.g. "knowledge-bases" or "knowledge-bases/{id}". A leading /api/v1/ prefix is accepted; full URLs, query strings and fragments are rejected.' },
        query: { type: 'object', additionalProperties: true, description: 'Optional query parameters as a flat object of string, number, boolean, or an array of those values.' },
        body: { type: 'object', additionalProperties: true, description: 'Optional JSON request body for POST/PUT/PATCH (maximum 128 KiB). Use the WeKnora resource schema; never include credentials.' },
      },
      required: ['path'],
    },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => rendered([value.rendered]) },
    async execute(args = {}, exec = {}) {
      if (!isRecord(args)) throw new WorkspaceControlError('invalid_arguments')
      if (args.method !== undefined && typeof args.method !== 'string') throw new WorkspaceControlError('invalid_method')
      const method = (args.method ?? 'GET').toUpperCase()
      if (!METHODS.includes(method)) throw new WorkspaceControlError('invalid_method')
      const resolved = resolveWorkspacePath(config.baseUrl, args.path)
      const query = normalizeWorkspaceQuery(args.query)
      const body = normalizeWorkspaceBody(args.body)
      if (body !== undefined && (method === 'GET' || method === 'DELETE')) throw new WorkspaceControlError('body_not_allowed')
      // A generic REST route cannot reliably be mapped back to a KB.
      // Only the dedicated tools are usable under a constrained scope.
      checkTarget(runtime, exec)
      if (method !== 'GET') {
        const effect = method === 'DELETE' ? '删除共享资源，可能无法恢复' : '可能创建、覆盖或修改共享资源'
        const preview = approvalParameterPreview(query, body)
        await approve(runtime, exec, name, `WeKnora ${method} /${resolved.path} · ${effect}。请核对本次调用的目标和参数。${preview ? ` ${preview}` : ''}`)
      }
      for (const [key, value] of query) resolved.url.searchParams.append(key, value)
      const headers = {
        Accept: 'application/json',
        'X-API-Key': config.apiKey,
        ...(config.tenantId ? { 'X-Tenant-ID': String(config.tenantId) } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      }
      const request = timeoutSignal(runtime, exec.signal)
      let response
      let bytes
      let contentType
      let declaredLength
      try {
        response = await fetchImpl(resolved.url, {
          method, headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          redirect: 'error',
          signal: request.signal,
        })
        contentType = String(response.headers?.get?.('content-type') || '').toLowerCase()
        declaredLength = Number(response.headers?.get?.('content-length'))
        if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
          try { await response.body?.cancel?.() } catch { /* best effort */ }
          throw new WorkspaceControlError('response_too_large', response.status)
        }
        try {
          bytes = Buffer.from(await response.arrayBuffer())
        } catch (error) {
          if (error?.name === 'TimeoutError') throw new WorkspaceControlError('timeout')
          if (error?.name === 'AbortError') throw new WorkspaceControlError('cancelled')
          throw new WorkspaceControlError('response_read_failed', response.status)
        }
      } catch (error) {
        if (error instanceof WorkspaceControlError) throw error
        if (error?.name === 'TimeoutError') throw new WorkspaceControlError('timeout')
        if (error?.name === 'AbortError') throw new WorkspaceControlError('cancelled')
        throw new WorkspaceControlError('unreachable')
      } finally {
        request.cleanup()
      }
      if (bytes.byteLength > MAX_RESPONSE_BYTES) throw new WorkspaceControlError('response_too_large', response.status)
      const rawText = bytes.toString('utf8')
      if (!response.ok) {
        const detail = errorDetail(rawText, config.apiKey)
        throw new Error(`${name}: ${statusCode(response.status)} (HTTP ${response.status})${detail ? `: ${detail}` : ''}`)
      }
      if (method === 'HEAD' || response.status === 204 || bytes.byteLength === 0) {
        return { ok: true, status: response.status, method, path: resolved.path, data: null, rendered: `${method} ${resolved.path} → HTTP ${response.status}（无响应体）` }
      }
      if (contentType && !contentType.includes('json') && !contentType.startsWith('text/')) {
        return {
          ok: true, status: response.status, method, path: resolved.path, binary: true, contentType, bytes: bytes.byteLength,
          rendered: `${method} ${resolved.path} → HTTP ${response.status}；非 JSON 响应（${contentType || 'unknown'}，${bytes.byteLength} 字节），未将二进制内容传给模型。`,
        }
      }
      let data
      try {
        data = JSON.parse(rawText)
      } catch {
        if (contentType.startsWith('text/')) {
          const text = bounded(rawText, 12000)
          return { ok: true, status: response.status, method, path: resolved.path, text, rendered: `${method} ${resolved.path} → HTTP ${response.status}\n${text}` }
        }
        throw new WorkspaceControlError('invalid_response', response.status)
      }
      const safe = sanitizeWorkspaceValue(data)
      let json
      try { json = JSON.stringify(safe) } catch { throw new WorkspaceControlError('invalid_response', response.status) }
      const head = `${method} ${resolved.path} → HTTP ${response.status}`
      if (json.length > MAX_RESULT_CHARS) {
        const preview = bounded(json, 8000)
        return {
          ok: true, status: response.status, method, path: resolved.path, truncated: true,
          responseChars: json.length,
          rendered: `${head}\n响应较大（${json.length} 字符），已截断。请使用筛选或分页参数重新请求。\nJSON 预览：\n${preview}`,
        }
      }
      return {
        ok: true, status: response.status, method, path: resolved.path,
        ...(isRecord(safe) || Array.isArray(safe) ? { data: safe } : { value: safe }),
        rendered: `${head}\n响应：\n${json}`,
      }
    },
  }]
}

/** Register the opt-in full-control surface. No prompt hooks, timers, or model calls. */
export function applyWorkspaceControlTools(ctx, runtime, deps = {}) {
  const definitions = createWorkspaceControlTools(runtime, deps)
  const names = []
  for (const definition of definitions) {
    try {
      if (typeof ctx.effect === 'function') ctx.effect(() => ctx.tools.register(definition), `dsh-weknora-ui: ${definition.name}`)
      else ctx.tools.register(definition)
      names.push(definition.name)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-weknora-ui: tool ${definition.name} could not register`, error)
    }
  }
  return names
}
