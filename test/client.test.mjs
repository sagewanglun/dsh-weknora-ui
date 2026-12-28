import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

/** Load the browser module with a minimal DSH module-loader shim. */
function loadClient(windowOverrides = {}) {
  let definition
  const window = {
    __ModuleLoader__: {
      load(value) {
        definition = value
      },
    },
    location: { hostname: 'app' },
    __DSH_WEKNORA_TEST__: true,
    ...windowOverrides,
  }
  vm.runInNewContext(source, { window, console, URL }, { filename: 'client.js' })
  assert.ok(definition, 'client module should register with the module loader')
  const react = { createElement: () => null }
  const module = definition.factory((id) => {
    assert.equal(id, 'react')
    return react
  })
  return { definition, module }
}

test('declares the locale service needed by apply()', () => {
  // Cordis throws when apply() reads a service that was not declared. The
  // real Electron desktop exposed this as a locale registration failure.
  const { definition, module } = loadClient()
  assert.equal(definition.id, 'dsh-weknora-ui')
  assert.ok(module.inject.includes('slots'))
  assert.ok(module.inject.includes('locale'))
})

test('keeps the loopback gateway address on the virtual DSH desktop origin', () => {
  const { module } = loadClient({ location: { hostname: 'app' } })
  assert.equal(
    module.__test.buildProxyUrl({ proxyHost: '127.0.0.1', proxyPort: 62080 }),
    'http://127.0.0.1:62080/',
  )
  assert.equal(
    module.__test.buildProxyUrl({ proxyHost: 'localhost', proxyPort: 62080 }),
    'http://localhost:62080/',
  )
})

test('uses the page host only for wildcard binding addresses', () => {
  const { module } = loadClient({ location: { hostname: '192.168.1.25' } })
  assert.equal(
    module.__test.buildProxyUrl({ proxyHost: '0.0.0.0', proxyPort: 62080 }),
    'http://192.168.1.25:62080/',
  )
  assert.equal(
    module.__test.buildProxyUrl({ proxyHost: '::', proxyPort: 62080 }),
    'http://192.168.1.25:62080/',
  )
  assert.equal(
    module.__test.buildProxyUrl({ proxyHost: '', proxyPort: 62080 }),
    'http://192.168.1.25:62080/',
  )
})

test('formats IPv6 literals and rejects unusable ports', () => {
  const { module } = loadClient()
  assert.equal(module.__test.buildProxyUrl({ proxyHost: '::1', proxyPort: 62080 }), 'http://[::1]:62080/')
  assert.equal(module.__test.buildProxyUrl({ proxyHost: '[::1]', proxyPort: 62080 }), 'http://[::1]:62080/')
  for (const proxyPort of [undefined, null, '', 0, -1, 65536, 62080.5, 'abc']) {
    assert.equal(module.__test.buildProxyUrl({ proxyHost: '127.0.0.1', proxyPort }), '')
  }
})

test('registers the panel, per-session knowledge toolbar control and settings', () => {
  const { module } = loadClient()
  const injected = []
  const registrations = []
  const ctx = {
    effect(fn) { return fn() },
    locale: {
      register() { return () => {} },
      bind() { return (key) => key },
      subscribe() { return () => {} },
    },
    slots: {
      inject(name, factory) {
        injected.push(name)
        return factory()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  module.apply(ctx)
  assert.equal(module.inject.includes('slots'), true)
  assert.equal(module.inject.includes('locale'), true)
  assert.equal(injected.includes('sidebar.panellist'), true)
  assert.equal(injected.includes('main'), true)
  assert.equal(injected.includes('plugins.bundle.config'), true)
  const toolbar = registrations.find(item => item.options.name === 'conversation.input.left')
  assert.ok(toolbar, 'the per-session knowledge control belongs in the composer toolbar')
  assert.equal(toolbar.options.id, 'weknora-turn')
  assert.equal(toolbar.options.order, -100)
  assert.equal(toolbar.options.inject('session-1').knowledgeSession, 'session-1')
  assert.equal(typeof toolbar.component, 'function')
  assert.deepEqual(injected, ['sidebar.panellist', 'main', 'conversation.input.left', 'plugins.bundle.config'])
  assert.deepEqual(registrations.map((entry) => entry.options.name), ['sidebar.panellist', 'main', 'conversation.input.left', 'plugins.bundle.config'])
  const settings = registrations.find((entry) => entry.options.name === 'plugins.bundle.config')
  assert.ok(settings, 'the WeKnora bundle should contribute inline settings to its plugin-manager page')
  assert.equal(settings.options.key, 'dsh-weknora-ui')
  assert.equal(typeof settings.component, 'function')
})

test('keeps the toolbar control compact and portals its anchored panel', () => {
  assert.equal(source.includes('conversation.input.dock'), false)
  assert.equal(source.includes('wk-turn-chip'), false)
  const triggerStart = source.indexOf("h('button', {\n            ref: triggerRef, type: 'button', className: 'wk-turn-trigger'")
  const triggerEnd = source.indexOf("h('span', { role: 'status'", triggerStart)
  assert.ok(triggerStart > 0 && triggerEnd > triggerStart)
  const trigger = source.slice(triggerStart, triggerEnd)
  assert.match(trigger, /'aria-haspopup': 'dialog'/)
  assert.match(trigger, /'aria-expanded': draftOpen/)
  assert.match(trigger, /'aria-label': accessibleLabel/)
  assert.match(trigger, /h\(BookGlyph, \{ size: 15, key: 'icon' \}\), h\('span', \{ key: 'label', className: 'wk-turn-label' \}, t\('sidebar'\)\)/)
  assert.doesNotMatch(trigger, /t\('turn_'\s*\+|adminOverview|label\)/, 'collapsed trigger shows only the localized name')
  assert.match(source, /const Portal = typeof useDocumentPortal === 'function' \? useDocumentPortal\(\) : null/)
  assert.match(source, /const panel = draft \? h\('section', \{\s*ref: panelRef, id: panelId, className: 'wk-turn-panel', role: 'dialog', tabIndex: -1,/)
  assert.match(source, /h\(Portal, \{ onKeyDown: keepComposerShortcutsOut \}, panel\)/)
  assert.equal(source.includes('.wk-turn .wk-turn-panel'), false, 'portaled panel styles must not depend on the trigger wrapper as an ancestor')
  assert.equal(source.includes('.wk-turn .wk-turn-modes'), false)
  assert.equal(source.includes('.wk-turn .wk-turn-list'), false)
  assert.equal(source.includes('.wk-turn .wk-end'), false)
  assert.match(source, /\.wk-turn-panel \{ position:fixed;/)
  assert.match(source, /\.wk-turn-panel button\.wk-primary \{/)
  assert.match(source, /position-area:top span-right;/)
  assert.match(source, /position-try-fallbacks:flip-block,flip-inline,--wk-turn-window;/)
  assert.match(source, /document\.addEventListener\('pointerdown', dismissOutside, true\)/)
  assert.match(source, /document\.addEventListener\('keydown', dismissWithEscape, true\)/)
})

test('normalizes only sanitized retrieval states returned by the host', () => {
  const { module } = loadClient()
  const normalize = module.__test.normalizeRetrievalSnapshot
  const ready = normalize({
    ok: true,
    reachable: true,
    retrieval: {
      enabled: true,
      status: 'ready',
      reason: null,
      tools: ['weknora_list_knowledge_bases', 7, 'weknora_search'],
      apiKey: 'must-not-cross-into-the-ui',
    },
  })
  assert.equal(ready.status, 'ready')
  assert.equal(ready.enabled, true)
  assert.deepEqual([...ready.tools], ['weknora_list_knowledge_bases', 'weknora_search'])
  assert.equal(Object.hasOwn(ready, 'apiKey'), false)
  assert.equal(Object.isFrozen(ready), true)
  assert.equal(Object.isFrozen(ready.tools), true)

  assert.equal(normalize({ ok: true, retrieval: { enabled: false, status: 'disabled', tools: [] } }).status, 'disabled')
  const unconfigured = normalize({ ok: true, retrieval: { enabled: true, status: 'not_configured', reason: 'missing_api_key', tools: [] } })
  assert.equal(unconfigured.status, 'not_configured')
  assert.equal(unconfigured.reason, 'missing_api_key')
  for (const status of ['misconfigured', 'unauthorized', 'unreachable', 'error']) {
    assert.equal(normalize({ ok: true, retrieval: { enabled: true, status, tools: [] } }).status, status)
  }
})

test('does not claim retrieval is ready when the endpoint or upstream is unavailable', () => {
  const { module } = loadClient()
  const normalize = module.__test.normalizeRetrievalSnapshot
  assert.equal(normalize({ ok: true, reachable: true, retrieval: { enabled: true, status: 'ready' } }, false).status, 'error')
  assert.equal(normalize(null, true).status, 'error')
  assert.equal(normalize({ ok: false, code: 'GATEWAY_UNAVAILABLE' }, true).status, 'error')
  assert.equal(normalize({ ok: true, reachable: true }).status, 'unknown')
  assert.equal(normalize({ ok: true, reachable: false, retrieval: { enabled: true, status: 'ready' } }).status, 'unreachable')
  assert.equal(normalize({ ok: true, retrieval: { enabled: false, status: 'ready' } }).status, 'disabled')
  assert.equal(normalize({ ok: true, retrieval: { enabled: true, status: 'made_up' } }).status, 'error')
  assert.equal(module.__test.retrievalMeta('not_configured').tone, 'warning')
  assert.equal(module.__test.retrievalMeta('ready').label, 'retrievalReady')
  assert.equal(module.__test.retrievalMeta('unexpected').label, 'retrievalUnknown')
})

test('does not ship the retired prompt-insertion helper or its translations', () => {
  const { module } = loadClient()
  assert.equal(Object.hasOwn(module.__test, 'insertKnowledgePrompt'), false)
  assert.equal(Object.hasOwn(module.__test, 'shouldShowAskButton'), false)
  for (const dictionary of [module.__test.ZH, module.__test.EN]) {
    for (const key of ['askKnowledge', 'askPrompt', 'askTitleReady']) {
      assert.equal(Object.hasOwn(dictionary, key), false)
    }
    assert.equal(typeof dictionary.adminAgentTitle, 'string')
    assert.equal(typeof dictionary.adminAgentDesc, 'string')
    assert.equal(typeof dictionary.adminAutoLabel, 'string')
    assert.match(dictionary.adminAutoLabel, /按需检索|On demand|On-demand/)
    assert.match(dictionary.adminContextHint, /不会自动发起检索|Nothing searches automatically/)
  }
  assert.equal(source.includes('captureInsertion'), false)
  assert.equal(source.includes('insertText'), false)
  assert.equal(source.includes('问知识库'), false)
})

test('the inline settings form validates frontend addresses before sending them', () => {
  const { module } = loadClient()
  const { validateFrontendAddress, CONFIG_SAVE_ERROR_KEYS, ZH, EN } = module.__test
  for (const value of [
    'http://127.0.0.1:80',
    'http://127.0.0.1:80/',
    ' http://localhost:8080/weknora/ ',
    'https://kb.example.test/base',
  ]) {
    assert.equal(validateFrontendAddress(value).ok, true, value)
  }
  const trimmed = validateFrontendAddress('  https://kb.example.test/  ')
  assert.equal(trimmed.ok, true)
  assert.equal(trimmed.value, 'https://kb.example.test/')
  for (const value of ['', '   ', null, 42, 'kb.example.test', 'ftp://kb.example.test', 'javascript:alert(1)']) {
    const rejected = validateFrontendAddress(value)
    assert.equal(rejected.ok, false)
    assert.equal(rejected.key, 'configInvalidUrl')
  }
  const credentials = validateFrontendAddress('https://user:password@kb.example.test/')
  assert.equal(credentials.ok, false)
  assert.equal(credentials.key, 'configInvalidCredentials')
  for (const value of ['https://kb.example.test/?a=1', 'https://kb.example.test/#section']) {
    const query = validateFrontendAddress(value)
    assert.equal(query.ok, false)
    assert.equal(query.key, 'configInvalidQuery')
  }
  assert.equal(CONFIG_SAVE_ERROR_KEYS.credentials_forbidden, 'configInvalidCredentials')
  assert.equal(CONFIG_SAVE_ERROR_KEYS.save_failed, 'configSaveFailed')
  const configKeys = Object.keys(ZH).filter((key) => key.startsWith('config'))
  assert.ok(configKeys.length > 10)
  for (const key of configKeys) {
    assert.equal(typeof ZH[key], 'string')
    assert.ok(typeof EN[key] === 'string' && EN[key] !== '', `missing English config text for ${key}`)
  }
})

test('admin settings default knowledge management on, preserve opt-out, and send it explicitly in save payloads', () => {
  const { module } = loadClient()
  const {
    normalizeAdminSnapshot, adminFormFromSettings, validateAdminForm,
    buildAdminRequestPayload, CONFIG_SAVE_ERROR_KEYS, ZH, EN, deriveAutoBaseUrl,
  } = module.__test
  const snapshot = normalizeAdminSnapshot({
    ok: true,
    retrieval: {
      enabled: true, status: 'ready', tools: ['weknora_search', 'weknora_read_document'],
      apiKey: 'must-not-leak', requestHeaders: { 'X-API-Key': 'must-not-leak' },
    },
    settings: {
      enabled: true, credentialSaved: true, managedCredential: true,
      management: {
        enabled: true,
        managedCapabilities: ['retrieve', 'ingest', 'manage_kbs', 'full_access', 'ingest', 7],
        needsAuthorization: true, needsDowngrade: false, apiKey: 'must-not-leak', keyId: '77',
      },
      managed: { name: 'Managed key', keyId: 'must-not-leak' },
    },
  })
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.settings.management)), {
    enabled: true, managedCapabilities: ['retrieve', 'ingest', 'manage_kbs'],
    needsAuthorization: true, needsDowngrade: false,
  })
  assert.equal(JSON.stringify(snapshot).includes('must-not-leak'), false)
  assert.equal(JSON.stringify(snapshot).includes('full_access'), false)
  assert.equal(snapshot.retrieval.status, 'ready')
  assert.deepEqual([...snapshot.retrieval.tools], ['weknora_search', 'weknora_read_document'])

  const form = adminFormFromSettings(snapshot.settings)
  assert.equal(form.management, true)
  assert.equal(adminFormFromSettings({ enabled: true }).management, true)
  assert.equal(adminFormFromSettings({ enabled: true, management: { enabled: false } }).management, false)
  assert.equal(adminFormFromSettings({ enabled: true, management: { enabled: 'yes' } }).management, true)
  assert.equal(validateAdminForm(form).ok, true)
  assert.deepEqual(JSON.parse(JSON.stringify(validateAdminForm({ ...form, management: 'yes' }))), { ok: false, key: 'adminInvalidManagement' })
  assert.equal(validateAdminForm({ ...form, management: undefined }).key, 'adminInvalidManagement')
  assert.equal(buildAdminRequestPayload({ ...form, management: true }, { managedCredential: true }).retrieval.management.enabled, true)
  assert.equal(buildAdminRequestPayload({ ...form, management: false }, { managedCredential: true }).retrieval.management.enabled, false)
  assert.equal(buildAdminRequestPayload({ ...form, management: undefined }).retrieval.management.enabled, false)
  assert.equal(CONFIG_SAVE_ERROR_KEYS.invalid_management, 'adminInvalidManagement')

  for (const dictionary of [ZH, EN]) {
    for (const key of [
      'adminManagementLabel', 'adminManagementHint', 'adminManagementManualHint',
      'adminManagementScopeRead', 'adminManagementScopeWrite', 'adminManagementSync',
      'adminToolsManagementHint', 'adminConfirmManagement', 'adminInvalidManagement',
    ]) assert.equal(typeof dictionary[key] === 'string' && dictionary[key].length > 0, true, key)
  }
  assert.match(ZH.adminManagementLabel, /默认开启/)
  assert.match(EN.adminManagementLabel, /on by default/)
  assert.match(ZH.adminConfirmManagement, /ingest/)
  assert.match(ZH.adminConfirmManagement, /manage_kbs/)
  assert.match(EN.adminConfirmManagement, /ingest/)
  assert.match(EN.adminConfirmManagement, /manage_kbs/)
  assert.match(ZH.adminManagementScopeWrite, /全部知识库/)
  assert.match(EN.adminManagementScopeWrite, /all knowledge bases/)
})

test('citation link settings are sanitized, validated and always sent explicitly so they can be cleared', () => {
  const { module } = loadClient()
  const {
    normalizeAdminSnapshot, adminFormFromSettings, validateAdminForm,
    buildAdminRequestPayload, CONFIG_SAVE_ERROR_KEYS, ZH, EN,
  } = module.__test
  const snapshot = normalizeAdminSnapshot({
    ok: true,
    settings: {
      linkBaseUrl: 'https://kb.example.test/weknora',
      effectiveLinkBaseUrl: 'http://127.0.0.1:62080',
      unexpected: 'must-not-leak',
    },
  })
  assert.equal(snapshot.settings.linkBaseUrl, 'https://kb.example.test/weknora')
  assert.equal(snapshot.settings.effectiveLinkBaseUrl, 'http://127.0.0.1:62080')
  assert.equal(JSON.stringify(snapshot).includes('must-not-leak'), false)
  const form = adminFormFromSettings(snapshot.settings)
  assert.equal(form.linkBaseUrl, 'https://kb.example.test/weknora')
  assert.equal(adminFormFromSettings({ enabled: true }).linkBaseUrl, '')
  assert.equal(validateAdminForm(form).ok, true)
  for (const valid of ['', 'http://127.0.0.1:62080', 'https://kb.example.test/weknora', 'https://kb.example.test/root/sub/']) {
    assert.equal(validateAdminForm({ ...form, linkBaseUrl: valid }).ok, true, valid)
  }
  for (const invalid of [
    'ftp://kb.example.test', 'javascript:alert(1)', 'https://user:password@kb.example.test',
    'https://kb.example.test/?q=1', 'https://kb.example.test/#top', 'https://kb.example.test/\nnext',
    'https://kb.example.test/' + 'a'.repeat(2048),
  ]) {
    assert.deepEqual(JSON.parse(JSON.stringify(validateAdminForm({ ...form, linkBaseUrl: invalid }))), {
      ok: false, key: 'adminInvalidLinkBaseUrl',
    })
  }
  assert.equal(buildAdminRequestPayload({ ...form, linkBaseUrl: '  https://kb.example.test/root/  ' }).retrieval.linkBaseUrl, 'https://kb.example.test/root/')
  assert.equal(buildAdminRequestPayload({ ...form, linkBaseUrl: '' }).retrieval.linkBaseUrl, '')
  assert.equal(CONFIG_SAVE_ERROR_KEYS.invalid_link_base_url, 'adminInvalidLinkBaseUrl')
  assert.equal(CONFIG_SAVE_ERROR_KEYS.link_base_url_credentials_forbidden, 'adminInvalidLinkBaseUrl')
  for (const dictionary of [ZH, EN]) {
    for (const key of ['adminLinkBaseLabel', 'adminLinkBaseHint', 'adminLinkBaseEffective', 'adminInvalidLinkBaseUrl', 'adminLinkBasePlaceholder', 'adminLinkModeReader', 'adminLinkModeOfficial']) {
      assert.equal(typeof dictionary[key] === 'string' && dictionary[key].length > 0, true, key)
    }
  }
  assert.match(ZH.adminLinkBaseHint, /免登录的只读原文页/)
  assert.match(ZH.adminLinkBaseHint, /不会被检索 API Key 自动登录/)
  assert.match(EN.adminLinkBaseHint, /login-free, read-only page/)
  assert.match(EN.adminLinkBaseHint, /does not sign the official workspace in automatically/)
  // The settings page has a single editable address. The legacy fields stay
  // accepted on the wire for compatibility, but they are no longer shown.
  assert.doesNotMatch(source, /htmlFor: 'dsh-weknora-config-linkbase'/)
  assert.doesNotMatch(source, /htmlFor: 'dsh-weknora-config-baseurl'/)
  assert.match(source, /deriveAutoBaseUrl\(form\.upstream\)/)
  assert.match(source, /update\(\{ upstream, baseUrl: '', linkBaseUrl: '' \}\)/)
  assert.match(source, /adminDerivedApi/)
  assert.match(source, /adminDerivedCitation/)
  assert.match(source, /retrieval\.linkBaseUrl = linkBaseUrl/)
})

test('the retrieval API preview derives live from the single embedded address', () => {
  const { module } = loadClient()
  const {
    deriveAutoBaseUrl, ZH, EN, normalizeAdminSnapshot, adminFormFromSettings, buildAdminSaveRequest,
  } = module.__test
  assert.equal(deriveAutoBaseUrl('http://127.0.0.1'), 'http://127.0.0.1/api/v1')
  assert.equal(deriveAutoBaseUrl('https://kb.example.test:8443/weknora/'), 'https://kb.example.test:8443/api/v1')
  assert.equal(deriveAutoBaseUrl(''), '')
  assert.equal(deriveAutoBaseUrl('not-a-url'), '')
  assert.equal(deriveAutoBaseUrl('ftp://kb.example.test'), '')
  assert.equal(deriveAutoBaseUrl('https://user:password@kb.example.test'), '')
  assert.equal(deriveAutoBaseUrl('https://kb.example.test/?q=1'), '')
  for (const dictionary of [ZH, EN]) {
    for (const key of ['adminDerivedApi', 'adminDerivedApiPending', 'adminDerivedCitation', 'adminLegacyOverrides', 'adminLegacyReset']) {
      assert.equal(typeof dictionary[key] === 'string' && dictionary[key].length > 0, true, key)
    }
  }
  assert.match(ZH.adminDerivedApi, /\{url\}/)
  assert.match(EN.adminDerivedApi, /\{url\}/)
  const snapshot = normalizeAdminSnapshot({
    ok: true,
    upstreamUrl: 'http://127.0.0.1',
    settings: { enabled: true, baseUrl: 'http://127.0.0.1:9000/api/v1', linkBaseUrl: 'https://kb.example.test' },
  })
  const legacy = { ...adminFormFromSettings(snapshot.settings), upstream: snapshot.upstreamUrl }
  const changed = { ...legacy, upstream: 'http://127.0.0.1:8080', baseUrl: '', linkBaseUrl: '' }
  const request = buildAdminSaveRequest(changed, snapshot, false)
  assert.equal(request.upstream, 'http://127.0.0.1:8080')
  assert.equal(request.retrieval.baseUrl, '')
  assert.equal(request.retrieval.linkBaseUrl, '')
})

test('legacy manual setup can explicitly switch to managed credentials without rewriting unchanged settings', () => {
  const { module } = loadClient()
  const {
    normalizeAdminSnapshot, adminFormFromSettings, buildAdminRequestPayload, buildAdminSaveRequest, ZH, EN,
  } = module.__test
  const snapshot = normalizeAdminSnapshot({
    ok: true,
    upstreamUrl: 'http://127.0.0.1:80',
    settings: { enabled: true, credentialSaved: true, managedCredential: false, maxResults: 8 },
  })
  const form = { ...adminFormFromSettings(snapshot.settings), upstream: snapshot.upstreamUrl }
  assert.equal(buildAdminRequestPayload({ ...form, baseUrl: '' }).retrieval.baseUrl, '')
  assert.equal(buildAdminRequestPayload({ ...form, baseUrl: 'http://127.0.0.1:8080' }).retrieval.baseUrl, 'http://127.0.0.1:8080')
  assert.equal(buildAdminSaveRequest(form, snapshot, false), null)
  assert.deepEqual(JSON.parse(JSON.stringify(buildAdminSaveRequest(
    { ...form, upstream: 'http://127.0.0.1:8080' }, snapshot, false,
  ))), { upstream: 'http://127.0.0.1:8080' })
  const retrievalOnly = buildAdminSaveRequest({ ...form, maxResults: '12' }, snapshot, false)
  assert.equal('upstream' in retrievalOnly, false)
  assert.equal(retrievalOnly.retrieval.maxResults, 12)
  const both = buildAdminSaveRequest(
    { ...form, upstream: 'http://127.0.0.1:8080', maxResults: '12' }, snapshot, false,
  )
  assert.equal(both.upstream, 'http://127.0.0.1:8080')
  assert.equal(both.retrieval.maxResults, 12)
  assert.equal(both.retrieval.baseUrl, '')
  assert.match(source, /buildAdminSaveRequest\(form, snapshot, managedCredential\)/)
  assert.match(source, /const provisionForm = \{ \.\.\.form, baseUrl: '' \}/)
  assert.match(source, /hasManualKey \? \{ replaceManual: true \} : \{\}/)
  assert.match(source, /setManualSwitchOpen\(\(open\) => !open\)/)
  for (const dictionary of [ZH, EN]) {
    for (const key of ['adminSwitchToManaged', 'adminSwitchCancel', 'adminSwitchToManagedNote', 'adminSwitchDirtyHint']) {
      assert.equal(typeof dictionary[key] === 'string' && dictionary[key].length > 0, true, key)
    }
  }
  assert.match(ZH.adminSwitchToManagedNote, /不会被自动吊销/)
  assert.match(EN.adminSwitchToManagedNote, /not revoked automatically/)
})

test('settings navigation exposes four accessible tabs and maps validation errors to their field group', () => {
  const { module } = loadClient()
  const { adminErrorTab, ZH, EN } = module.__test
  assert.equal(adminErrorTab('adminInvalidApiKey'), 'connection')
  assert.equal(adminErrorTab('adminInvalidManualManaged'), 'connection')
  for (const key of ['adminInvalidManagement', 'adminInvalidControl', 'adminInvalidNoTool', 'adminNeedEnable']) {
    assert.equal(adminErrorTab(key), 'capabilities', key)
  }
  for (const key of ['adminInvalidKb', 'adminInvalidScope', 'adminInvalidProject', 'adminInvalidSession']) {
    assert.equal(adminErrorTab(key), 'scope', key)
  }
  for (const key of [
    'adminInvalidNumber', 'adminInvalidInteger', 'adminInvalidBaseUrl', 'adminInvalidLinkBaseUrl', 'adminInvalidPrefix', 'adminInvalidId',
    'adminNeedDefaultEndpoint', 'configInvalidUrl', 'configInvalidCredentials', 'configInvalidQuery',
  ]) {
    assert.equal(adminErrorTab(key), 'advanced', key)
  }
  assert.equal(adminErrorTab('configLoadFailed'), null)
  assert.equal(source.includes('advancedOpen'), false, 'the old single advanced disclosure should stay removed')
  for (const token of ["role: 'tablist'", "role: 'tabpanel'", "role: 'tab'", "'aria-selected': activeTab === tab.id"]) {
    assert.ok(source.includes(token), `missing accessible tab contract: ${token}`)
  }
  for (const key of [
    'adminTabConnection', 'adminTabCapabilities', 'adminTabScope', 'adminTabAdvanced',
    'adminTabsLabel', 'adminSectionConnectionDesc', 'adminSectionCapabilitiesDesc',
    'adminSectionScopeDesc', 'adminSectionAdvancedDesc',
    'adminOverviewCredential', 'adminOverviewTools', 'adminOverviewScope',
    'adminKbFilter', 'adminKbSelectVisible', 'adminKbAllowAll', 'adminKbAllCount', 'adminKbMinimum', 'adminKbHidden',
    'adminBindingInherit', 'adminBindingOverride', 'adminBindingResetKb',
    'adminSavedState', 'adminDirtyTitle', 'adminDirtyHint', 'adminDiscard',
    'adminHighRiskSummary', 'adminHighRiskOn', 'adminHighRiskOff',
  ]) {
    assert.equal(typeof ZH[key] === 'string' && ZH[key].length > 0, true, `missing Chinese copy for ${key}`)
    assert.equal(typeof EN[key] === 'string' && EN[key].length > 0, true, `missing English copy for ${key}`)
  }
})

test('removing the last explicit knowledge base never widens scope to all visible bases', () => {
  const { module } = loadClient()
  const { toggleKnowledgeBaseSelection, ZH, EN } = module.__test
  assert.deepEqual(JSON.parse(JSON.stringify(toggleKnowledgeBaseSelection(['kb-a'], 'kb-a', false))), {
    selected: ['kb-a'], blocked: true,
  })
  assert.deepEqual(JSON.parse(JSON.stringify(toggleKnowledgeBaseSelection(['kb-a', 'kb-b'], 'kb-b', false))), {
    selected: ['kb-a'], blocked: false,
  })
  assert.deepEqual(JSON.parse(JSON.stringify(toggleKnowledgeBaseSelection([], 'kb-a', true))), {
    selected: ['kb-a'], blocked: false,
  })
  assert.deepEqual(JSON.parse(JSON.stringify(toggleKnowledgeBaseSelection(['kb-a'], 'kb-b', true))), {
    selected: ['kb-a', 'kb-b'], blocked: false,
  })
  assert.match(ZH.adminKbAllowAll, /全部可见/)
  assert.match(EN.adminKbAllowAll, /all visible/i)
  assert.match(ZH.adminKbAllCount, /\{visible\}/)
  assert.match(EN.adminKbAllCount, /\{visible\}/)
  assert.match(source, /dirty \|\| message\s+\?\s+h\('div', \{ className: 'dsh-weknora-savebar' \}/)
  assert.ok(source.includes('const kbCountText = form.knowledgeBaseIds.length === 0'))
})

test('every literal localization key used by the client exists in both languages', () => {
  const { module } = loadClient()
  const { ZH, EN } = module.__test
  const keys = new Set()
  for (const match of source.matchAll(/\bt\('([^'\\]+)'\)/g)) keys.add(match[1])
  assert.ok(keys.size > 100, 'the scan should cover the settings and workspace copy')
  for (const key of keys) {
    assert.equal(typeof ZH[key] === 'string' && ZH[key].length > 0, true, `missing Chinese copy for ${key}`)
    assert.equal(typeof EN[key] === 'string' && EN[key].length > 0, true, `missing English copy for ${key}`)
  }
  const zhKeys = Object.keys(ZH)
  assert.deepEqual(zhKeys.sort(), Object.keys(EN).sort(), 'language dictionaries should stay in sync')
})
