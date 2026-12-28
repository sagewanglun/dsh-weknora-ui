/**
 * Host half of the WeKnora UI bundle.
 *
 * It exposes the running WeKnora frontend through a loopback HTTP gateway so
 * that the frontend can be shown inside a DSH panel without changing
 * WeKnora's own X-Frame-Options. Requests, responses, uploads and SSE streams
 * pass through unchanged apart from the framing headers.
 *
 * When `retrieval` is configured, the host also registers the official
 * WeKnora retrieval tools with DSH so the conversation agent can search and
 * read the same knowledge bases. Explicitly enabled knowledge management adds
 * two write tools. The credential stays on the host: the config route
 * exposes only a sanitized, live-probed status.
 */
import http from 'node:http'
import https from 'node:https'
import {
  WeknoraClient,
  resolveConfig as resolveWeknoraConfig,
} from '@wxg-prc-cpg/dsh-weknora'
import { createTurnController } from './conversation.js'
import { applyUnifiedTools } from './unified-retrieval.js'
import { gatewayLinkBaseUrl } from './source-links.js'
import { createSourceReader } from './source-reader.js'
import { applyManagementTools } from './knowledge-management.js'
import { applyWorkspaceControlTools } from './workspace-control.js'
import { registerResearchSkill, RESEARCH_SKILL_NAME } from './research-skill.js'
import {
  createAuthSession,
  ensureManagedRetrievalKey,
  revokeManagedRetrievalKey,
  provisioningErrorCode,
} from './provisioning.js'
import {
  MANAGEMENT_CAPABILITIES,
  normalizeRetrievalSettings,
  resolveKnowledgeOptions,
  retrievalSettingsView,
  SettingsError,
  UNIFIED_TOOLS,
} from './retrieval-settings.js'

export const name = 'dsh-weknora-ui'
export const inject = ['webServer', 'tools', 'configEditor']

const CONFIG_PATH = '/api/dsh-weknora-ui/config'
const PROFILE_ENTRY_ID = 'weknora-ui'
const CONFIG_BODY_LIMIT = 512 * 1024
const DEFAULTS = {
  upstream: 'http://127.0.0.1:80',
  proxyHost: '127.0.0.1',
  proxyPort: 62080,
}

function optionalString(value, field) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') throw new Error(`${field} must be a string`)
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * Validate and canonicalize the WeKnora HTTP(S) base. The browser settings
 * form and the host's startup path use the same rules, so a value accepted
 * by the form is also accepted by the next plugin reload.
 *
 * @param {unknown} value - a WeKnora front-end/service address
 * @returns {URL}
 */
export function normalizeUpstream(value) {
  const raw = optionalString(value, 'upstream') ?? DEFAULTS.upstream
  let upstream
  try {
    upstream = new URL(raw)
  } catch {
    throw new Error(`upstream must be a valid URL, received ${JSON.stringify(raw)}`)
  }
  if (upstream.protocol !== 'http:' && upstream.protocol !== 'https:') {
    throw new Error('upstream must use http or https')
  }
  if (upstream.username || upstream.password) {
    throw new Error('upstream must not contain credentials; use a private network address instead')
  }
  if (upstream.search || upstream.hash) {
    throw new Error('upstream must not contain a query string or fragment')
  }
  return upstream
}

/**
 * Human-facing form of the base address. Root addresses omit the trailing
 * slash; a non-root base path keeps its exact canonical spelling.
 *
 * @param {URL} upstream
 */
export function formatUpstreamAddress(upstream) {
  const href = upstream.href
  return upstream.pathname === '/' && !upstream.search && !upstream.hash
    ? href.replace(/\/$/, '')
    : href
}

/** Read a small JSON request body without passing arbitrary content to the editor. */
async function readJsonBody(req, limit = CONFIG_BODY_LIMIT) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += bytes.length
    if (total > limit) throw new Error('body too large')
    chunks.push(bytes)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * A manually entered API key is never replaced implicitly. An owner can
 * switch to a managed key only when the request explicitly confirms it.
 */
export function canReplaceManualCredential(raw, payload) {
  const manual = isRecord(raw) && typeof raw.apiKey === 'string' && raw.apiKey !== '' && !isRecord(raw.managed)
  return !manual || (isRecord(payload) && payload.replaceManual === true)
}

function unifiedToolNames(config) {
  return ['search', 'read_document', 'list_knowledge_bases', 'list_documents'].map((suffix) => `${config.toolPrefix}_${suffix}`)
}

function unusableRetrieval(status, reason, enabled) {
  return {
    enabled, configured: false, status, reason, tools: [], client: null, config: null, timeoutMs: 0,
    maxReadChars: 12000, scope: { projects: [], sessions: [] },
    management: { requested: false, enabled: false, managedCredential: false, managedCapabilities: [], needsAuthorization: false, needsDowngrade: false },
    control: { requested: false, enabled: false, managedCredential: false, managedFullAccess: false, needsAuthorization: false, needsDowngrade: false },
  }
}

/**
 * Resolve the optional retrieval section. Missing `retrieval` keeps the bundle
 * in browse-only mode. Explicitly enabled retrieval is validated up front so a
 * typo never registers half-working tools. The official package stays the
 * authority for tool configuration; we only supply local defaults and a scope.
 *
 * @param {unknown} raw - config.retrieval from the bundle's Cordis row
 * @param {ReturnType<typeof resolveConfig>} gateway - resolved gateway config
 */
export function createRetrievalRuntime(raw, gateway) {
  if (raw === undefined || raw === null) return unusableRetrieval('disabled', 'not_enabled', false)
  if (!isRecord(raw)) return unusableRetrieval('misconfigured', 'invalid_retrieval', true)
  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') {
    return unusableRetrieval('misconfigured', 'invalid_enabled', true)
  }
  if (raw.enabled === false) return unusableRetrieval('disabled', 'disabled_by_config', false)
  if (raw.management !== undefined && (!isRecord(raw.management)
    || (raw.management.enabled !== undefined && typeof raw.management.enabled !== 'boolean'))) {
    return unusableRetrieval('misconfigured', 'invalid_management', true)
  }
  if (raw.control !== undefined && (!isRecord(raw.control)
    || (raw.control.enabled !== undefined && typeof raw.control.enabled !== 'boolean'))) {
    return unusableRetrieval('misconfigured', 'invalid_control', true)
  }
  const managementRequested = raw.management?.enabled !== false
  const controlRequested = raw.control?.enabled === true

  let apiKey
  let baseUrl
  try {
    apiKey = optionalString(raw.apiKey, 'retrieval.apiKey')
    baseUrl = optionalString(raw.baseUrl, 'retrieval.baseUrl')
  } catch {
    return unusableRetrieval('misconfigured', 'invalid_credentials', true)
  }
  if (!apiKey) return unusableRetrieval('not_configured', 'missing_api_key', true)
  // The model-facing retrieval surface is four read-only operations behind
  // one on-demand search facade. Management tools are registered separately
  // by default and can be disabled explicitly. Older profile rows may still
  // contain per-tool switches; they are ignored and removed on settings save.
  const tools = { ...UNIFIED_TOOLS }
  const officialInput = {
    baseUrl: baseUrl ?? gateway.upstream.origin,
    apiKey,
    tools,
  }
  for (const key of [
    'knowledgeBaseIds', 'agentId', 'maxResults', 'maxChunkChars',
    'requestTimeoutMs', 'chatTimeoutMs', 'resourceUrls', 'toolPrefix',
  ]) {
    if (raw[key] !== undefined) officialInput[key] = raw[key]
  }
  // Tenant and agent ids are deployment configuration, not browser settings.
  // Keep an explicitly configured tenant id if one is ever needed.
  if (raw.tenantId !== undefined) officialInput.tenantId = raw.tenantId

  let config
  try {
    config = resolveWeknoraConfig(officialInput)
  } catch {
    // Official validation messages can echo configuration values. Do not log
    // or return them here, since one of those values is an API credential.
    return unusableRetrieval('misconfigured', 'invalid_config', true)
  }
  let knowledge
  try {
    knowledge = resolveKnowledgeOptions(raw)
  } catch {
    return unusableRetrieval('misconfigured', 'invalid_knowledge_options', true)
  }
  // A managed credential's grant is recorded at provisioning time. If the
  // requested mode differs, keep read-only retrieval available but withhold
  // management tools until the owner explicitly re-authorizes the key. A
  // manual key's capabilities cannot be inspected locally; WeKnora enforces
  // them when a management tool is actually called.
  const managedCredential = isRecord(raw.managed) && typeof raw.managed.keyId === 'string'
  const managedCapabilities = managedCredential && Array.isArray(raw.managed.capabilities)
    ? MANAGEMENT_CAPABILITIES.filter((capability) => raw.managed.capabilities.includes(capability))
    : []
  const managedHasManagement = MANAGEMENT_CAPABILITIES.every((capability) => managedCapabilities.includes(capability))
  const managedFullAccess = managedCredential && raw.managed.fullAccess === true
  const management = {
    requested: managementRequested,
    enabled: managementRequested && (!managedCredential || managedFullAccess || managedHasManagement),
    managedCredential,
    managedCapabilities,
    needsAuthorization: managedCredential && managementRequested && !managedFullAccess && !managedHasManagement,
    needsDowngrade: managedCredential && !managementRequested && managedHasManagement && !managedFullAccess,
  }
  const control = {
    requested: controlRequested,
    enabled: controlRequested && (!managedCredential || managedFullAccess),
    managedCredential,
    managedFullAccess,
    needsAuthorization: managedCredential && controlRequested && !managedFullAccess,
    needsDowngrade: managedCredential && !controlRequested && managedFullAccess,
  }
  return {
    enabled: true,
    configured: true,
    status: 'pending',
    reason: undefined,
    tools: unifiedToolNames(config),
    client: new WeknoraClient(config),
    config,
    timeoutMs: Math.min(config.requestTimeoutMs, 4000),
    // Shared by tool calls and explicit one-turn requests.
    maxReadChars: knowledge.maxReadChars,
    scope: knowledge.scope,
    allowedKnowledgeBaseIds: knowledge.allowedKnowledgeBaseIds,
    management,
    control,
  }
}

function retrievalSummary(runtime, status, reason) {
  return {
    enabled: runtime.enabled,
    status,
    reason: reason ?? null,
    tools: [...runtime.tools],
  }
}

/**
 * Probe the configured credential with the official client. This both proves
 * the key is accepted and tells the UI whether tools are truly usable; merely
 * having a non-empty key on disk is not enough to claim "connected".
 */
export async function probeRetrieval(runtime, reachable = true, gatewayOrigin) {
  if (!runtime.enabled) return retrievalSummary(runtime, 'disabled', runtime.reason)
  if (!runtime.configured) return retrievalSummary(runtime, runtime.status, runtime.reason)
  // The retrieval API can live on a different host from the embedded UI. Only
  // skip the credential probe when it uses the same origin as an unreachable
  // upstream UI; an independently configured endpoint is still checked.
  let sharesGatewayOrigin = true
  if (gatewayOrigin) {
    try {
      sharesGatewayOrigin = new URL(runtime.config.baseUrl).origin === new URL(gatewayOrigin).origin
    } catch {
      // Keep the conservative shared-origin behaviour for malformed input.
    }
  }
  if (!reachable && sharesGatewayOrigin) {
    return retrievalSummary(runtime, 'unreachable', 'upstream_unreachable')
  }
  try {
    const signal = AbortSignal.timeout(runtime.timeoutMs)
    const bases = await runtime.client.listKnowledgeBases(signal)
    // The official search tools use the configured ids verbatim. A key can be
    // valid and still be scoped away from a configured knowledge base; that
    // only shows up as a 403 on the first search. Check the same list the key
    // sees here so "connected" means the configured scope is actually usable.
    const visibleIds = new Set(
      bases.map((base) => (typeof base?.id === 'string' ? base.id : '')),
    )
    if (runtime.config.knowledgeBaseIds.some((id) => !visibleIds.has(id))) {
      return retrievalSummary(runtime, 'misconfigured', 'knowledge_base_unavailable')
    }
    return retrievalSummary(runtime, 'ready')
  } catch (error) {
    if (error?.status === 401 || error?.status === 403) {
      return retrievalSummary(runtime, 'unauthorized', 'invalid_credential')
    }
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      return retrievalSummary(runtime, 'unreachable', 'timeout')
    }
    if (typeof error?.status === 'number') {
      return retrievalSummary(runtime, 'error', `http_${Math.trunc(error.status)}`)
    }
    return retrievalSummary(runtime, 'unreachable', 'connection_failed')
  }
}

/**
 * Validate the bundle row and normalise it into values the gateway can use.
 * @param {unknown} raw
 */
export function resolveConfig(raw) {
  if (raw !== undefined && (raw === null || typeof raw !== 'object' || Array.isArray(raw))) {
    throw new Error('dsh-weknora-ui config must be an object')
  }
  const input = raw ?? {}
  const upstream = normalizeUpstream(input.upstream)

  const proxyHost = optionalString(input.proxyHost, 'proxyHost') ?? DEFAULTS.proxyHost
  const proxyPort = input.proxyPort === undefined ? DEFAULTS.proxyPort : input.proxyPort
  if (!Number.isInteger(proxyPort) || proxyPort < 0 || proxyPort > 65535) {
    throw new Error('proxyPort must be an integer between 0 and 65535 (0 chooses a free port)')
  }

  return { upstream, proxyHost, proxyPort }
}

function joinPath(basePath, requestPath) {
  const base = basePath.replace(/\/+$/, '')
  if (!base) return requestPath || '/'
  if (!requestPath || requestPath === '/') return `${base}/`
  return requestPath.startsWith('/') ? `${base}${requestPath}` : `${base}/${requestPath}`
}

function upstreamPath(upstream, requestPath) {
  return joinPath(upstream.pathname, requestPath)
}

/**
 * Strip a cookie Domain attribute. The frontend is served from the gateway
 * origin, so an upstream `Domain=localhost` cookie must become a host-only
 * cookie for the gateway or the browser would silently drop it.
 */
function stripCookieDomain(cookie) {
  return cookie.split(';').filter((part) => !/^\s*domain\s*=/i.test(part)).join(';')
}

function rewriteLocation(location, upstream, proxyOrigin) {
  if (typeof location !== 'string') return location
  if (location === upstream.origin) return proxyOrigin
  if (location.startsWith(`${upstream.origin}/`)) {
    return `${proxyOrigin}${location.slice(upstream.origin.length)}`
  }
  return location
}

function upstreamRequestHeaders(req, upstream) {
  const headers = { ...req.headers, host: upstream.host }
  // A proxy must not forward its own hop-by-hop upgrade request as a normal
  // HTTP request. WebSocket upgrades use the dedicated `upgrade` path below.
  delete headers.upgrade
  return headers
}

function probeUpstream(upstream, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const client = upstream.protocol === 'https:' ? https : http
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const request = client.request({
      protocol: upstream.protocol,
      hostname: upstream.hostname,
      port: upstream.port || undefined,
      method: 'HEAD',
      path: joinPath(upstream.pathname, '/'),
      headers: { host: upstream.host },
    }, (response) => {
      response.resume()
      finish(true)
    })
    request.setTimeout(timeoutMs, () => request.destroy(new Error('upstream probe timed out')))
    request.on('error', () => finish(false))
    request.end()
  })
}

/**
 * Create the HTTP gateway. It is exported separately from `apply` so the proxy
 * behaviour can be exercised without booting DSH.
 */
export function createGateway(config) {
  const { upstream, proxyHost, proxyPort } = config
  const observeAuthorization = typeof config.onAuthorization === 'function' ? config.onAuthorization : undefined
  const handleLocalRequest = typeof config.handleLocalRequest === 'function' ? config.handleLocalRequest : undefined
  const client = upstream.protocol === 'https:' ? https : http
  const sockets = new Set()

  const sendProxyError = (res, error) => {
    if (res.headersSent) {
      res.destroy(error)
      return
    }
    const message = error?.code === 'ECONNREFUSED'
      ? 'WeKnora is not reachable at the configured upstream address.'
      : 'WeKnora gateway could not complete the request.'
    res.writeHead(502, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>WeKnora unavailable</title><body style="margin:0;font:15px/1.6 system-ui,sans-serif;padding:32px;color:#3c4654"><h2 style="margin:0 0 8px">WeKnora 暂时不可用</h2><p style="margin:0;color:#6b7684">${message}</p></body></html>`)
  }

  const server = http.createServer(async (req, res) => {
    // Plugin-owned pages (currently the credential-free read-only source
    // reader) win only for their own namespace. Every other request remains
    // an unchanged pass-through to the official WeKnora application.
    if (handleLocalRequest) {
      try {
        if (await handleLocalRequest(req, res)) return
      } catch {
        if (!res.headersSent) {
          res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
          res.end('dsh-weknora-ui local page failed')
        } else {
          res.destroy()
        }
        return
      }
    }
    try {
      // The listener retains nothing itself; the plugin's auth session keeps
      // only a shape-checked access token in memory for explicit provisioning.
      observeAuthorization?.({
        authorization: req.headers?.authorization,
        method: req.method,
        path: req.url || '/',
      })
    } catch {
      // Credential observation must never affect the embedded application.
    }
    let proxyReq
    try {
      proxyReq = client.request({
        protocol: upstream.protocol,
        hostname: upstream.hostname,
        port: upstream.port || undefined,
        method: req.method,
        path: upstreamPath(upstream, req.url || '/'),
        headers: upstreamRequestHeaders(req, upstream),
      }, (proxyRes) => {
        const headers = { ...proxyRes.headers }

        // The gateway is the frame ancestor-facing origin. Removing these two
        // headers is the only change that lets the unmodified WeKnora app run
        // inside the DSH panel.
        delete headers['x-frame-options']
        delete headers['content-security-policy']
        delete headers['content-security-policy-report-only']
        delete headers['cross-origin-opener-policy']
        delete headers['cross-origin-embedder-policy']

        const proxyOrigin = `http://${req.headers.host || `${proxyHost}:${proxyPort}`}`
        if (headers.location) {
          headers.location = rewriteLocation(headers.location, upstream, proxyOrigin)
        }
        if (headers['set-cookie']) {
          const cookies = Array.isArray(headers['set-cookie']) ? headers['set-cookie'] : [headers['set-cookie']]
          headers['set-cookie'] = cookies.map(stripCookieDomain)
        }

        res.writeHead(proxyRes.statusCode || 502, proxyRes.statusMessage, headers)
        proxyRes.pipe(res)
      })
    } catch (error) {
      sendProxyError(res, error)
      return
    }

    req.on('aborted', () => proxyReq.destroy())
    res.on('close', () => {
      if (!res.writableEnded) proxyReq.destroy()
    })
    proxyReq.on('error', (error) => sendProxyError(res, error))
    req.pipe(proxyReq)
  })

  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })

  // Keep WebSocket/engine.io-like upgrades working even though the current
  // WeKnora UI mostly uses fetch + SSE. Both HTTP variants are supported.
  server.on('upgrade', (req, socket, head) => {
    const proxyReq = client.request({
      protocol: upstream.protocol,
      hostname: upstream.hostname,
      port: upstream.port || undefined,
      method: req.method,
      path: upstreamPath(upstream, req.url || '/'),
      headers: { ...req.headers, host: upstream.host },
    })
    proxyReq.on('upgrade', (proxyRes, proxySocket, proxyHead) => {
      sockets.add(proxySocket)
      proxySocket.on('close', () => sockets.delete(proxySocket))
      let headResponse = `HTTP/1.1 ${proxyRes.statusCode} ${proxyRes.statusMessage}\r\n`
      for (let i = 0; i < proxyRes.rawHeaders.length; i += 2) {
        headResponse += `${proxyRes.rawHeaders[i]}: ${proxyRes.rawHeaders[i + 1]}\r\n`
      }
      socket.write(`${headResponse}\r\n`)
      if (proxyHead?.length) socket.write(proxyHead)
      if (head?.length) proxySocket.write(head)
      proxySocket.pipe(socket)
      socket.pipe(proxySocket)
    })
    proxyReq.on('response', (response) => {
      // Upstream refused the upgrade. Pass its status back and close cleanly.
      response.resume()
      socket.end(`HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\nConnection: close\r\n\r\n`)
    })
    proxyReq.on('error', () => socket.destroy())
    socket.on('error', () => proxyReq.destroy())
    proxyReq.end()
  })

  let listening = null
  const listen = () => {
    if (!listening) {
      listening = new Promise((resolve, reject) => {
        const onError = (error) => {
          server.off('listening', onListening)
          reject(error)
        }
        const onListening = () => {
          server.off('error', onError)
          const address = server.address()
          resolve({ host: proxyHost, port: typeof address === 'object' && address ? address.port : proxyPort })
        }
        server.once('error', onError)
        server.once('listening', onListening)
        server.listen(proxyPort, proxyHost)
      })
    }
    return listening
  }

  const close = () => {
    for (const socket of sockets) socket.destroy()
    sockets.clear()
    try {
      if (server.listening) server.close()
      else server.close()
    } catch {
      // Already closed or never started.
    }
  }

  return { server, listen, close }
}

/**
 * @param {import('cordis').Context} ctx
 * @param {unknown} config
 */
export function apply(ctx, config) {
  const resolved = resolveConfig(config)
  const configEditor = ctx.configEditor ?? ctx.get?.('configEditor')
  const retrievalRuntime = createRetrievalRuntime(config?.retrieval, resolved)
  retrievalRuntime.sessionLookup = typeof ctx.get === 'function'
    ? (sessionId) => ctx.get('sessions')?.get?.(sessionId)
    : undefined
  if (retrievalRuntime.configured) {
    if (typeof ctx.on === 'function') retrievalRuntime.turns = createTurnController(ctx, retrievalRuntime)
    retrievalRuntime.tools = applyUnifiedTools(ctx, retrievalRuntime)
    retrievalRuntime.requestApproval = (request) => ctx.get?.('approval')?.request?.(request)
    retrievalRuntime.tools.push(...applyManagementTools(ctx, retrievalRuntime))
    if (retrievalRuntime.control?.enabled) {
      retrievalRuntime.tools.push(...applyWorkspaceControlTools(ctx, retrievalRuntime))
    }
    ctx.logger?.info?.(`dsh-weknora-ui: unified on-demand knowledge enabled (${retrievalRuntime.tools.join(', ')})`)
    if (retrievalRuntime.management?.requested && !retrievalRuntime.management.enabled) {
      ctx.logger?.warn?.('dsh-weknora-ui: knowledge-base management requested but the managed key lacks permission; re-authorize to synchronize it')
    }
    if (retrievalRuntime.control?.requested && !retrievalRuntime.control.enabled) {
      ctx.logger?.warn?.('dsh-weknora-ui: full workspace control requested but the managed key is not full_access; re-authorize to synchronize it')
    }
    if (registerResearchSkill(ctx, retrievalRuntime)) {
      ctx.logger?.info?.(`dsh-weknora-ui: on-demand research guidance registered (${RESEARCH_SKILL_NAME})`)
    }
  } else if (retrievalRuntime.enabled) {
    ctx.logger?.warn?.(`dsh-weknora-ui: knowledge retrieval is enabled but unusable (${retrievalRuntime.reason}); no tools registered`)
  }
  // The embedded SPA's login is observed only in this closure. It is never
  // written to the profile, returned by an endpoint, or echoed in a log line.
  const authSession = createAuthSession({ upstream: resolved.upstream })
  const sourceReader = createSourceReader(retrievalRuntime)
  const gateway = createGateway({
    ...resolved,
    onAuthorization: authSession.observeRequest,
    handleLocalRequest: sourceReader,
  })
  let address = null
  let listenError = null
  let provisionBusy = false

  const sendJson = (res, status, body) => {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    })
    res.end(JSON.stringify(body))
  }

  const ready = gateway.listen().then(
    (value) => {
      address = value
      // Tools may run only after the gateway is ready to serve the embedded
      // workspace. Expose its browser-usable loopback origin as the default
      // citation target; an explicit retrieval.linkBaseUrl takes precedence.
      retrievalRuntime.openBaseUrl = gatewayLinkBaseUrl(value.host, value.port)
      retrievalRuntime.readerBaseUrl = retrievalRuntime.openBaseUrl
      ctx.logger?.info?.(`dsh-weknora-ui: ${resolved.upstream.origin} is available at http://${value.host}:${value.port}`)
      return value
    },
    (error) => {
      listenError = error
      ctx.logger?.error?.('dsh-weknora-ui: gateway could not listen', error)
      throw error
    },
  )
  // The rejection is observed by the config handler; prevent an unhandled
  // rejection event while the client has not asked for its config yet.
  ready.catch(() => {})

  ctx.effect(() => {
    const disposeRoute = ctx.webServer.register({
      kind: 'exact',
      path: CONFIG_PATH,
      handler: async (req, res) => {
        if (req.method === 'PUT' || req.method === 'POST') {
          // Same-origin JSON only. The extra header makes a cross-site
          // simple form unable to change the persisted front-end address.
          const contentType = String(req.headers?.['content-type'] || '').toLowerCase()
          if (!contentType.startsWith('application/json')
            || req.headers?.['x-dsh-weknora-ui-config'] !== 'set') {
            sendJson(res, 403, { ok: false, error: 'forbidden' })
            return
          }
          let payload
          try {
            payload = await readJsonBody(req)
          } catch {
            sendJson(res, 400, { ok: false, error: 'invalid_request' })
            return
          }
          if (!isRecord(payload)) {
            sendJson(res, 400, { ok: false, error: 'invalid_request' })
            return
          }
          if (req.method === 'POST' && payload.action === 'turn') {
            if (!retrievalRuntime.turns) return sendJson(res, 503, { ok: false, error: 'turn_unavailable' })
            try {
              return sendJson(res, 200, await retrievalRuntime.turns.handle(payload))
            } catch {
              return sendJson(res, 409, { ok: false, error: 'turn_request_failed' })
            }
          }
          const entry = configEditor?.entries?.().find((candidate) => candidate?.options?.id === PROFILE_ENTRY_ID)
          if (!configEditor || !entry) {
            sendJson(res, 503, { ok: false, error: 'config_unavailable' })
            return
          }
          const raw = isRecord(config?.retrieval) ? config.retrieval : {}
          const edit = async (next) => configEditor.edit(entry, (current) => ({ ...current, ...next }))

          if (req.method === 'POST') {
            const action = payload.action
            if (action !== 'authorize' && action !== 'revoke') {
              sendJson(res, 400, { ok: false, error: 'invalid_action' })
              return
            }
            if (provisionBusy) {
              sendJson(res, 409, { ok: false, error: 'provision_busy' })
              return
            }
            provisionBusy = true
            try {
              let verified
              try {
                verified = await authSession.verified({ force: true })
                if (!verified.identity.authenticated || verified.identity.workspaceRequired) {
                  sendJson(res, 409, { ok: false, error: 'no_workspace' })
                  return
                }
                if (!verified.identity.workspace.canProvision) {
                  sendJson(res, 403, { ok: false, error: 'not_owner' })
                  return
                }
              } catch (error) {
                const code = provisioningErrorCode(error)
                sendJson(res, code === 'not_authenticated' ? 409 : 502, { ok: false, error: code === 'unexpected' ? 'provision_failed' : code })
                return
              }
              if (action === 'authorize') {
                // A manual credential is only replaced after the owner
                // explicitly confirms the switch in the settings UI. It is
                // never implicitly overwritten, orphaned, or enumerated.
                if (!canReplaceManualCredential(raw, payload)) {
                  sendJson(res, 409, { ok: false, error: 'manual_credential_present' })
                  return
                }
                let settings
                try {
                  settings = normalizeRetrievalSettings(payload.retrieval, raw)
                } catch (error) {
                  sendJson(res, 400, { ok: false, error: error instanceof SettingsError ? error.code : 'invalid_settings' })
                  return
                }
                if (!settings.enabled) {
                  sendJson(res, 400, { ok: false, error: 'enable_required' })
                  return
                }
                if (settings.baseUrl) {
                  sendJson(res, 409, { ok: false, error: 'managed_requires_default_endpoint' })
                  return
                }
                let result
                try {
                  // A confirmed bad/missing key is replaced; a valid key only
                  // has its name/scope reconciled in place (same secret).
                  const before = await probeRetrieval(retrievalRuntime)
                  const rotate = Boolean(isRecord(raw.managed))
                    && ((typeof raw.apiKey === 'string' && raw.apiKey && before.status === 'unauthorized')
                      || before.reason === 'missing_api_key')
                  result = await ensureManagedRetrievalKey({
                    upstream: resolved.upstream,
                    token: verified.token,
                    tenantId: verified.identity.workspace.id,
                    workspaceName: verified.identity.workspace.name,
                    managed: raw.managed,
                    knowledgeBaseIds: settings.allowedKnowledgeBaseIds?.length ? settings.allowedKnowledgeBaseIds : settings.knowledgeBaseIds,
                    rotate,
                    management: settings.management.enabled === true,
                    control: settings.control.enabled === true,
                  })
                } catch (error) {
                  const code = provisioningErrorCode(error)
                  sendJson(res, ['unreachable', 'unreachable_timeout', 'invalid_response', 'api_error'].includes(code) ? 502 : 409,
                    { ok: false, error: code === 'unexpected' ? 'provision_failed' : code })
                  return
                }
                const next = {
                  ...settings,
                  ...(result.action === 'created' ? { apiKey: result.secret } : {}),
                  managed: result.managed,
                }
                try {
                  await edit({ retrieval: next })
                } catch {
                  // Do not leave a brand-new live credential orphaned when the
                  // profile write/reload fails. Best-effort revoke our own key.
                  if (result.action === 'created') {
                    try {
                      await revokeManagedRetrievalKey({ upstream: resolved.upstream, token: verified.token, managed: result.managed })
                    } catch {
                      // Never log response details; the UI still reports failure.
                    }
                  }
                  sendJson(res, 409, { ok: false, error: 'save_failed' })
                  return
                }
                ctx.logger?.info?.(`dsh-weknora-ui: managed retrieval credential ${result.action}`)
                sendJson(res, 200, { ok: true, action: result.action })
                return
              }
              if (action === 'revoke') {
                if (!isRecord(raw.managed) || typeof raw.managed.keyId !== 'string') {
                  sendJson(res, 409, { ok: false, error: 'not_managed' })
                  return
                }
                let removed
                try {
                  removed = (await revokeManagedRetrievalKey({
                    upstream: resolved.upstream, token: verified.token, managed: raw.managed,
                  })).removed
                } catch (error) {
                  const code = provisioningErrorCode(error)
                  sendJson(res, ['session_expired', 'not_found', 'key_mismatch'].includes(code) ? 409 : 502,
                    { ok: false, error: code === 'unexpected' ? 'revoke_failed' : code })
                  return
                }
                const next = { ...raw, enabled: false }
                delete next.apiKey
                delete next.managed
                try {
                  await edit({ retrieval: next })
                } catch {
                  sendJson(res, 409, { ok: false, error: 'save_failed' })
                  return
                }
                ctx.logger?.info?.('dsh-weknora-ui: managed retrieval credential revoked')
                sendJson(res, 200, { ok: true, removed })
                return
              }
            } finally {
              provisionBusy = false
            }
          }

          if (payload.upstream === undefined && payload.retrieval === undefined) {
            sendJson(res, 400, { ok: false, error: 'invalid_request' })
            return
          }
          let normalized
          let normalizedRetrieval
          if (payload.upstream !== undefined) {
            if (typeof payload.upstream !== 'string' || payload.upstream.trim() === '') {
              sendJson(res, 400, { ok: false, error: 'invalid_upstream' })
              return
            }
            try {
              normalized = normalizeUpstream(payload.upstream)
            } catch (error) {
              const message = String(error?.message || '')
              const code = message.includes('credentials')
                ? 'credentials_forbidden'
                : message.includes('query string')
                  ? 'query_forbidden'
                  : 'invalid_upstream'
              sendJson(res, 400, { ok: false, error: code })
              return
            }
            // A managed key belongs to the embedded service that issued it.
            // Changing that upstream requires revoking it from the original
            // workspace first; merely rewriting local metadata would orphan it.
            if (normalized.href !== resolved.upstream.href && isRecord(raw.managed) && typeof raw.managed.keyId === 'string') {
              sendJson(res, 409, { ok: false, error: 'managed_upstream_locked' })
              return
            }
          }
          if (payload.retrieval !== undefined && payload.retrieval !== null) {
            try {
              normalizedRetrieval = normalizeRetrievalSettings(payload.retrieval, raw)
            } catch (error) {
              sendJson(res, 400, { ok: false, error: error instanceof SettingsError ? error.code : 'invalid_settings' })
              return
            }
          }
          if (payload.retrieval === null) {
            if (isRecord(raw.managed) && typeof raw.managed.keyId === 'string') {
              sendJson(res, 409, { ok: false, error: 'managed_revoke_required' })
              return
            }
          }
          // The embedded front-end address is the single source of truth for
          // both derived endpoints. Changing it must not leave a legacy
          // standalone API or citation override pointing at the old service.
          if (normalized && normalized.href !== resolved.upstream.href) {
            if (normalizedRetrieval) {
              delete normalizedRetrieval.baseUrl
              delete normalizedRetrieval.linkBaseUrl
            } else {
              const currentRetrieval = isRecord(raw) ? raw : {}
              if (String(currentRetrieval.baseUrl || '').trim() !== ''
                || String(currentRetrieval.linkBaseUrl || '').trim() !== '') {
                normalizedRetrieval = normalizeRetrievalSettings({ baseUrl: '', linkBaseUrl: '' }, raw)
              }
            }
          }
          try {
            // Persist through the Host's config editor so Loader reconciliation
            // validates, reloads and (on failure) restores the complete row.
            // Keep every unrelated field and an omitted/blank saved API key.
            const changes = {}
            if (normalized) changes.upstream = normalized.href
            if (normalizedRetrieval) changes.retrieval = normalizedRetrieval
            if (payload.retrieval === null) changes.retrieval = {
              enabled: false, ...(raw.allowedKnowledgeBaseIds ? { allowedKnowledgeBaseIds: raw.allowedKnowledgeBaseIds } : {}),
            }
            await edit(changes)
          } catch {
            // Validation errors may echo raw configuration. Do not forward
            // them (or log them): a failed save must never expose the API key.
            sendJson(res, 409, { ok: false, error: 'save_failed' })
            return
          }
          sendJson(res, 200, {
            ok: true,
            ...(normalized ? { upstreamUrl: formatUpstreamAddress(normalized) } : {}),
            ...(normalizedRetrieval ? { settingsSaved: true } : {}),
          })
          return
        }
        if (req.method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' })
          return
        }
        try {
          await ready
        } catch (error) {
          sendJson(res, 503, {
            ok: false,
            code: error?.code || 'GATEWAY_UNAVAILABLE',
            error: `无法启动 WeKnora 嵌入网关：${error?.message || String(error)}`,
          })
          return
        }
        const reachable = await probeUpstream(resolved.upstream)
        const retrieval = await probeRetrieval(retrievalRuntime, reachable, resolved.upstream.origin)
        const rawRetrieval = isRecord(config?.retrieval) ? config.retrieval : {}
        const session = await authSession.snapshot()
        let knowledgeBases = []
        if (session.authenticated && !session.workspaceRequired) {
          try {
            knowledgeBases = [...await authSession.listKnowledgeBases()]
          } catch {
            // The header may have expired between /auth/me and this list.
          }
        } else if (retrievalRuntime.configured) {
          try {
            const visible = await retrievalRuntime.client.listKnowledgeBases(AbortSignal.timeout(retrievalRuntime.timeoutMs))
            knowledgeBases = visible.slice(0, 500).map((base) => ({
              id: typeof base?.id === 'string' ? base.id.slice(0, 64) : '',
              name: typeof base?.name === 'string' ? base.name.slice(0, 100) : '',
              description: typeof base?.description === 'string' ? base.description.slice(0, 320) : '',
              type: typeof base?.type === 'string' ? base.type.slice(0, 32) : '',
            })).filter((base) => base.id)
          } catch {
            // A configured key can be invalid; that is reported by retrieval.
          }
        }
        sendJson(res, 200, {
          ok: true,
          version: 1,
          upstream: resolved.upstream.origin,
          upstreamUrl: formatUpstreamAddress(resolved.upstream),
          editable: Boolean(configEditor),
          reachable,
          retrieval,
          settings: retrievalSettingsView(config?.retrieval, retrievalRuntime, resolved.upstream.origin),
          provision: {
            session,
            knowledgeBases,
            busy: provisionBusy,
          },
          proxyHost: address.host,
          proxyPort: address.port,
          gatewayPath: CONFIG_PATH,
        })
      },
    })
    return () => {
      try {
        disposeRoute?.()
      } catch {
        // The route can already be disposed with the fiber.
      }
      gateway.close()
    }
  }, 'dsh-weknora-ui: gateway and config route')
}
