import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeRetrievalSettings,
  resolveKnowledgeOptions,
  retrievalSettingsView,
  withManagedCredential,
  SettingsError,
  UNIFIED_TOOLS,
} from '../retrieval-settings.js'
import { canReplaceManualCredential } from '../index.js'

const projectPath = process.platform === 'win32' ? 'C:\\work\\acme' : '/work/acme'
const draft = (overrides = {}) => ({
  enabled: true,
  baseUrl: 'https://kb.example.test/root/',
  knowledgeBaseIds: [' kb-a ', 'kb-a', 'kb-b'],
  maxResults: 10,
  maxChunkChars: 2000,
  maxReadChars: 16000,
  requestTimeoutMs: 15000,
  toolPrefix: 'weknora',
  tenantId: ' tenant-1 ',
  scope: {
    projects: [{ label: 'Acme', path: projectPath, knowledgeBaseIds: ['kb-a'] }],
    sessions: [{ sessionId: 'session-1', knowledgeBaseIds: ['kb-b'] }],
  },
  ...overrides,
})

test('manual credentials require an explicit owner switch to managed setup', () => {
  assert.equal(canReplaceManualCredential({}, {}), true)
  assert.equal(canReplaceManualCredential({ apiKey: 'manual-secret' }, {}), false)
  assert.equal(canReplaceManualCredential({ apiKey: 'manual-secret' }, { replaceManual: 'true' }), false)
  assert.equal(canReplaceManualCredential({ apiKey: 'manual-secret' }, { replaceManual: true }), true)
  assert.equal(canReplaceManualCredential({ apiKey: 'managed-secret', managed: { name: 'key' } }, {}), true)
})

test('settings have one fixed read-only surface and preserve a manual key', () => {
  const normalized = normalizeRetrievalSettings(draft(), { apiKey: 'existing-secret', unrelated: true })
  assert.equal(normalized.enabled, true)
  assert.equal(normalized.apiKey, 'existing-secret')
  assert.equal('managed' in normalized, false)
  assert.equal(normalized.baseUrl, 'https://kb.example.test/root/api/v1')
  assert.deepEqual(normalized.knowledgeBaseIds, ['kb-a', 'kb-b'])
  assert.deepEqual(normalized.tools, { listKnowledgeBases: true, search: true, readDocument: true, ask: false })
  assert.deepEqual(normalized.tools, UNIFIED_TOOLS)
  assert.equal(normalized.maxResults, 10)
  assert.equal(normalized.maxReadChars, 16000)
  assert.equal(normalized.tenantId, 'tenant-1')
  assert.equal('auto' in normalized, false)
  assert.equal('wiki' in normalized, false)
  assert.equal('context' in normalized, false)
  assert.deepEqual(normalized.management, { enabled: true }, 'knowledge-base management is enabled by default')
  assert.deepEqual(normalized.control, { enabled: false }, 'full workspace control is a separate opt-in')
  assert.equal('chatTimeoutMs' in normalized, true, 'transport-only values are retained for the official client')
  assert.equal('resourceUrls' in normalized, true)
  assert.equal(normalized.scope.projects[0].label, 'Acme')
  assert.deepEqual(normalized.scope.projects[0].knowledgeBaseIds, ['kb-a'])
  assert.equal(normalized.scope.sessions[0].sessionId, 'session-1')

  const blank = normalizeRetrievalSettings({ ...draft(), apiKey: '' }, { apiKey: 'existing-secret' })
  assert.equal(blank.apiKey, 'existing-secret', 'a blank password field keeps the stored key')
  const replacement = normalizeRetrievalSettings({ ...draft(), apiKey: '  replacement-secret  ' }, { apiKey: 'existing-secret' })
  assert.equal(replacement.apiKey, 'replacement-secret')
  assert.equal(JSON.stringify(retrievalSettingsView(replacement)).includes('replacement-secret'), false)
})

test('old per-tool switches and automation fields are ignored and migrated, never exposed', () => {
  const old = normalizeRetrievalSettings({
    enabled: true,
    maxReadChars: undefined,
    tools: { listKnowledgeBases: false, search: false, readDocument: false, ask: true },
    auto: { enabled: true, maxResults: 9 },
    wiki: { enabled: false, maxReadChars: 9000 },
    context: { enabled: true, injectBrief: true, projects: [{ path: projectPath, knowledgeBaseIds: ['kb-a'] }] },
  }, { apiKey: 'old-secret' })
  assert.deepEqual(old.tools, { listKnowledgeBases: true, search: true, readDocument: true, ask: false })
  assert.equal(old.maxReadChars, 9000, 'legacy maxReadChars is migrated')
  assert.deepEqual(old.scope.projects[0].knowledgeBaseIds, ['kb-a'], 'legacy scope is migrated')
  assert.equal(old.scope.projects[0].path, projectPath)
  assert.equal('auto' in old, false)
  assert.equal('wiki' in old, false)
  assert.equal('context' in old, false)
  // Undefined fields inherit from existing settings.
  const inherited = normalizeRetrievalSettings({ enabled: true }, old)
  assert.equal(inherited.maxReadChars, 9000)
  assert.deepEqual(inherited.scope, old.scope)
  assert.deepEqual(inherited.tools, UNIFIED_TOOLS)
  assert.deepEqual(inherited.management, { enabled: true })
  assert.deepEqual(inherited.control, { enabled: false })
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
  ]) {
    assert.throws(() => normalizeRetrievalSettings(input, { apiKey: 'managed-secret', managed }), { name: 'SettingsError', code })
  }
  assert.equal(UNIFIED_TOOLS.ask, false)
  assert.equal(UNIFIED_TOOLS.search && UNIFIED_TOOLS.readDocument && UNIFIED_TOOLS.listKnowledgeBases, true)
})

test('invalid values fail with stable codes and never echo a secret', () => {
  const secret = 'do-not-reflect-this-secret'
  const invalid = [
    [{ enabled: 'yes' }, 'invalid_enabled'],
    [{ clearCredential: 'yes' }, 'invalid_settings'],
    [{ baseUrl: 'ftp://kb.example.test' }, 'invalid_base_url'],
    [{ baseUrl: 'https://user:password@kb.example.test' }, 'base_url_credentials_forbidden'],
    [{ baseUrl: 'https://kb.example.test/?q=1' }, 'invalid_base_url'],
    [{ apiKey: ' short ' }, 'invalid_api_key'],
    [{ apiKey: `${secret}\nnext` }, 'invalid_api_key'],
    [{ knowledgeBaseIds: 'kb-a' }, 'invalid_scope'],
    [{ knowledgeBaseIds: ['   '] }, 'invalid_scope'],
    [{ knowledgeBaseIds: ['kb\u0000a'] }, 'invalid_scope'],
    [{ maxResults: 0 }, 'invalid_max_results'],
    [{ maxResults: 21 }, 'invalid_max_results'],
    [{ maxResults: 1.5 }, 'invalid_max_results'],
    [{ maxChunkChars: 99 }, 'invalid_max_chunk_chars'],
    [{ maxChunkChars: 8001 }, 'invalid_max_chunk_chars'],
    [{ maxReadChars: 499 }, 'invalid_max_read_chars'],
    [{ maxReadChars: 30001 }, 'invalid_max_read_chars'],
    [{ requestTimeoutMs: 99 }, 'invalid_timeout'],
    [{ requestTimeoutMs: 120001 }, 'invalid_timeout'],
    [{ toolPrefix: 'WeKnora' }, 'invalid_tool_prefix'],
    [{ tenantId: 'bad\nid' }, 'invalid_tenant_id'],
    [{ scope: { projects: {} } }, 'invalid_context_projects'],
    [{ scope: { projects: [{ path: 'relative/path', knowledgeBaseIds: [] }] } }, 'invalid_context_projects'],
    [{ scope: { sessions: [{ sessionId: '', knowledgeBaseIds: [] }] } }, 'invalid_context_sessions'],
    [{ management: 'yes' }, 'invalid_management'],
    [{ management: [] }, 'invalid_management'],
    [{ management: { enabled: 'yes' } }, 'invalid_management'],
    [{ control: 'yes' }, 'invalid_control'],
    [{ control: [] }, 'invalid_control'],
    [{ control: { enabled: 'yes' } }, 'invalid_control'],
  ]
  for (const [change, code] of invalid) {
    assert.throws(
      () => normalizeRetrievalSettings({ ...draft(), ...change }, { apiKey: secret }),
      (error) => error instanceof SettingsError && error.code === code && !String(error.message).includes(secret),
    )
  }
  const defaults = normalizeRetrievalSettings({ enabled: false, knowledgeBaseIds: [], toolPrefix: 'kb' })
  assert.equal(defaults.maxResults, 8)
  assert.equal(defaults.maxChunkChars, 1200)
  assert.equal(defaults.maxReadChars, 12000)
  assert.equal(defaults.requestTimeoutMs, 30000)
  assert.equal(defaults.baseUrl, undefined)
  assert.deepEqual(defaults.scope, { projects: [], sessions: [] })
  for (const key of ['auto', 'wiki', 'context']) assert.equal(key in defaults, false)
})

test('citation link base is optional, inherits on omission, can be cleared, and exposes only its effective origin', () => {
  const linked = normalizeRetrievalSettings(draft({ linkBaseUrl: ' https://kb.example.test/weknora/ ' }))
  assert.equal(linked.linkBaseUrl, 'https://kb.example.test/weknora')
  assert.equal(normalizeRetrievalSettings(draft()).linkBaseUrl, undefined)
  assert.equal(normalizeRetrievalSettings({ enabled: true }, linked).linkBaseUrl, linked.linkBaseUrl)
  assert.equal('linkBaseUrl' in normalizeRetrievalSettings({ ...draft(), linkBaseUrl: '' }, linked), false)

  for (const [value, code] of [
    ['ftp://kb.example.test', 'invalid_link_base_url'],
    ['https://user:secret@kb.example.test/weknora', 'link_base_url_credentials_forbidden'],
    ['https://kb.example.test/weknora?q=1', 'invalid_link_base_url'],
    ['https://kb.example.test/weknora#top', 'invalid_link_base_url'],
    ['https://kb.example.test/\nother', 'invalid_link_base_url'],
    ['https://kb.example.test/' + 'a'.repeat(2048), 'invalid_link_base_url'],
    [42, 'invalid_link_base_url'],
  ]) {
    assert.throws(
      () => normalizeRetrievalSettings({ ...draft(), linkBaseUrl: value }),
      (error) => error instanceof SettingsError && error.code === code && !String(error.message).includes('secret'),
    )
  }

  const view = retrievalSettingsView(linked, { config: linked, openBaseUrl: 'http://127.0.0.1:65530' }, 'http://127.0.0.1:62080')
  assert.equal(view.linkBaseUrl, 'https://kb.example.test/weknora')
  assert.equal(view.effectiveLinkBaseUrl, 'https://kb.example.test/weknora', 'an explicit public front end wins over the local gateway')
  const defaults = retrievalSettingsView(draft(), { config: { tools: UNIFIED_TOOLS }, openBaseUrl: 'http://127.0.0.1:65531' }, 'http://127.0.0.1:62080')
  assert.equal(defaults.linkBaseUrl, '', 'the default embedded gateway is not persisted as an administrator override')
  assert.equal(defaults.effectiveLinkBaseUrl, 'http://127.0.0.1:65531')
  const fallback = retrievalSettingsView({ enabled: false }, undefined, 'http://127.0.0.1:62080/')
  assert.equal(fallback.effectiveLinkBaseUrl, 'http://127.0.0.1:62080')
})

test('management defaults on, respects an explicit opt-out, and the view reports managed-key permission drift', () => {
  assert.deepEqual(normalizeRetrievalSettings(draft()).management, { enabled: true })
  const enabled = normalizeRetrievalSettings({ ...draft(), management: { enabled: true } })
  assert.deepEqual(enabled.management, { enabled: true })
  const inherited = normalizeRetrievalSettings({ enabled: true }, enabled)
  assert.deepEqual(inherited.management, { enabled: true })
  const disabled = normalizeRetrievalSettings({ enabled: true, management: { enabled: false } }, inherited)
  assert.deepEqual(disabled.management, { enabled: false })
  const inheritedOff = normalizeRetrievalSettings({ enabled: true }, disabled)
  assert.deepEqual(inheritedOff.management, { enabled: false }, 'an explicit opt-out survives later saves')

  const managed = {
    keyId: '77', installationId: '00000000-0000-0000-0000-000000000001',
    capabilities: ['retrieve', 'unexpected'], knowledgeBaseIds: [],
  }
  const readOnly = retrievalSettingsView({ ...draft(), management: { enabled: true }, managed }, undefined, 'http://127.0.0.1:62080')
  assert.deepEqual(readOnly.management, {
    enabled: true, managedCapabilities: ['retrieve'], needsAuthorization: true, needsDowngrade: false,
  })
  assert.equal(JSON.stringify(readOnly).includes('unexpected'), false)
  assert.equal(JSON.stringify(readOnly).includes('keyId'), false)

  const all = { ...managed, capabilities: ['retrieve', 'ingest', 'manage_kbs'] }
  const granted = retrievalSettingsView({ ...draft(), management: { enabled: true }, managed: all }, undefined, 'http://127.0.0.1:62080')
  assert.deepEqual(granted.management, {
    enabled: true, managedCapabilities: ['retrieve', 'ingest', 'manage_kbs'],
    needsAuthorization: false, needsDowngrade: false,
  })
  const downgrade = retrievalSettingsView({ ...draft(), management: { enabled: false }, managed: all }, undefined, 'http://127.0.0.1:62080')
  assert.equal(downgrade.management.needsAuthorization, false)
  assert.equal(downgrade.management.needsDowngrade, true)
})

test('full control is persisted separately and reports managed full-access permission drift', () => {
  const enabled = normalizeRetrievalSettings({ ...draft(), control: { enabled: true } })
  assert.deepEqual(enabled.control, { enabled: true })
  assert.deepEqual(enabled.management, { enabled: true })
  const inherited = normalizeRetrievalSettings({ enabled: true }, enabled)
  assert.deepEqual(inherited.control, { enabled: true })
  const disabled = normalizeRetrievalSettings({ enabled: true, control: { enabled: false } }, inherited)
  assert.deepEqual(disabled.control, { enabled: false })

  const managed = {
    keyId: '78', installationId: '00000000-0000-0000-0000-000000000002',
    capabilities: ['retrieve'], knowledgeBaseIds: [], fullAccess: false,
  }
  const view = (control, managedOverride = managed, management = false) => retrievalSettingsView(
    { ...draft(), control: { enabled: control }, management: { enabled: management }, managed: managedOverride },
    undefined, 'http://127.0.0.1:62080',
  )
  const unauthorized = view(true)
  assert.deepEqual(unauthorized.control, {
    enabled: true, managedFullAccess: false, needsAuthorization: true, needsDowngrade: false,
  })
  assert.equal(JSON.stringify(unauthorized).includes('keyId'), false)

  const fullAccess = { ...managed, fullAccess: true }
  const granted = view(true, fullAccess)
  assert.deepEqual(granted.control, {
    enabled: true, managedFullAccess: true, needsAuthorization: false, needsDowngrade: false,
  })
  const downgrade = view(false, fullAccess, true)
  assert.deepEqual(downgrade.control, {
    enabled: false, managedFullAccess: true, needsAuthorization: false, needsDowngrade: true,
  })
  assert.equal(downgrade.management.needsAuthorization, false, 'full access already includes management')
  assert.equal(downgrade.management.needsDowngrade, false)
  const noControl = view(false, fullAccess, false)
  assert.equal(noControl.control.needsDowngrade, true)
})

test('the browser view is allowlisted, bound to runtime values and omits credentials and automation', () => {
  const raw = {
    enabled: true,
    apiKey: 'host-only-secret-value',
    managed: {
      keyId: '77', installationId: '00000000-0000-0000-0000-000000000001',
      name: 'Managed key', workspaceName: 'Acme', createdAt: '2026-01-01T00:00:00.000Z',
    },
    maxResults: 500, maxChunkChars: 99999, unexpected: 'must-not-leak',
    auto: { enabled: true }, wiki: { enabled: false }, context: { enabled: true },
  }
  const runtime = {
    config: {
      tools: UNIFIED_TOOLS, knowledgeBaseIds: ['kb-a'], maxResults: 6, maxChunkChars: 1500,
      maxReadChars: 18000, requestTimeoutMs: 30000, chatTimeoutMs: 300000, toolPrefix: 'kb', tenantId: 't1',
    },
    maxReadChars: 18000,
    scope: { projects: [{ path: projectPath, knowledgeBaseIds: ['kb-a'] }], sessions: [] },
  }
  const view = retrievalSettingsView(raw, runtime, 'http://127.0.0.1:62080')
  assert.equal(view.credentialSaved, true)
  assert.equal(view.managedCredential, true)
  assert.equal(view.managed.name, 'Managed key')
  assert.deepEqual(view.knowledgeBaseIds, ['kb-a'])
  assert.equal(view.maxResults, 6, 'the running configuration is authoritative when present')
  assert.equal(view.maxReadChars, 18000)
  assert.equal(view.toolPrefix, 'kb')
  assert.equal(view.scope.projects[0].path, projectPath)
  assert.equal(view.effectiveBaseUrl, 'http://127.0.0.1:62080/api/v1')
  for (const key of ['auto', 'wiki', 'context', 'tools', 'chatTimeoutMs', 'resourceUrls', 'agentId']) {
    assert.equal(key in view, false)
  }
  const serialized = JSON.stringify(view)
  assert.equal(serialized.includes(raw.apiKey), false)
  assert.equal(serialized.includes('must-not-leak'), false)
  assert.equal(serialized.includes('keyId'), false)

  const idle = retrievalSettingsView({ enabled: false, managed: raw.managed, context: { projects: [{ path: projectPath, knowledgeBaseIds: ['kb-a'] }] } }, undefined, 'http://127.0.0.1:62080/')
  assert.equal(idle.credentialSaved, false)
  assert.equal(idle.maxReadChars, 12000)
  assert.equal(idle.scope.projects[0].path, projectPath)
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

test('knowledge option migration validates scope and read cap', () => {
  assert.deepEqual(resolveKnowledgeOptions({}), { allowedKnowledgeBaseIds: [], scope: { projects: [], sessions: [] }, maxReadChars: 12000 })
  assert.equal(resolveKnowledgeOptions({ wiki: { maxReadChars: 5000 } }).maxReadChars, 5000)
  assert.equal(resolveKnowledgeOptions({ maxReadChars: 9000, wiki: { maxReadChars: 5000 } }).maxReadChars, 9000)
  assert.throws(() => resolveKnowledgeOptions({ scope: 'bad' }), { code: 'invalid_scope_bindings' })
  assert.throws(() => resolveKnowledgeOptions({ maxReadChars: 10 }), { code: 'invalid_max_read_chars' })
})

test('managed credential helper keeps normalized settings and attaches only the secret and metadata', () => {
  const settings = { enabled: true, tools: UNIFIED_TOOLS }
  const managed = { keyId: '1', installationId: '00000000-0000-0000-0000-000000000001' }
  const next = withManagedCredential(settings, managed, 'managed-secret')
  assert.deepEqual(next, { ...settings, apiKey: 'managed-secret', managed })
  assert.equal('apiKey' in settings, false)
})
