import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { apply, createGateway, resolveConfig } from '../index.js'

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
  }

  apply(ctx, {
    upstream: `http://127.0.0.1:${upstreamAddress.port}`,
    proxyHost: '127.0.0.1',
    proxyPort: 0,
  })

  assert.equal(routes.length, 1)
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].path, '/api/dsh-weknora-ui/config')

  const invoke = async (method) => {
    let body = ''
    let status
    let headers
    const res = {
      writeHead(code, values) { status = code; headers = values },
      end(chunk) { body += chunk ?? '' },
    }
    await routes[0].handler({ method }, res)
    return { status, headers, json: JSON.parse(body) }
  }

  const ok = await invoke('GET')
  assert.equal(ok.status, 200)
  assert.equal(ok.json.ok, true)
  assert.equal(ok.json.reachable, true)
  assert.equal(ok.json.upstream, `http://127.0.0.1:${upstreamAddress.port}`)
  assert.equal(ok.json.proxyHost, '127.0.0.1')
  assert.ok(Number.isInteger(ok.json.proxyPort) && ok.json.proxyPort > 0)
  assert.equal(ok.headers['cache-control'], 'no-store')

  const gatewayOrigin = `http://${ok.json.proxyHost}:${ok.json.proxyPort}`
  const proxied = await fetch(`${gatewayOrigin}/`, { headers: { accept: 'text/html' } })
  assert.equal(proxied.status, 200)
  assert.equal(await proxied.text(), 'ok')

  const wrongMethod = await invoke('POST')
  assert.equal(wrongMethod.status, 405)
  assert.equal(wrongMethod.json.ok, false)

  for (const dispose of disposers) dispose()
  assert.equal(routes[0].disposed, true)
  await closeServer(upstream)
  await assert.rejects(fetch(`${gatewayOrigin}/`))
})
