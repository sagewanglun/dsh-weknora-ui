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
  vm.runInNewContext(source, { window, console }, { filename: 'client.js' })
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
  assert.equal(definition.id, '@local/dsh-weknora-ui')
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
