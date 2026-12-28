import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import {
  apply,
  createGateway,
  createRetrievalRuntime,
  probeRetrieval,
  resolveConfig,
} from '../index.js'

const listen = (server) => new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    server.off('error', reject)
    resolve(server.address())
  })
})

const closeServer = (server) => new Promise((resolve) => {
  if (!server.listening) return resolve()
  server.close(() => resolve())
  server.closeAllConnections?.()
})

test('resolveConfig provides usable defaults and validates input', () => {
  const defaults = resolveConfig(undefined)
  assert.equal(defaults.upstream.host, '127.0.0.1')
  assert.equal(defaults.upstream.port, '')
  assert.equal(defaults.upstream.protocol, 'http:')
  assert.equal(defaults.proxyHost, '127.0.0.1')
  assert.equal(defaults.proxyPort, 62080)

  const custom = resolveConfig({ upstream: 'https://kb.example.test/base/', proxyHost: '::1', proxyPort: 0 })
  assert.equal(custom.upstream.origin, 'https://kb.example.test')
  assert.equal(custom.upstream.pathname, '/base/')
  assert.equal(custom.proxyPort, 0)

  assert.throws(() => resolveConfig({ upstream: 'ftp://kb.example.test' }), /http or https/)
  assert.throws(() => resolveConfig({ upstream: 'http://user:secret@kb.example.test' }), /credentials/)
  assert.throws(() => resolveConfig({ upstream: 'not a url' }), /valid URL/)
  assert.throws(() => resolveConfig({ proxyPort: 70000 }), /between 0 and 65535/)
  assert.throws(() => resolveConfig({ proxyPort: 1.5 }), /integer/)
  assert.throws(() => resolveConfig('invalid'), /must be an object/)
})

test('gateway proxies paths, strips framing headers and normalizes cookies and Location', async (t) => {
  const upstream = http.createServer((req, res) => {
    if (req.url === '/base/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'x-frame-options': 'SAMEORIGIN',
        'content-security-policy': "frame-ancestors 'none'",
        'content-security-policy-report-only': "frame-ancestors 'none'",
        'cross-origin-opener-policy': 'same-origin',
        'cross-origin-embedder-policy': 'require-corp',
        'set-cookie': ['sid=abc; Path=/; Domain=localhost; HttpOnly; SameSite=Lax', 'theme=light; Path=/'],
      })
      res.end('<!doctype html><title>WeKnora fixture</title>')
      return
    }
    if (req.url === '/base/redirect') {
      res.writeHead(302, { location: `http://${req.headers.host}/base/login?next=%2F` })
      res.end()
      return
    }
    if (req.url === '/base/echo?x=1') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ method: req.method, url: req.url, host: req.headers.host, cookie: req.headers.cookie }))
      return
    }
    if (req.url === '/base/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      res.write('data: one\n\n')
      setTimeout(() => res.end('data: two\n\n'), 30)
      return
    }
    res.writeHead(404)
    res.end('missing')
  })
  const upstreamAddress = await listen(upstream)
  t.after(() => closeServer(upstream))

  const gateway = createGateway(resolveConfig({
    upstream: `http://127.0.0.1:${upstreamAddress.port}/base/`,
    proxyPort: 0,
  }))
  const address = await gateway.listen()
  t.after(() => { gateway.close() })
  const base = `http://${address.host}:${address.port}`

  const index = await fetch(`${base}/`)
  assert.equal(index.status, 200)
  assert.match(await index.text(), /WeKnora fixture/)
  assert.equal(index.headers.get('x-frame-options'), null)
  assert.equal(index.headers.get('content-security-policy'), null)
  assert.equal(index.headers.get('content-security-policy-report-only'), null)
  assert.equal(index.headers.get('cross-origin-opener-policy'), null)
  assert.equal(index.headers.get('cross-origin-embedder-policy'), null)
  const cookies = index.headers.getSetCookie()
  assert.equal(cookies.length, 2)
  assert.match(cookies[0], /^sid=abc; Path=\/(; HttpOnly; SameSite=Lax)?$/)
  assert.doesNotMatch(cookies[0], /Domain=/i)

  const redirect = await fetch(`${base}/redirect`, { redirect: 'manual' })
  assert.equal(redirect.status, 302)
  assert.equal(redirect.headers.get('location'), `${base}/base/login?next=%2F`)

  const echo = await fetch(`${base}/echo?x=1`, {
    method: 'POST',
    headers: { cookie: 'sid=abc', 'x-weknora-test': 'yes' },
    body: 'payload',
  })
  assert.equal(echo.status, 200)
  const seen = await echo.json()
  assert.equal(seen.method, 'POST')
  assert.equal(seen.url, '/base/echo?x=1')
  assert.equal(seen.host, `127.0.0.1:${upstreamAddress.port}`)
  assert.equal(seen.cookie, 'sid=abc')

  const stream = await fetch(`${base}/stream`)
  assert.equal(stream.status, 200)
  assert.equal(await stream.text(), 'data: one\n\ndata: two\n\n')
})

test('apply registers the authenticated config route and disposes the gateway', async (t) => {
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end('ok')
  })
  const upstreamAddress = await listen(upstream)
  t.after(() => closeServer(upstream))

  const routes = []
  const disposers = []
  const logs = []
  const secret = 'retrieval-secret-that-must-stay-host-side'
  const rawConfig = {
    upstream: `http://127.0.0.1:${upstreamAddress.port}`,
    proxyHost: '127.0.0.1',
    proxyPort: 0,
    retrieval: {
      enabled: false, apiKey: secret,
      baseUrl: `http://127.0.0.1:${upstreamAddress.port}/legacy-api/api/v1`,
      linkBaseUrl: 'https://legacy.example.test',
    },
    unrelatedSetting: { preserve: true },
  }
  const configEntry = { options: { id: 'weknora-ui', config: rawConfig } }
  let editCalls = 0
  let failEdit = false
  const edits = []
  const ctx = {
    logger: { info: (line) => logs.push(line), error: (...args) => logs.push(args) },
    effect(fn, label) {
      assert.equal(label, 'dsh-weknora-ui: gateway and config route')
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
    },
    webServer: {
      register(route) {
        routes.push(route)
        route.disposed = false
        return () => { route.disposed = true }
      },
    },
    configEditor: {
      entries: () => [configEntry],
      async edit(entry, update) {
        editCalls += 1
        assert.equal(entry, configEntry)
        if (failEdit) throw new Error(`editor failure mentioning ${secret}`)
        const next = update(structuredClone(entry.options.config))
        edits.push(next)
        entry.options.config = next
        return { ok: true }
      },
    },
  }

  apply(ctx, rawConfig)

  assert.equal(routes.length, 1)
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].path, '/api/dsh-weknora-ui/config')

  const invoke = async (method, { body: payload, headers: suppliedHeaders = {} } = {}) => {
    let body = ''
    let status
    let headers
    const res = {
      writeHead(code, values) { status = code; headers = values },
      end(chunk) { body += chunk ?? '' },
    }
    const req = {
      method,
      headers: { ...suppliedHeaders },
      async *[Symbol.asyncIterator]() {
        if (payload !== undefined) {
          yield Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload))
        }
      },
    }
    await routes[0].handler(req, res)
    return { status, headers, json: JSON.parse(body) }
  }

  const ok = await invoke('GET')
  assert.equal(ok.status, 200)
  assert.equal(ok.json.ok, true)
  assert.equal(ok.json.reachable, true)
  assert.equal(ok.json.upstream, `http://127.0.0.1:${upstreamAddress.port}`)
  assert.equal(ok.json.upstreamUrl, `http://127.0.0.1:${upstreamAddress.port}`)
  assert.equal(ok.json.editable, true)
  assert.equal(ok.json.proxyHost, '127.0.0.1')
  assert.ok(Number.isInteger(ok.json.proxyPort) && ok.json.proxyPort > 0)
  assert.equal(ok.headers['cache-control'], 'no-store')
  assert.equal(JSON.stringify(ok.json).includes(secret), false)

  const gatewayOrigin = `http://${ok.json.proxyHost}:${ok.json.proxyPort}`
  const proxied = await fetch(`${gatewayOrigin}/`, { headers: { accept: 'text/html' } })
  assert.equal(proxied.status, 200)
  assert.equal(await proxied.text(), 'ok')

  const wrongMethod = await invoke('PATCH', { body: { upstream: 'https://attacker.example/' }, headers: { 'content-type': 'application/json' } })
  assert.equal(wrongMethod.status, 405)
  assert.equal(wrongMethod.json.ok, false)

  const authorized = {
    'content-type': 'application/json; charset=utf-8',
    'x-dsh-weknora-ui-config': 'set',
  }
  // Cross-site form posts and JSON without the explicit config header cannot
  // change the address, even on the loopback DSH server.
  const forbidden = await invoke('PUT', { body: { upstream: 'https://attacker.example/' }, headers: { 'content-type': 'application/json' } })
  assert.equal(forbidden.status, 403)
  assert.equal(forbidden.json.error, 'forbidden')
  const forbiddenAction = await invoke('POST', { body: { action: 'authorize' }, headers: { 'content-type': 'application/json' } })
  assert.equal(forbiddenAction.status, 403)
  assert.equal(forbiddenAction.json.error, 'forbidden')
  assert.equal(editCalls, 0)

  const malformedCases = [
    ['{not json', 'invalid_request'],
    [{ upstream: '' }, 'invalid_upstream'],
    [{ upstream: '   ' }, 'invalid_upstream'],
    [{ upstream: 42 }, 'invalid_upstream'],
    [{ upstream: 'not a url' }, 'invalid_upstream'],
    [{ upstream: 'ftp://kb.example.test' }, 'invalid_upstream'],
    [{ upstream: 'https://user:password@kb.example.test' }, 'credentials_forbidden'],
    [{ upstream: 'https://kb.example.test/base?token=secret#frag' }, 'query_forbidden'],
    ['x'.repeat(9000), 'invalid_request'],
  ]
  for (const [body, code] of malformedCases) {
    const rejected = await invoke('PUT', { body, headers: authorized })
    assert.equal(rejected.status, 400)
    assert.equal(rejected.json.error, code)
    assert.equal(JSON.stringify(rejected.json).includes(secret), false)
  }
  // A non-JSON content type is also refused.
  const formPost = await invoke('PUT', {
    body: { upstream: 'https://kb.example.test/' },
    headers: { ...authorized, 'content-type': 'text/plain' },
  })
  assert.equal(formPost.status, 403)
  assert.equal(editCalls, 0)

  const updated = await invoke('PUT', {
    body: { upstream: '  HTTPS://KB.Example.TEST:443/base/  ', apiKey: 'ignored-overlay' },
    headers: authorized,
  })
  assert.equal(updated.status, 200)
  assert.equal(updated.json.ok, true)
  assert.equal(updated.json.upstreamUrl, 'https://kb.example.test/base/')
  assert.equal(editCalls, 1)
  assert.equal(edits[0].upstream, 'https://kb.example.test/base/')
  assert.equal(edits[0].retrieval.apiKey, secret, 'unrelated settings and credentials must be preserved')
  assert.equal(Object.hasOwn(edits[0].retrieval, 'baseUrl'), false,
    'changing the embedded address clears the legacy retrieval API override')
  assert.equal(Object.hasOwn(edits[0].retrieval, 'linkBaseUrl'), false,
    'changing the embedded address clears the legacy citation override')
  assert.deepEqual(edits[0].unrelatedSetting, { preserve: true })
  assert.equal(Object.hasOwn(edits[0], 'apiKey'), false)
  assert.equal(JSON.stringify(updated.json).includes(secret), false)

  const root = await invoke('PUT', {
    body: { upstream: 'https://kb.example.test:443/' },
    headers: authorized,
  })
  assert.equal(root.status, 200)
  assert.equal(root.json.upstreamUrl, 'https://kb.example.test')
  assert.equal(configEntry.options.config.upstream, 'https://kb.example.test/')

  failEdit = true
  const failed = await invoke('PUT', {
    body: { upstream: 'https://new.kb.example.test/' },
    headers: authorized,
  })
  assert.equal(failed.status, 409)
  assert.equal(failed.json.error, 'save_failed')
  assert.equal(JSON.stringify(failed.json).includes(secret), false)
  assert.equal(configEntry.options.config.upstream, 'https://kb.example.test/')
  assert.equal(editCalls, 3)

  for (const dispose of disposers) dispose()
  assert.equal(routes[0].disposed, true)
  await closeServer(upstream)
  await assert.rejects(fetch(`${gatewayOrigin}/`))
})

test('retrieval is opt-in, keeps the four read-only model tools separate from management, and validates without exposing credentials', () => {
  const gateway = resolveConfig({ upstream: 'http://127.0.0.1:80' })
  const secret = 'sk-test-not-a-real-credential'
  assert.deepEqual(
    (({ enabled, configured, status, reason, tools }) => ({ enabled, configured, status, reason, tools }))(
      createRetrievalRuntime(undefined, gateway),
    ),
    { enabled: false, configured: false, status: 'disabled', reason: 'not_enabled', tools: [] },
  )
  assert.equal(createRetrievalRuntime({ enabled: false }, gateway).status, 'disabled')
  assert.equal(createRetrievalRuntime('invalid', gateway).status, 'misconfigured')
  assert.equal(createRetrievalRuntime({ enabled: 'yes' }, gateway).reason, 'invalid_enabled')
  const missing = createRetrievalRuntime({ enabled: true }, gateway)
  assert.equal(missing.status, 'not_configured')
  assert.equal(missing.reason, 'missing_api_key')

  const runtime = createRetrievalRuntime({
    enabled: true,
    apiKey: ` ${secret} `,
    knowledgeBaseIds: ['kb-test-1'],
    maxResults: 6,
    maxChunkChars: 1500,
  }, gateway)
  assert.equal(runtime.configured, true)
  assert.deepEqual(runtime.tools, [
    'weknora_search',
    'weknora_read_document',
    'weknora_list_knowledge_bases', 'weknora_list_documents',
  ])
  assert.equal(runtime.config.tools.ask, false)
  assert.equal(runtime.config.apiKey, secret)
  assert.equal(runtime.config.baseUrl, 'http://127.0.0.1/api/v1')
  assert.deepEqual(runtime.config.knowledgeBaseIds, ['kb-test-1'])
  const migrated = createRetrievalRuntime({ apiKey: secret, tools: { ask: true } }, gateway)
  assert.deepEqual(migrated.tools, ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases', 'weknora_list_documents'])
  assert.equal(migrated.config.tools.ask, false)
  assert.equal(migrated.config.tools.search, true)
  assert.equal('auto' in migrated, false)

  for (const raw of [
    { apiKey: secret, maxResults: 0 },
    { apiKey: secret, baseUrl: 'ftp://invalid.example' },
    { apiKey: '   ' },
  ]) {
    const invalid = createRetrievalRuntime(raw, gateway)
    assert.equal(invalid.configured, false)
    assert.equal(invalid.enabled, true)
    assert.equal(JSON.stringify(invalid).includes(secret), false)
    assert.equal(invalid.client, null)
  }
})

test('the retrieval probe verifies the official X-API-Key credential and returns only sanitized state', async (t) => {
  const secret = 'sk-test-not-a-real-credential'
  const seen = []
  const upstream = http.createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, key: req.headers['x-api-key'] })
    if (req.method === 'GET' && req.url === '/api/v1/knowledge-bases') {
      if (req.headers['x-api-key'] === secret) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ data: [{ id: 'kb-test-1' }] }))
      } else {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'invalid credential for ' + req.headers['x-api-key'] }))
      }
      return
    }
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end('{}')
  })
  const address = await listen(upstream)
  t.after(() => closeServer(upstream))
  const gateway = resolveConfig({ upstream: `http://127.0.0.1:${address.port}` })
  const runtime = createRetrievalRuntime({ apiKey: secret, knowledgeBaseIds: ['kb-test-1'] }, gateway)

  const ready = await probeRetrieval(runtime)
  assert.deepEqual(ready, {
    enabled: true,
    status: 'ready',
    reason: null,
    tools: ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases', 'weknora_list_documents'],
  })
  assert.equal(seen[0].method, 'GET')
  assert.equal(seen[0].url, '/api/v1/knowledge-bases')
  assert.equal(seen[0].key, secret)
  assert.equal(JSON.stringify(ready).includes(secret), false)

  const outOfScope = createRetrievalRuntime(
    { apiKey: secret, knowledgeBaseIds: ['kb-test-1', 'kb-not-in-key-scope'] },
    gateway,
  )
  const misconfigured = await probeRetrieval(outOfScope)
  assert.equal(misconfigured.status, 'misconfigured')
  assert.equal(misconfigured.reason, 'knowledge_base_unavailable')
  assert.equal(JSON.stringify(misconfigured).includes(secret), false)

  const wrong = createRetrievalRuntime({ apiKey: 'sk-wrong-credential' }, gateway)
  const rejected = await probeRetrieval(wrong)
  assert.equal(rejected.status, 'unauthorized')
  assert.equal(rejected.reason, 'invalid_credential')
  assert.equal(JSON.stringify(rejected).includes('sk-wrong-credential'), false)
  assert.equal(JSON.stringify(rejected).includes('invalid credential'), false)

  const before = seen.length
  const offline = await probeRetrieval(runtime, false)
  assert.equal(offline.status, 'unreachable')
  assert.equal(offline.reason, 'upstream_unreachable')
  assert.equal(seen.length, before)

  // A separately hosted retrieval endpoint remains usable even while the
  // embedded UI origin is down, so its credential is still verified live.
  const independentlyHosted = await probeRetrieval(runtime, false, 'http://127.0.0.1:1')
  assert.equal(independentlyHosted.status, 'ready')
  assert.equal(independentlyHosted.reason, null)
  assert.equal(seen.length, before + 1)
})

test('apply registers the default tools and reports live readiness without the API key', async (t) => {
  const secret = 'sk-test-not-a-real-credential'
  const seenKeys = []
  const upstream = http.createServer((req, res) => {
    if (req.method === 'HEAD') {
      res.writeHead(200)
      res.end()
      return
    }
    if (req.method === 'GET' && req.url === '/api/v1/knowledge-bases') {
      seenKeys.push(req.headers['x-api-key'])
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'kb-test-1' }] }))
      return
    }
    res.writeHead(404)
    res.end('{}')
  })
  const upstreamAddress = await listen(upstream)
  t.after(() => closeServer(upstream))

  const tools = []
  const routes = []
  const logs = []
  const disposers = []
  const ctx = {
    logger: {
      info: (...args) => logs.push(args.join(' ')),
      warn: (...args) => logs.push(args.join(' ')),
      error: (...args) => logs.push(args.join(' ')),
    },
    tools: {
      register(definition) {
        tools.push(definition)
        return () => {}
      },
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
  }
  apply(ctx, {
    upstream: `http://127.0.0.1:${upstreamAddress.port}`,
    proxyHost: '127.0.0.1',
    proxyPort: 0,
    retrieval: {
      enabled: true,
      apiKey: secret,
      knowledgeBaseIds: ['kb-test-1'],
      maxResults: 6,
      tools: { search: true, readDocument: true, listKnowledgeBases: true, ask: false },
    },
  })
  try {
    assert.deepEqual(tools.map((definition) => definition.name), [
      'weknora_search',
      'weknora_read_document',
      'weknora_list_knowledge_bases',
      'weknora_create_knowledge_base', 'weknora_list_documents', 'weknora_upload_document',
    ])
    let body = ''
    let status
    const res = {
      writeHead(code) { status = code },
      end(chunk) { body += chunk ?? '' },
    }
    await routes[0].handler({ method: 'GET' }, res)
    assert.equal(status, 200)
    const json = JSON.parse(body)
    assert.equal(json.reachable, true)
    assert.deepEqual(json.retrieval, {
      enabled: true,
      status: 'ready',
      reason: null,
      tools: [
        'weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases',
        'weknora_create_knowledge_base', 'weknora_list_documents', 'weknora_upload_document',
      ],
    })
    // One live probe and one sanitized scope listing for the settings form.
    assert.deepEqual(seenKeys, [secret, secret])
    assert.equal(body.includes(secret), false)
    assert.equal(body.includes('apiKey'), false)
    assert.ok(logs.some((line) => line.includes('unified on-demand knowledge enabled')))
    assert.equal(logs.some((line) => line.includes(secret)), false)
  } finally {
    for (const dispose of disposers) dispose()
  }
})
