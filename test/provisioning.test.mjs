import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ProvisionError,
  createAuthSession,
  ensureManagedRetrievalKey,
  managedKeyName,
  provisioningErrorCode,
  revokeManagedRetrievalKey,
} from '../provisioning.js'

const upstream = new URL('http://127.0.0.1:80')
const response = (status, payload) => new Response(status === 204 ? null : JSON.stringify(payload), {
  status,
  headers: { 'content-type': 'application/json' },
})

function fakeKeyCollection() {
  const calls = []
  const rows = [{ id: '99', name: 'My manually created integration key' }]
  let nextId = 100
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input))
    const method = init.method || 'GET'
    const body = init.body === undefined ? undefined : JSON.parse(init.body)
    calls.push({ method, path: url.pathname, body, headers: init.headers })
    const collection = '/api/v1/tenants/7/api-keys'
    if (url.pathname === collection && method === 'GET') return response(200, { success: true, data: rows.map((row) => ({ ...row })) })
    if (url.pathname === collection && method === 'POST') {
      const id = String(nextId++)
      rows.push({ id, name: body.name })
      return response(200, { success: true, data: { id, token: `managed-secret-${id}` } })
    }
    if (url.pathname.startsWith(`${collection}/`)) {
      const id = url.pathname.slice(collection.length + 1)
      const index = rows.findIndex((row) => row.id === id)
      if (index < 0) return response(404, { success: false })
      if (method === 'PUT') {
        rows[index] = { ...rows[index], name: body.name }
        return response(200, { success: true, data: rows[index] })
      }
      if (method === 'DELETE') {
        rows.splice(index, 1)
        return response(200, { success: true })
      }
    }
    throw new Error(`unexpected fake request: ${method} ${url.pathname}`)
  }
  return { calls, rows, fetchImpl }
}

test('managed retrieval provisioning is least-privilege, idempotent and rotates only its own key', async () => {
  const fake = fakeKeyCollection()
  const now = () => Date.UTC(2026, 11, 26, 12, 0, 0)
  const created = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', knowledgeBaseIds: ['kb-a'],
    fetchImpl: fake.fetchImpl, now,
  })
  assert.equal(created.action, 'created')
  assert.equal(created.secret, 'managed-secret-100')
  assert.equal(created.managed.keyId, '100')
  assert.equal(created.managed.workspaceId, '7')
  assert.equal(created.managed.workspaceName, 'Acme')
  assert.deepEqual(created.managed.capabilities, ['retrieve'])
  assert.deepEqual(created.managed.knowledgeBaseIds, ['kb-a'])
  assert.match(created.managed.installationId, /^[0-9a-f-]{36}$/)
  const name = managedKeyName(created.managed.installationId)
  assert.match(name, /^DeepSeek Harness 只读检索 · [0-9a-f]{8}$/)
  const post = fake.calls.find((call) => call.method === 'POST')
  assert.deepEqual(post.body, { name, full_access: false, knowledge_base_ids: ['kb-a'], capabilities: ['retrieve'] })
  assert.equal(post.headers.Authorization, 'Bearer owner-token')
  assert.equal(fake.calls.some((call) => call.method === 'DELETE'), false, 'existing manual keys are never touched')

  const before = fake.calls.length
  const updated = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', managed: created.managed,
    knowledgeBaseIds: ['kb-b', 'kb-b'], fetchImpl: fake.fetchImpl, now,
  })
  assert.equal(updated.action, 'updated')
  assert.equal('secret' in updated, false, 'sync does not replace the stored secret')
  assert.equal(updated.managed.keyId, '100')
  assert.equal(updated.managed.installationId, created.managed.installationId)
  assert.equal(updated.managed.createdAt, created.managed.createdAt)
  assert.deepEqual(updated.managed.knowledgeBaseIds, ['kb-b'])
  const syncCalls = fake.calls.slice(before)
  assert.equal(syncCalls.filter((call) => call.method === 'PUT').length, 1)
  assert.equal(syncCalls.some((call) => call.method === 'POST' || call.method === 'DELETE'), false)

  const rotated = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', managed: updated.managed,
    knowledgeBaseIds: ['kb-b'], rotate: true, fetchImpl: fake.fetchImpl, now,
  })
  assert.equal(rotated.action, 'created')
  assert.equal(rotated.secret, 'managed-secret-101')
  assert.equal(rotated.managed.keyId, '101')
  assert.equal(rotated.managed.installationId, updated.managed.installationId)
  assert.deepEqual(fake.rows, [
    { id: '99', name: 'My manually created integration key' },
    { id: '101', name },
  ])
})

test('managed provisioning never takes over or overwrites a key renamed outside the plugin', async () => {
  const fake = fakeKeyCollection()
  const created = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', knowledgeBaseIds: ['kb-a'], fetchImpl: fake.fetchImpl,
  })
  const originalName = fake.rows.find((row) => row.id === '100').name
  fake.rows.find((row) => row.id === '100').name = 'Renamed outside this plugin'
  const before = fake.calls.length
  for (const rotate of [false, true]) {
    await assert.rejects(
      ensureManagedRetrievalKey({
        upstream, token: 'owner-token', tenantId: '7', managed: created.managed, rotate,
        knowledgeBaseIds: ['kb-a'], fetchImpl: fake.fetchImpl,
      }),
      { name: 'ProvisionError', code: 'key_mismatch' },
    )
  }
  assert.equal(fake.calls.length, before + 2, 'only the read-only key listing may run before rejecting')
  assert.equal(fake.calls.slice(before).some((call) => call.method !== 'GET'), false)
  assert.equal(fake.rows.find((row) => row.id === '100').name, 'Renamed outside this plugin')
  fake.rows.find((row) => row.id === '100').name = originalName
})

test('managed key revocation checks recorded ownership and never deletes a manual or mismatched key', async () => {
  const fake = fakeKeyCollection()
  const created = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', knowledgeBaseIds: [], fetchImpl: fake.fetchImpl,
  })
  const managed = created.managed
  const manualTarget = { ...managed, keyId: '99' }
  await assert.rejects(
    revokeManagedRetrievalKey({ upstream, token: 'owner-token', managed: manualTarget, fetchImpl: fake.fetchImpl }),
    { name: 'ProvisionError', code: 'key_mismatch' },
  )
  assert.equal(fake.rows.some((row) => row.id === '99'), true, 'a same-owner key with another name is untouched')
  assert.equal(fake.calls.some((call) => call.method === 'DELETE'), false)

  const originalName = fake.rows.find((row) => row.id === '100').name
  fake.rows.find((row) => row.id === '100').name = 'Renamed outside this plugin'
  await assert.rejects(
    revokeManagedRetrievalKey({ upstream, token: 'owner-token', managed, fetchImpl: fake.fetchImpl }),
    { name: 'ProvisionError', code: 'key_mismatch' },
  )
  assert.equal(fake.calls.some((call) => call.method === 'DELETE'), false)
  fake.rows.find((row) => row.id === '100').name = originalName

  const revoked = await revokeManagedRetrievalKey({ upstream, token: 'owner-token', managed, fetchImpl: fake.fetchImpl })
  assert.deepEqual(revoked, { removed: true })
  assert.deepEqual(fake.rows.map((row) => row.id), ['99'])
  const deleteCall = fake.calls.find((call) => call.method === 'DELETE')
  assert.equal(deleteCall.path, '/api/v1/tenants/7/api-keys/100')
  assert.deepEqual(await revokeManagedRetrievalKey({ upstream, token: 'owner-token', managed, fetchImpl: fake.fetchImpl }), { removed: false })
  assert.deepEqual(await revokeManagedRetrievalKey({ upstream, token: 'owner-token', managed: {}, fetchImpl: fake.fetchImpl }), { removed: false })
  await assert.rejects(revokeManagedRetrievalKey({ upstream, token: 'owner-token', managed: { keyId: '100' } }), { name: 'ProvisionError', code: 'key_mismatch' })
})

test('managed provisioning reports upstream failures as stable codes without reflecting response bodies', async () => {
  const calls = []
  const fetchImpl = async (input, init) => {
    calls.push(new URL(String(input)).pathname)
    if (calls.length === 1) return response(200, { success: true, data: [{ id: '99', name: 'manual' }] })
    return response(500, { success: false, token: 'should-not-echo', error: 'private upstream detail' })
  }
  await assert.rejects(
    ensureManagedRetrievalKey({ upstream, token: 'owner-token', tenantId: '7', knowledgeBaseIds: [], fetchImpl }),
    (error) => error instanceof ProvisionError && error.code === 'api_error' && error.status === 500
      && !JSON.stringify(error).includes('private upstream detail') && !error.message.includes('should-not-echo'),
  )
  assert.equal(calls.length, 2)
  assert.equal(provisioningErrorCode(new Error('random failure')), 'unexpected')
})

test('managed provisioning upgrades, downgrades and rotates the same owned key for opt-in knowledge management', async () => {
  const fake = fakeKeyCollection()
  const created = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', knowledgeBaseIds: ['kb-a'],
    management: true, fetchImpl: fake.fetchImpl,
  })
  assert.equal(created.action, 'created')
  assert.deepEqual(created.managed.capabilities, ['retrieve', 'ingest', 'manage_kbs'])
  assert.deepEqual(created.managed.knowledgeBaseIds, [])
  const managementName = managedKeyName(created.managed.installationId, true)
  assert.match(managementName, /^DeepSeek Harness 知识管理 · [0-9a-f]{8}$/)
  assert.deepEqual(fake.calls.at(-1).body, {
    name: managementName, full_access: false, knowledge_base_ids: [],
    capabilities: ['retrieve', 'ingest', 'manage_kbs'],
  })
  assert.equal(fake.calls.at(-1).headers.Authorization, 'Bearer owner-token')

  const downgraded = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', managed: created.managed,
    knowledgeBaseIds: ['kb-a', 'kb-b'], management: false, fetchImpl: fake.fetchImpl,
  })
  assert.equal(downgraded.action, 'updated')
  assert.equal('secret' in downgraded, false)
  assert.equal(downgraded.managed.keyId, created.managed.keyId)
  assert.equal(downgraded.managed.installationId, created.managed.installationId)
  assert.deepEqual(downgraded.managed.capabilities, ['retrieve'])
  assert.deepEqual(downgraded.managed.knowledgeBaseIds, ['kb-a', 'kb-b'])
  const downgradeCall = fake.calls.at(-1)
  assert.equal(downgradeCall.method, 'PUT')
  assert.deepEqual(downgradeCall.body, {
    name: managedKeyName(created.managed.installationId), full_access: false,
    knowledge_base_ids: ['kb-a', 'kb-b'], capabilities: ['retrieve'],
  })

  const upgraded = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', managed: downgraded.managed,
    knowledgeBaseIds: ['kb-a'], management: true, fetchImpl: fake.fetchImpl,
  })
  assert.equal(upgraded.action, 'updated')
  assert.equal(upgraded.managed.keyId, created.managed.keyId)
  assert.equal(upgraded.managed.createdAt, created.managed.createdAt)
  assert.deepEqual(upgraded.managed.capabilities, ['retrieve', 'ingest', 'manage_kbs'])
  assert.deepEqual(upgraded.managed.knowledgeBaseIds, [])
  assert.equal(fake.calls.at(-1).method, 'PUT')

  const rotated = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', managed: upgraded.managed,
    knowledgeBaseIds: [], management: false, rotate: true, fetchImpl: fake.fetchImpl,
  })
  assert.equal(rotated.action, 'created')
  assert.notEqual(rotated.secret, created.secret)
  assert.deepEqual(fake.rows.map((row) => row.id), ['99', rotated.managed.keyId])
  assert.deepEqual(rotated.managed.capabilities, ['retrieve'])

  assert.deepEqual(await revokeManagedRetrievalKey({
    upstream, token: 'owner-token', managed: rotated.managed, fetchImpl: fake.fetchImpl,
  }), { removed: true })
  assert.deepEqual(fake.rows.map((row) => row.id), ['99'])
})

test('managed provisioning mints a full-access key only for explicit control and preserves ownership across mode changes', async () => {
  const fake = fakeKeyCollection()
  const created = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', knowledgeBaseIds: ['kb-a'],
    management: true, control: true, fetchImpl: fake.fetchImpl,
  })
  assert.equal(created.action, 'created')
  assert.equal(created.managed.fullAccess, true)
  assert.deepEqual(created.managed.capabilities, [])
  assert.deepEqual(created.managed.knowledgeBaseIds, [])
  const controlName = managedKeyName(created.managed.installationId, true, true)
  assert.match(controlName, /^DeepSeek Harness 完全控制 · [0-9a-f]{8}$/)
  assert.deepEqual(fake.calls.at(-1).body, {
    name: controlName, full_access: true, knowledge_base_ids: [], capabilities: [],
  })

  const downgraded = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', managed: created.managed,
    knowledgeBaseIds: ['kb-a'], management: true, control: false, fetchImpl: fake.fetchImpl,
  })
  assert.equal(downgraded.action, 'updated')
  assert.equal(downgraded.managed.keyId, created.managed.keyId)
  assert.equal(downgraded.managed.installationId, created.managed.installationId)
  assert.equal(downgraded.managed.fullAccess, false)
  assert.deepEqual(downgraded.managed.capabilities, ['retrieve', 'ingest', 'manage_kbs'])
  assert.deepEqual(downgraded.managed.knowledgeBaseIds, [])
  assert.equal('secret' in downgraded, false)
  assert.equal(fake.calls.at(-1).method, 'PUT')
  assert.deepEqual(fake.calls.at(-1).body, {
    name: managedKeyName(created.managed.installationId, true), full_access: false,
    knowledge_base_ids: [], capabilities: ['retrieve', 'ingest', 'manage_kbs'],
  })

  const rotated = await ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', workspaceName: 'Acme', managed: downgraded.managed,
    knowledgeBaseIds: [], control: true, rotate: true, fetchImpl: fake.fetchImpl,
  })
  assert.equal(rotated.action, 'created')
  assert.notEqual(rotated.managed.keyId, created.managed.keyId)
  assert.equal(rotated.managed.installationId, created.managed.installationId)
  assert.equal(rotated.managed.fullAccess, true)
  assert.deepEqual(fake.rows.map((row) => row.id), ['99', rotated.managed.keyId])
  assert.deepEqual(fake.calls.at(-1).body, {
    name: controlName, full_access: true, knowledge_base_ids: [], capabilities: [],
  })
  assert.deepEqual(await revokeManagedRetrievalKey({
    upstream, token: 'owner-token', managed: rotated.managed, fetchImpl: fake.fetchImpl,
  }), { removed: true })
  assert.deepEqual(fake.rows.map((row) => row.id), ['99'])

  const before = fake.calls.length
  await assert.rejects(ensureManagedRetrievalKey({
    upstream, token: 'owner-token', tenantId: '7', knowledgeBaseIds: [], control: 'yes', fetchImpl: fake.fetchImpl,
  }), { name: 'ProvisionError', code: 'invalid_argument' })
  assert.equal(fake.calls.length, before)
})

function tokenFor(nowMs, offsetSeconds = 3600, tenantId = '7') {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ type: 'access', exp: Math.floor(nowMs / 1000) + offsetSeconds, tenant_id: Number(tenantId) })).toString('base64url')
  return `${header}.${payload}.test-signature`
}

function identityFetch({ role = 'owner', status = 200, tenantRequired = false } = {}) {
  const calls = []
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input))
    calls.push({ method: init.method || 'GET', path: url.pathname, authorization: init.headers?.Authorization })
    if (url.pathname === '/api/v1/auth/me') {
      if (status !== 200) return response(status, { success: false, error: 'private upstream detail' })
      return response(200, {
        success: true,
        data: {
          tenant_required: tenantRequired,
          tenant: { id: 7, name: 'Acme' },
          memberships: [{ tenant_id: 7, role, tenant_name: 'Acme' }],
          user: { username: 'alice', email: 'alice@example.test' },
        },
      })
    }
    if (url.pathname === '/api/v1/knowledge-bases') {
      return response(200, {
        success: true,
        data: [
          { id: ' kb-1 ', name: 'My \n KB ', description: 'visible description', type: 'document' },
          { id: 'kb-1', name: 'duplicate ignored' },
          { id: 'kb-2', name: '', description: '', type: '' },
          { id: '', name: 'missing id' },
        ],
      })
    }
    throw new Error(`unexpected fake request: ${url.pathname}`)
  }
  return { calls, fetchImpl }
}

test('auth session observes an in-memory access token, verifies the organization owner and lists only sanitized bases', async () => {
  const nowMs = Date.UTC(2026, 11, 26, 12, 0, 0)
  const fake = identityFetch({ role: 'owner' })
  const session = createAuthSession({ upstream, fetchImpl: fake.fetchImpl, now: () => nowMs })
  assert.deepEqual(await session.snapshot(), { authenticated: false, tokenObserved: false })
  const token = tokenFor(nowMs)
  session.observeRequest({ method: 'GET', path: '/api/v1/knowledge-bases', authorization: `Bearer ${token}` })
  const verified = await session.verified()
  assert.equal(verified.token, token)
  assert.deepEqual(verified.identity, {
    authenticated: true,
    workspaceRequired: false,
    user: { username: 'alice', email: 'alice@example.test' },
    workspace: { id: '7', name: 'Acme', role: 'owner', canProvision: true },
  })
  assert.equal(fake.calls.length, 1)
  assert.equal(fake.calls[0].authorization, `Bearer ${token}`)
  await session.verified()
  assert.equal(fake.calls.length, 1, 'recent identity checks are cached')
  await session.verified({ force: true })
  assert.equal(fake.calls.length, 2)
  const bases = await session.listKnowledgeBases({ fetchImpl: fake.fetchImpl })
  assert.deepEqual(bases, [
    { id: 'kb-1', name: 'My KB', description: 'visible description', type: 'document' },
    { id: 'kb-2', name: 'kb-2', description: '', type: '' },
  ])
  assert.equal(fake.calls.at(-1).authorization, `Bearer ${token}`)
})

test('auth session refuses non-owners, ignores expired tokens, clears on logout and confirmed expiry', async () => {
  const nowMs = Date.UTC(2026, 11, 26, 12, 0, 0)
  const token = tokenFor(nowMs)
  const member = identityFetch({ role: 'member' })
  const memberSession = createAuthSession({ upstream, fetchImpl: member.fetchImpl, now: () => nowMs })
  memberSession.observeRequest({ method: 'GET', authorization: `Bearer ${token}` })
  assert.equal((await memberSession.verified()).identity.workspace.canProvision, false)

  const required = identityFetch({ tenantRequired: true })
  const requiredSession = createAuthSession({ upstream, fetchImpl: required.fetchImpl, now: () => nowMs })
  requiredSession.observeRequest({ method: 'GET', authorization: `Bearer ${token}` })
  assert.deepEqual(await requiredSession.verified(), { token: token, identity: { authenticated: true, workspaceRequired: true } })
  await assert.rejects(requiredSession.listKnowledgeBases({ fetchImpl: required.fetchImpl }), { name: 'ProvisionError', code: 'no_workspace' })

  const owner = identityFetch({ role: 'owner' })
  const session = createAuthSession({ upstream, fetchImpl: owner.fetchImpl, now: () => nowMs })
  session.observeRequest({ method: 'GET', authorization: `Bearer ${tokenFor(nowMs, -10)}` })
  assert.equal(session.hasObservedToken(), false, 'an already expired access token is ignored')
  assert.deepEqual(await session.snapshot(), { authenticated: false, tokenObserved: false })
  session.observeRequest({ method: 'GET', authorization: 'Bearer not-a-jwt' })
  assert.equal(session.hasObservedToken(), false)
  session.observeRequest({ method: 'GET', authorization: `Bearer ${token}` })
  assert.equal((await session.verified()).identity.workspace.canProvision, true)
  session.observeRequest({ method: 'POST', path: '/api/v1/auth/logout', authorization: `Bearer ${token}` })
  assert.equal(session.hasObservedToken(), false)
  assert.deepEqual(await session.snapshot(), { authenticated: false, tokenObserved: false })

  const rejected = identityFetch({ status: 401 })
  const expiring = createAuthSession({ upstream, fetchImpl: rejected.fetchImpl, now: () => nowMs })
  expiring.observeRequest({ method: 'GET', authorization: `Bearer ${token}` })
  await assert.rejects(expiring.verified(), (error) => error instanceof ProvisionError && error.code === 'session_expired' && error.status === 401)
  assert.equal(expiring.hasObservedToken(), false)
  assert.deepEqual(await expiring.snapshot(), { authenticated: false, tokenObserved: false })
})
