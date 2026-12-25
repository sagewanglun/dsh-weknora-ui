/**
 * Host half of the WeKnora UI bundle.
 *
 * It exposes the running WeKnora frontend through a loopback HTTP gateway so
 * that the frontend can be shown inside a DSH panel without changing
 * WeKnora's own X-Frame-Options. Requests, responses, uploads and SSE streams
 * pass through unchanged apart from the framing headers.
 */
import http from 'node:http'
import https from 'node:https'

export const name = 'dsh-weknora-ui'
export const inject = ['webServer']

const CONFIG_PATH = '/api/dsh-weknora-ui/config'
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
 * Validate the bundle row and normalise it into values the gateway can use.
 * @param {unknown} raw
 */
export function resolveConfig(raw) {
  if (raw !== undefined && (raw === null || typeof raw !== 'object' || Array.isArray(raw))) {
    throw new Error('dsh-weknora-ui config must be an object')
  }
  const input = raw ?? {}
  const upstreamRaw = optionalString(input.upstream, 'upstream') ?? DEFAULTS.upstream
  let upstream
  try {
    upstream = new URL(upstreamRaw)
  } catch {
    throw new Error(`upstream must be a valid URL, received ${JSON.stringify(upstreamRaw)}`)
  }
  if (upstream.protocol !== 'http:' && upstream.protocol !== 'https:') {
    throw new Error('upstream must use http or https')
  }
  if (upstream.username || upstream.password) {
    throw new Error('upstream must not contain credentials; use a private network address instead')
  }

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

  const server = http.createServer((req, res) => {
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
  const gateway = createGateway(resolved)
  let address = null
  let listenError = null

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
            error: `无法启动本地 WeKnora 网关：${error?.message || String(error)}`,
          })
          return
        }
        const reachable = await probeUpstream(resolved.upstream)
        sendJson(res, 200, {
          ok: true,
          version: 1,
          upstream: resolved.upstream.origin,
          reachable,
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
