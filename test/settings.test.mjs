import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeRetrievalSettings,
  retrievalSettingsView,
  withManagedCredential,
  SettingsError,
} from '../retrieval-settings.js'

const tools = Object.freeze({ listKnowledgeBases: true, search: true, readDocument: true, ask: false })
const draft = (overrides = {}) => ({
  enabled: true,
  baseUrl: 'https://kb.example.test/root/',
  tools: { ...tools },
  knowledgeBaseIds: [' kb-a ', 'kb-a', 'kb-b'],
  maxResults: 10,
  maxChunkChars: 2000,
  requestTimeoutMs: 15000,
  chatTimeoutMs: 120000,
  resourceUrls: 'handle',
  toolPrefix: 'weknora',
  agentId: '',
  tenantId: ' tenant-1 ',
  auto: { enabled: true, maxResults: 3, maxChunkChars: 800, timeoutMs: 4000, minQueryChars: 5 },
  ...overrides,
})

test('retrieval settings normalize the editable form, preserve a manual key and default auto budgets', () => {
  const normalized = normalizeRetrievalSettings(draft(), { apiKey: 'existing-secret', unrelated: true })
  assert.equal(normalized.enabled, true)
  assert.equal(normalized.apiKey, 'existing-secret')
  assert.equal('managed' in normalized, false)
  assert.equal(normalized.baseUrl, 'https://kb.example.test/root/api/v1')
  assert.deepEqual(normalized.knowledgeBaseIds, ['kb-a', 'kb-b'])
  assert.deepEqual(normalized.tools, tools)
  assert.equal(normalized.maxResults, 10)
  assert.equal(normalized.tenantId, 'tenant-1')
  assert.equal('agentId' in normalized, false)
  assert.deepEqual(normalized.auto, { enabled: true, maxResults: 3, maxChunkChars: 800, timeoutMs: 4000, minQueryChars: 5 })

  const blank = normalizeRetrievalSettings({ ...draft(), apiKey: '', auto: { enabled: false } }, { apiKey: 'existing-secret' })
  assert.equal(blank.apiKey, 'existing-secret', 'a blank password field keeps the stored key')
  assert.deepEqual(blank.auto, { enabled: false })
  const replacement = normalizeRetrievalSettings({ ...draft(), apiKey: '  replacement-secret  ' }, { apiKey: 'existing-secret' })
  assert.equal(replacement.apiKey, 'replacement-secret')
  assert.equal(JSON.stringify(retrievalSettingsView(replacement)).includes('replacement-secret'), false)
})

test('manual credentials can be cleared, while managed credentials require revocation', () => {
  const cleared = normalizeRetrievalSettings({ ...draft(), clearCredential: true }, { apiKey: 'existing-secret' })
  assert.equal('apiKey' in cleared, false)
  const managed = { keyId: '17', installationId: '00000000-0000-0000-0000-000000000001', workspaceId: '1' }
  const kept = normalizeRetrievalSettings({ ...draft(), apiKey: '' }, { apiKey: 'managed-secret', managed })
  assert.equal(kept.apiKey, 'managed-secret')
  assert.deepEqual(kept.managed, managed)
  for (const [input, code] of [
    [{ ...draft(), clearCredential: true }, 'managed_revoke_required'],
    [{ ...draft(), apiKey: 'new-manual-secret' }, 'managed_credential_locked'],
    [{ ...draft(), tools: { ...tools, ask: true } }, 'managed_readonly_tools'],
  ]) {
    assert.throws(() => normalizeRetrievalSettings(input, { apiKey: 'managed-secret', managed }), { name: 'SettingsError', code })
  }
})

test('retrieval settings reject invalid values with stable codes and never echo a secret', () => {
  const secret = 'do-not-reflect-this-secret'
  const invalid = [
    [{ enabled: 'yes' }, 'invalid_enabled'],
    [{ clearCredential: 'yes' }, 'invalid_settings'],
    [{ baseUrl: 'ftp://kb.example.test' }, 'invalid_base_url'],
    [{ baseUrl: 'https://user:password@kb.example.test' }, 'base_url_credentials_forbidden'],
    [{ baseUrl: 'https://kb.example.test/?q=1' }, 'invalid_base_url'],
    [{ tools: undefined }, 'invalid_tools'],
    [{ tools: { ...tools, search: 'yes' } }, 'invalid_tools'],
    [{ tools: { listKnowledgeBases: false, search: false, readDocument: false, ask: false } }, 'no_tools'],
    [{ apiKey: ' short ' }, 'invalid_api_key'],
    [{ apiKey: `${secret}\nnext` }, 'invalid_api_key'],
    [{ knowledgeBaseIds: 'kb-a' }, 'invalid_scope'],
    [{ knowledgeBaseIds: ['   '] }, 'invalid_scope'],
    [{ knowledgeBaseIds: ['kb\u0000a'] }, 'invalid_scope'],
    [{ maxResults: 0 }, 'invalid_max_results'],
    [{ maxResults: 51 }, 'invalid_max_results'],
    [{ maxResults: 1.5 }, 'invalid_max_results'],
    [{ maxChunkChars: 99 }, 'invalid_max_chunk_chars'],
    [{ maxChunkChars: 8001 }, 'invalid_max_chunk_chars'],
    [{ requestTimeoutMs: 99 }, 'invalid_timeout'],
    [{ chatTimeoutMs: 600001 }, 'invalid_timeout'],
    [{ resourceUrls: 'none' }, 'invalid_resource_urls'],
    [{ toolPrefix: 'WeKnora' }, 'invalid_tool_prefix'],
    [{ tenantId: 'bad\nid' }, 'invalid_tenant_id'],
    [{ agentId: 42 }, 'invalid_agent_id'],
    [{ auto: undefined }, 'invalid_auto'],
    [{ auto: { ...draft().auto, enabled: 'yes' } }, 'invalid_auto'],
    [{ auto: { ...draft().auto, maxResults: 11 } }, 'invalid_auto'],
    [{ auto: { ...draft().auto, maxChunkChars: 2001 } }, 'invalid_auto'],
    [{ auto: { ...draft().auto, timeoutMs: 15001 } }, 'invalid_auto'],
    [{ auto: { ...draft().auto, minQueryChars: 0 } }, 'invalid_auto'],
  ]
  for (const [change, code] of invalid) {
    assert.throws(
      () => normalizeRetrievalSettings({ ...draft(), ...change }, { apiKey: secret }),
      (error) => error instanceof SettingsError && error.code === code && !String(error.message).includes(secret),
    )
  }
  const defaults = normalizeRetrievalSettings({
    enabled: false, tools, knowledgeBaseIds: [], resourceUrls: 'public', toolPrefix: 'kb', auto: { enabled: false },
  })
  assert.equal(defaults.maxResults, 8)
  assert.equal(defaults.maxChunkChars, 1200)
  assert.equal(defaults.requestTimeoutMs, 30000)
  assert.equal(defaults.chatTimeoutMs, 300000)
  assert.deepEqual(defaults.auto, { enabled: false })
  assert.equal(defaults.baseUrl, undefined)
})

test('the browser view is allowlisted, bound to runtime values and omits credentials', () => {
  const raw = {
    enabled: true,
    apiKey: 'host-only-secret-value',
    managed: {
      keyId: '77', installationId: '00000000-0000-0000-0000-000000000001',
      name: 'Managed key', workspaceName: 'Acme', createdAt: '2026-01-01T00:00:00.000Z',
    },
    maxResults: 500, maxChunkChars: 99999, unexpected: 'must-not-leak',
  }
  const runtime = {
    config: { tools, knowledgeBaseIds: ['kb-a'], maxResults: 6, maxChunkChars: 1500, requestTimeoutMs: 30000, chatTimeoutMs: 300000 },
    auto: { enabled: true, maxResults: 4, maxChunkChars: 1200, timeoutMs: 8000, minQueryChars: 4 },
  }
  const view = retrievalSettingsView(raw, runtime, 'http://127.0.0.1:62080')
  assert.equal(view.credentialSaved, true)
  assert.equal(view.managedCredential, true)
  assert.equal(view.managed.name, 'Managed key')
  assert.deepEqual(view.knowledgeBaseIds, ['kb-a'])
  assert.equal(view.maxResults, 6, 'the running configuration is authoritative when present')
  assert.equal(view.auto.enabled, true)
  assert.equal(view.effectiveBaseUrl, 'http://127.0.0.1:62080/api/v1')
  assert.equal(JSON.stringify(view).includes(raw.apiKey), false)
  assert.equal(JSON.stringify(view).includes('unexpected'), false)
  assert.equal(JSON.stringify(view).includes('keyId'), false)

  const idle = retrievalSettingsView({ enabled: false, managed: raw.managed }, undefined, 'http://127.0.0.1:62080/')
  assert.equal(idle.credentialSaved, false)
  assert.equal(idle.auto.enabled, false)
  assert.equal(idle.auto.maxResults, 4)
  assert.equal(idle.auto.maxChunkChars, 1200)
  assert.equal(idle.auto.timeoutMs, 8000)
  assert.equal(idle.effectiveBaseUrl, 'http://127.0.0.1:62080/api/v1')

  const remoteDraft = retrievalSettingsView(
    { enabled: true, baseUrl: 'https://kb.example.test/api/v1', apiKey: 'host-only-secret-value' },
    { enabled: true, configured: false, status: 'misconfigured', reason: 'invalid_config', tools: [] },
    'http://127.0.0.1:62080',
  )
  assert.equal(remoteDraft.configured, undefined)
  assert.equal(remoteDraft.effectiveBaseUrl, 'https://kb.example.test/api/v1')
  assert.equal(JSON.stringify(remoteDraft).includes('host-only-secret-value'), false)
})

test('managed credential helper keeps normalized settings and attaches only the secret and metadata', () => {
  const settings = { enabled: true, tools, auto: { enabled: false } }
  const managed = { keyId: '1', installationId: '00000000-0000-0000-0000-000000000001' }
  const next = withManagedCredential(settings, managed, 'managed-secret')
  assert.deepEqual(next, { ...settings, apiKey: 'managed-secret', managed })
  assert.equal('apiKey' in settings, false)
})
