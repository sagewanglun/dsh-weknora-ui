/**
 * Authenticated, owner-confirmed provisioning of a least-privilege WeKnora key.
 *
 * The embedded WeKnora web application already authenticates with the user's
 * own login. The transparent gateway observes that Authorization header in
 * memory so this module can ask WeKnora who is signed in and, only after an
 * explicit action by that owner, mint a scoped API key for DSH. Knowledge
 * management is requested by default and can be turned off; its grant adds
 * ingest/manage_kbs and cannot carry a knowledge-base allowlist. A still higher, explicit full-control
 * grant can mint a full_access workspace key. Neither the login token nor the
 * minted key is returned to the browser settings UI.
 */
import { randomUUID } from 'node:crypto'

const TOKEN_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const RETRIEVE = Object.freeze(['retrieve'])
const MANAGEMENT = Object.freeze(['retrieve', 'ingest', 'manage_kbs'])
const MAX_RESPONSE_CHARS = 2_000_000
const KEY_NAME_PREFIX = 'DeepSeek Harness 只读检索'
const MANAGEMENT_KEY_NAME_PREFIX = 'DeepSeek Harness 知识管理'
const CONTROL_KEY_NAME_PREFIX = 'DeepSeek Harness 完全控制'

export class ProvisionError extends Error {
  constructor(code, status = 0) {
    super(code)
    this.name = 'ProvisionError'
    this.code = code
    this.status = status
  }
}

const errorCode = (error) => error instanceof ProvisionError ? error.code : 'unexpected'
export { errorCode as provisioningErrorCode }

function apiRoot(upstream) {
  const root = new URL(upstream.href)
  root.hash = ''
  root.search = ''
  const base = root.pathname.replace(/\/+$/, '')
  root.pathname = /\/api\/v\d+$/.test(base) ? base : `${base}/api/v1`
  return root
}

function endpoint(root, path) {
  const url = new URL(root.href)
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
  return url
}

async function request(upstream, path, { method = 'GET', token, body, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const url = endpoint(apiRoot(upstream), path)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetchImpl(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: controller.signal,
    })
  } catch (error) {
    throw new ProvisionError(controller.signal.aborted || error?.name === 'AbortError' || error?.name === 'TimeoutError'
      ? 'unreachable_timeout' : 'unreachable')
  } finally {
    clearTimeout(timeout)
  }
  if (!(response.status >= 200 && response.status < 300)) {
    // Do not propagate an upstream body: it may contain diagnostics or echoes.
    if (response.status === 401 || response.status === 403) throw new ProvisionError('session_expired', response.status)
    if (response.status === 404) throw new ProvisionError('not_found', response.status)
    throw new ProvisionError('api_error', response.status)
  }
  if (response.status === 204) return { data: null }
  let text
  try {
    text = await response.text()
  } catch {
    throw new ProvisionError('invalid_response')
  }
  if (typeof text !== 'string' || text.length > MAX_RESPONSE_CHARS) throw new ProvisionError('invalid_response')
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new ProvisionError('invalid_response')
  }
  if (parsed === null || typeof parsed !== 'object' || parsed.success === false) throw new ProvisionError('invalid_response')
  return parsed
}

const text = (value, max = 160) => {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  return String(value).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}
const numericId = (value) => /^\d{1,20}$/.test(String(value ?? '')) ? String(value) : ''

function readAccessJwt(token, nowMs) {
  if (typeof token !== 'string' || token.length > 8192 || !TOKEN_SHAPE.test(token)) return undefined
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    // Prefilter only. /auth/me remains the authority for identity, role and tenant.
    if (claims?.type !== 'access' || typeof claims.exp !== 'number' || claims.exp * 1000 <= nowMs + 5000) return undefined
    if (!numericId(claims.tenant_id)) return undefined
    return Object.freeze({ expiresAt: claims.exp * 1000 })
  } catch {
    return undefined
  }
}

function sanitizeIdentity(data) {
  if (!data || typeof data !== 'object') throw new ProvisionError('invalid_response')
  if (data.tenant_required === true || !data.tenant) return Object.freeze({ authenticated: true, workspaceRequired: true })
  const workspaceId = numericId(data.tenant.id)
  if (!workspaceId) throw new ProvisionError('invalid_response')
  const memberships = Array.isArray(data.memberships) ? data.memberships : []
  const member = memberships.find((entry) => numericId(entry?.tenant_id) === workspaceId)
  const role = ['owner', 'admin', 'member', 'viewer'].includes(member?.role) ? member.role : 'unknown'
  const user = data.user && typeof data.user === 'object' ? data.user : {}
  return Object.freeze({
    authenticated: true,
    workspaceRequired: false,
    user: Object.freeze({
      username: text(user.username, 80),
      email: text(user.email, 160),
    }),
    workspace: Object.freeze({
      id: workspaceId,
      name: text(data.tenant.name || member?.tenant_name, 100),
      role,
      canProvision: role === 'owner',
    }),
  })
}

/** Per-plugin, in-memory view of the embedded WeKnora login. Nothing is written to disk. */
export function createAuthSession({ upstream, fetchImpl = fetch, now = Date.now, cacheMs = 3000, timeoutMs = 4000 } = {}) {
  let selected
  let cached

  function validSelection() {
    if (!selected) return undefined
    if (selected.expiresAt <= now() + 1000) {
      selected = undefined
      cached = undefined
      return undefined
    }
    return selected
  }

  function observeRequest(request = {}) {
    const authorization = typeof request.authorization === 'string' ? request.authorization : ''
    if (request.method === 'POST' && /^\/api\/v\d+\/auth\/logout(?:\/|\?|$)/.test(request.path || '')) {
      selected = undefined
      cached = undefined
      return
    }
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim())
    if (!match) return
    const token = match[1].trim()
    const checked = readAccessJwt(token, now())
    if (!checked) return
    if (selected?.token === token) return
    selected = { token, expiresAt: checked.expiresAt }
    cached = undefined
  }

  async function verified({ force = false } = {}) {
    const current = validSelection()
    if (!current) throw new ProvisionError('not_authenticated')
    if (!force && cached?.token === current.token && cached.expiresAt > now()) return cached.value
    let parsed
    try {
      parsed = await request(upstream, 'auth/me', { token: current.token, fetchImpl, timeoutMs })
    } catch (error) {
      if (error?.code === 'session_expired') {
        selected = undefined
        cached = undefined
      }
      throw error
    }
    const identity = sanitizeIdentity(parsed.data)
    if (!identity.authenticated) return Object.freeze({ token: current.token, identity })
    cached = { token: current.token, expiresAt: now() + cacheMs, value: Object.freeze({ token: current.token, identity }) }
    return cached.value
  }

  async function snapshot() {
    try {
      const value = await verified()
      return value.identity
    } catch (error) {
      const present = Boolean(validSelection())
      return Object.freeze({
        authenticated: false,
        tokenObserved: present,
        ...(present ? { error: errorCode(error) } : {}),
      })
    }
  }

  async function listKnowledgeBases({ fetchImpl: listFetch = fetch, timeoutMs: listTimeout = 5000 } = {}) {
    const { token, identity } = await verified()
    if (!identity.authenticated || identity.workspaceRequired) throw new ProvisionError('no_workspace')
    const parsed = await request(upstream, 'knowledge-bases', { token, fetchImpl: listFetch, timeoutMs: listTimeout })
    return sanitizeBases(parsed)
  }

  return Object.freeze({
    observeRequest,
    verified,
    snapshot,
    listKnowledgeBases,
    clear() { selected = undefined; cached = undefined },
    hasObservedToken() { return Boolean(validSelection()) },
  })
}

function normalizeBaseIds(values) {
  if (values === undefined) return []
  if (!Array.isArray(values) || values.some((entry) => typeof entry !== 'string')) throw new ProvisionError('invalid_argument')
  return [...new Set(values.map((entry) => entry.trim()).filter(Boolean))]
}

export function managedKeyName(installationId, management = false, control = false) {
  if (typeof installationId !== 'string' || !/^[a-f0-9-]{36}$/i.test(installationId)) throw new ProvisionError('invalid_argument')
  if (typeof management !== 'boolean' || typeof control !== 'boolean') throw new ProvisionError('invalid_argument')
  return `${control ? CONTROL_KEY_NAME_PREFIX : management ? MANAGEMENT_KEY_NAME_PREFIX : KEY_NAME_PREFIX} · ${installationId.slice(0, 8)}`
}

function ownedKeyNames(installationId) {
  return [managedKeyName(installationId), managedKeyName(installationId, true), managedKeyName(installationId, false, true)]
}

function keyRows(payload) {
  return Array.isArray(payload?.data) ? payload.data.filter((row) => row && typeof row === 'object' && numericId(row.id)) : []
}

/**
 * Idempotently create or update THIS installation's managed key. A rotating
 * call is used only after an authenticated status check rejected the old key.
 * Existing manual keys are never listed or touched by this operation.
 */
export async function ensureManagedRetrievalKey({
  upstream, token, tenantId, workspaceName = '', managed: previous, knowledgeBaseIds,
  rotate = false, management = false, control = false, fetchImpl = fetch, timeoutMs = 8000, now = Date.now,
} = {}) {
  const workspaceId = numericId(tenantId)
  if (!workspaceId || typeof token !== 'string' || !token
    || typeof management !== 'boolean' || typeof control !== 'boolean') {
    throw new ProvisionError('invalid_argument')
  }
  // WeKnora only lets a key create knowledge bases when its allowlist is empty
  // (all knowledge bases in this workspace). Read-only keys keep the narrower
  // configured allowlist.
  const fullAccess = control
  const wantedBases = fullAccess || management ? [] : normalizeBaseIds(knowledgeBaseIds)
  const capabilities = fullAccess ? [] : management ? MANAGEMENT : RETRIEVE
  const prior = previous && typeof previous === 'object' && previous.version === 1
    && numericId(previous.workspaceId) === workspaceId && typeof previous.installationId === 'string'
    && /^[a-f0-9-]{36}$/i.test(previous.installationId) ? previous : undefined
  const installationId = prior?.installationId ?? randomUUID()
  const name = managedKeyName(installationId, management, control)
  const ownedNames = ownedKeyNames(installationId)
  const collection = `tenants/${workspaceId}/api-keys`
  const rows = keyRows(await request(upstream, collection, { token, fetchImpl, timeoutMs }))
  const oldId = prior ? numericId(prior.keyId) : ''
  const old = oldId ? rows.find((row) => numericId(row.id) === oldId) : undefined
  if (old && !ownedNames.includes(old.name)) {
    // Never take over a key that was renamed outside this installation. The
    // user can resolve it in WeKnora and then retry provisioning explicitly.
    throw new ProvisionError('key_mismatch')
  }
  const stamp = new Date(now()).toISOString()
  const metadata = (keyId, createdAt) => Object.freeze({
    version: 1,
    installationId,
    workspaceId,
    workspaceName: text(workspaceName, 100),
    keyId,
    name,
    fullAccess,
    capabilities,
    knowledgeBaseIds: Object.freeze(wantedBases),
    createdAt: typeof createdAt === 'string' && createdAt ? createdAt : stamp,
    updatedAt: stamp,
  })

  if (old && !rotate) {
    await request(upstream, `${collection}/${encodeURIComponent(oldId)}`, {
      method: 'PUT', token, fetchImpl, timeoutMs,
      body: { name, full_access: fullAccess, knowledge_base_ids: wantedBases, capabilities: [...capabilities] },
    })
    return Object.freeze({ action: 'updated', managed: metadata(oldId, prior.createdAt) })
  }

  // A confirmed bad key is revoked before replacement. Unexpected-but-same-name
  // leftovers can only come from an interrupted provision of this installation.
  // Both names are owned here so a rotating upgrade/downgrade also removes the
  // previous mode's key before replacing it with the new mode.
  for (const row of rows) {
    if (!ownedNames.includes(row.name)) continue
    const id = numericId(row.id)
    if (old && id === oldId && !rotate) continue
    try {
      await request(upstream, `${collection}/${encodeURIComponent(id)}`, { method: 'DELETE', token, fetchImpl, timeoutMs })
    } catch (error) {
      if (error?.code !== 'not_found') throw error
    }
  }
  const created = await request(upstream, collection, {
    method: 'POST', token, fetchImpl, timeoutMs,
    body: { name, full_access: fullAccess, knowledge_base_ids: wantedBases, capabilities: [...capabilities] },
  })
  const data = created?.data
  const keyId = numericId(data?.id)
  const secret = typeof data?.token === 'string' ? data.token.trim() : ''
  if (!keyId || !secret || secret.length > 4096) throw new ProvisionError('invalid_response')
  return Object.freeze({ action: 'created', secret, managed: metadata(keyId) })
}

/** Revoke only the key recorded in this installation's own managed metadata. */
export async function revokeManagedRetrievalKey({ upstream, token, managed, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const workspaceId = numericId(managed?.workspaceId)
  const keyId = numericId(managed?.keyId)
  if (workspaceId && keyId && typeof managed.installationId === 'string'
    && /^[a-f0-9-]{36}$/i.test(managed.installationId)) {
    const ownedNames = ownedKeyNames(managed.installationId)
    const collection = `tenants/${workspaceId}/api-keys`
    const rows = keyRows(await request(upstream, collection, { token, fetchImpl, timeoutMs }))
    const row = rows.find((entry) => numericId(entry.id) === keyId)
    if (!row) return Object.freeze({ removed: false })
    if (!ownedNames.includes(row.name)) throw new ProvisionError('key_mismatch')
    try {
      await request(upstream, `${collection}/${encodeURIComponent(keyId)}`, { method: 'DELETE', token, fetchImpl, timeoutMs })
    } catch (error) {
      if (error?.code === 'not_found') return Object.freeze({ removed: false })
      throw error
    }
    return Object.freeze({ removed: true })
  }
  // Legacy or incomplete metadata: never delete anything without proof of ownership.
  if (keyId) throw new ProvisionError('key_mismatch')
  return Object.freeze({ removed: false })
}

function sanitizeBases(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : []
  const seen = new Set()
  const bases = []
  for (const row of rows) {
    const id = text(row?.id, 64)
    if (!id || seen.has(id)) continue
    seen.add(id)
    bases.push(Object.freeze({
      id,
      name: text(row.name, 100) || id,
      description: text(row.description, 320),
      type: text(row.type, 32),
    }))
    if (bases.length >= 500) break
  }
  return Object.freeze(bases)
}
