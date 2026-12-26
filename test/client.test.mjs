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

test('registers the WeKnora panel and a native composer tool-row control', () => {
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
  assert.equal(injected.includes('conversation.input.left'), true)
  assert.equal(injected.includes('plugins.bundle.config'), true)
  const ask = registrations.find((entry) => entry.options.name === 'conversation.input.left')
  assert.ok(ask, 'the insertion button should be registered in the composer tool row')
  assert.equal(ask.options.id, 'weknora-ask')
  assert.equal(typeof ask.options.order, 'number')
  assert.equal(typeof ask.component, 'function')
  const settings = registrations.find((entry) => entry.options.name === 'plugins.bundle.config')
  assert.ok(settings, 'the WeKnora bundle should contribute inline settings to its plugin-manager page')
    assert.equal(settings.options.key, 'dsh-weknora-ui')
  assert.equal(typeof settings.component, 'function')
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

test('hides the composer control only when chat retrieval is off or unconfigured', () => {
  const { module } = loadClient()
  const shouldShow = module.__test.shouldShowAskButton
  assert.equal(shouldShow('ready'), true)
  for (const status of ['loading', 'misconfigured', 'unauthorized', 'unreachable', 'error', 'unknown']) {
    assert.equal(shouldShow(status), true, `${status} should remain discoverable`)
  }
  assert.equal(shouldShow('disabled'), false)
  assert.equal(shouldShow('not_configured'), false)
})

test('the composer control inserts editable text through InputActions without sending', () => {
  const { module } = loadClient()
  const insert = module.__test.insertKnowledgePrompt
  const span = Object.freeze({ revision: 7, start: 2, end: 2 })
  const calls = []
  let submitted = 0
  const actions = {
    captureInsertion() { calls.push('capture'); return span },
    insertText(text, at) { calls.push(['insert', text, at]); return true },
    submit() { submitted += 1 },
  }
  const prompt = '请先检索 WeKnora 知识库，再回答：\n'
  assert.equal(insert(actions, prompt), true)
  assert.deepEqual(calls, ['capture', ['insert', prompt, span]])
  assert.equal(submitted, 0)

  assert.equal(insert({ ...actions, insertText: () => false }, prompt), false)
  assert.equal(insert({ ...actions, captureInsertion: () => { throw new Error('stale') } }, prompt), false)
  assert.equal(insert({ insertText: () => true }, prompt), false)
  assert.equal(insert(null, prompt), false)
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
