import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAX_RESULT_CHARS,
  MAX_RESPONSE_BYTES,
  WORKSPACE_API_SUFFIX,
  WorkspaceControlError,
  approvalParameterPreview,
  applyWorkspaceControlTools,
  createWorkspaceControlTools,
  normalizeWorkspaceBody,
  normalizeWorkspaceQuery,
  resolveWorkspacePath,
  sanitizeWorkspaceValue,
  workspaceControlErrorCode,
} from '../workspace-control.js'

const origin = 'http://weknora.test/api/v1'
const json = (payload, status = 200, headers = {}) => new Response(JSON.stringify(payload), {
  status, headers: { 'content-type': 'application/json', ...headers },
})
const hasCode = (code) => (error) => error instanceof WorkspaceControlError && error.code === code

function fixture(control = { enabled: true }) {
  let handler = async () => json({ success: true, data: {} })
  const calls = []
  const runtime = {
    config: {
      baseUrl: origin, apiKey: 'host-only-secret', tenantId: 'tenant-7', toolPrefix: 'weknora', requestTimeoutMs: 5000,
    },
    control,
    requestApproval: async () => 'allowed-once',
  }
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init })
    return await handler(url, init)
  }
  const definitions = createWorkspaceControlTools(runtime, { fetchImpl })
  return {
    calls, runtime, definitions, tool: definitions[0],
    setHandler(fn) { handler = fn },
  }
}

test('workspace control is absent by default and only the explicit enabled state registers one tool', () => {
  assert.deepEqual(createWorkspaceControlTools({ config: { baseUrl: origin, toolPrefix: 'weknora' } }), [])
  for (const control of [undefined, null, {}, { enabled: false }, { enabled: 'true' }, { enabled: 1 }]) {
    assert.deepEqual(createWorkspaceControlTools({ config: { baseUrl: origin, toolPrefix: 'weknora' }, control }), [])
  }
  const { runtime, definitions, tool } = fixture()
  assert.equal(definitions.length, 1)
  assert.equal(tool.name, `weknora_${WORKSPACE_API_SUFFIX}`)
  assert.equal(tool.isConcurrencySafe(), false)
  assert.equal(tool.timeoutMs, 5000)
  assert.deepEqual(tool.parameters.required, ['path'])
  assert.equal(tool.parameters.additionalProperties, false)
  assert.deepEqual(tool.parameters.properties.method.enum, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
  assert.match(tool.description, /explicitly asks/)
  assert.match(tool.description, /tenant\/member settings/)
  assert.equal(JSON.stringify(definitions).includes('host-only-secret'), false)
  assert.equal(tool.output.render({}, { rendered: 'ok' })[0].text, 'ok')
  assert.equal(workspaceControlErrorCode(new Error('x')), 'unexpected')
})

test('approval preview exposes the exact redacted request parameters within a bound', () => {
  const preview = approvalParameterPreview(
    new URLSearchParams([['spaceId', 'team'], ['tag', 'a'], ['tag', 'b']]),
    { name: '发布规范', token: 'do-not-show', nested: { api_key: 'also-hidden', title: 'ok' }, notes: 'x'.repeat(2000) },
  )
  assert.match(preview, /"spaceId":"team"/)
  assert.match(preview, /"tag":\["a","b"\]/)
  assert.match(preview, /"name":"发布规范"/)
  assert.match(preview, /"token":"\[redacted\]"/)
  assert.match(preview, /"api_key":"\[redacted\]"/)
  assert.doesNotMatch(preview, /do-not-show|also-hidden/)
  assert.ok(preview.length <= 1600)
  assert.equal(approvalParameterPreview(new URLSearchParams(), undefined), '')
})

test('applyWorkspaceControlTools registers with a disposable host effect and tolerates registration failure', () => {
  const { runtime } = fixture()
  const registered = []
  const disposers = []
  const ctx = {
    effect(fn, label) {
      assert.equal(label, 'dsh-weknora-ui: weknora_workspace_api')
      disposers.push(fn())
    },
    tools: {
      register(definition) { registered.push(definition.name); return () => registered.splice(registered.indexOf(definition.name), 1) },
    },
  }
  assert.deepEqual(applyWorkspaceControlTools(ctx, runtime), ['weknora_workspace_api'])
  assert.deepEqual(registered, ['weknora_workspace_api'])
  for (const dispose of disposers) dispose()
  assert.deepEqual(registered, [])
  assert.deepEqual(applyWorkspaceControlTools(ctx, fixture({ enabled: false }).runtime), [])

  const warnings = []
  const names = applyWorkspaceControlTools({
    effect(fn) { fn() },
    tools: { register() { throw new Error('duplicate') } },
    logger: { warn: (...value) => warnings.push(value) },
  }, runtime)
  assert.deepEqual(names, [])
  assert.equal(warnings.length, 1)
})

test('resolveWorkspacePath accepts relative and /api/v1 paths but rejects escapes and admin route families', () => {
  const accepted = {
    'knowledge-bases': [origin + '/knowledge-bases', '/knowledge-bases'],
    '/knowledge-bases/kb-1': [origin + '/knowledge-bases/kb-1', '/knowledge-bases/kb-1'],
    '/api/v1/knowledge-bases': [origin + '/knowledge-bases', '/knowledge-bases'],
    '/api/v1/knowledge-bases/kb%20one/chunks': [origin + '/knowledge-bases/kb%20one/chunks', '/knowledge-bases/kb%20one/chunks'],
  }
  for (const [input, [url, path]] of Object.entries(accepted)) {
    const resolved = resolveWorkspacePath(origin, input)
    assert.equal(resolved.url.href, url)
    assert.equal(resolved.path, path)
  }
  for (const input of [
    undefined, null, 7, '', '   ', 'http://evil.test/x', 'https://evil.test/x', '//evil.test/x',
    '/\\evil.test/x', 'knowledge-bases?x=1', 'knowledge-bases#fragment', 'knowledge-bases\\chunks',
    'knowledge-bases/../tenants/7/api-keys', 'knowledge-bases/%2e%2e/tenants/7',
    'knowledge-bases/%2Ftenants/7', 'knowledge-bases/a//b', 'knowledge-bases/bad%ZZ', 'knowledge-bases/with space?',
    'x'.repeat(2001), 'knowledge-bases\u0000',
  ]) {
    assert.throws(() => resolveWorkspacePath(origin, input), hasCode('invalid_path'), String(input))
  }
  for (const input of [
    'auth/me', '/api/v1/auth/me', 'system/config', 'SYSTEM/config', 'platform/orgs',
    'tenants/7', 'tenants/7/api-keys', 'users/7', 'user/favorites', 'me/env-vars',
    'api-keys', 'knowledge-bases/kb-1/api-keys/2', 'knowledge-bases/kb-1/api-principal/2',
    '/api/v1/tenants/7/api-keys/2',
  ]) {
    assert.throws(() => resolveWorkspacePath(origin, input), hasCode('path_forbidden'), input)
  }
  assert.throws(() => resolveWorkspacePath('file:///etc/passwd', 'knowledge-bases'), hasCode('invalid_base_url'))
  assert.throws(() => resolveWorkspacePath('http://user:pass@weknora.test/api/v1', 'knowledge-bases'), hasCode('invalid_base_url'))
})

test('query normalization accepts flat scalars/arrays and rejects ambiguous or oversized values', () => {
  assert.deepEqual(normalizeWorkspaceQuery(undefined), [])
  assert.deepEqual(normalizeWorkspaceQuery(null), [])
  assert.deepEqual(normalizeWorkspaceQuery({ page: 2, page_size: 10, completed: true, flag: false }), [
    ['page', '2'], ['page_size', '10'], ['completed', 'true'], ['flag', 'false'],
  ])
  assert.deepEqual(normalizeWorkspaceQuery({ tag: ['a', 'b'], empty: '' }), [['tag', 'a'], ['tag', 'b'], ['empty', '']])
  for (const query of [
    [], 'x', {'bad key': 1}, {'9bad': 1}, {'-bad': 1},
    { empty: [] }, { x: {} }, { x: null }, { x: NaN }, { x: Infinity }, { x: 'ok\u0007' }, { x: 'x'.repeat(2001) },
    { x: Array.from({ length: 21 }, () => 'v') }, Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, 1])),
  ]) {
    assert.throws(() => normalizeWorkspaceQuery(query), hasCode('invalid_query'))
  }
})

test('body normalization only accepts bounded plain JSON objects', () => {
  assert.equal(normalizeWorkspaceBody(undefined), undefined)
  assert.equal(normalizeWorkspaceBody(null), undefined)
  assert.deepEqual(normalizeWorkspaceBody({ name: 'KB', nested: { values: [1, true, null] } }), { name: 'KB', nested: { values: [1, true, null] } })
  const withDate = normalizeWorkspaceBody({ at: new Date('2026-01-01T00:00:00.000Z') })
  assert.deepEqual(withDate, { at: '2026-01-01T00:00:00.000Z' })
  const circular = {}; circular.self = circular
  for (const body of ['x', 7, true, [], [1], circular, { self: 1n }, { payload: 'x'.repeat(128 * 1024 + 1) }]) {
    assert.throws(() => normalizeWorkspaceBody(body), (error) => error instanceof WorkspaceControlError && ['invalid_body', 'body_too_large'].includes(error.code))
  }
})

test('GET, POST, PATCH and DELETE use the same-origin base with tenant credentials and bounded JSON', async () => {
  const { tool, calls, setHandler } = fixture()
  setHandler(async () => json({ success: true, data: [{ id: 'kb-1', name: 'Team' }] }))
  const get = await tool.execute({ path: 'knowledge-bases', query: { page: 2, tag: ['a', 'b'] } }, { signal: new AbortController().signal })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url.href, `${origin}/knowledge-bases?page=2&tag=a&tag=b`)
  assert.equal(calls[0].init.method, 'GET')
  assert.equal(calls[0].init.redirect, 'error')
  assert.equal(calls[0].init.body, undefined)
  assert.equal(calls[0].init.headers['X-API-Key'], 'host-only-secret')
  assert.equal(calls[0].init.headers['X-Tenant-ID'], 'tenant-7')
  assert.equal(calls[0].init.headers['Content-Type'], undefined)
  assert.equal(get.ok, true)
  assert.equal(get.status, 200)
  assert.equal(get.path, '/knowledge-bases')
  assert.deepEqual(get.data, { success: true, data: [{ id: 'kb-1', name: 'Team' }] })
  assert.match(get.rendered, /GET \/knowledge-bases → HTTP 200/)
  assert.equal(JSON.stringify(get).includes('host-only-secret'), false)

  setHandler(async () => json({ success: true, data: { id: 'kb-2' } }))
  const post = await tool.execute({ path: '/api/v1/knowledge-bases', method: 'post', body: { name: ' New KB ', type: 'document' } }, { agent: { id: 'agent-1' } })
  assert.equal(calls.at(-1).url.href, `${origin}/knowledge-bases`)
  assert.equal(calls.at(-1).init.method, 'POST')
  assert.equal(calls.at(-1).init.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(calls.at(-1).init.body), { name: ' New KB ', type: 'document' })
  assert.equal(post.data.data.id, 'kb-2')

  setHandler(async () => json({ success: true }))
  await tool.execute({ path: 'knowledge-bases/kb-2', method: 'patch', body: { description: 'changed' } }, { agent: { id: 'agent-1' } })
  assert.equal(calls.at(-1).init.method, 'PATCH')
  await tool.execute({ path: 'knowledge-bases/kb-2', method: 'delete' }, { agent: { id: 'agent-1' } })
  assert.equal(calls.at(-1).init.method, 'DELETE')
  assert.equal(calls.at(-1).init.body, undefined)
})

test('workspace control rejects invalid arguments before any network request', async () => {
  const { tool, calls } = fixture()
  for (const args of [null, [], 'x', {}, { path: 7 }, { path: 'knowledge-bases', method: 3 }, { path: 'knowledge-bases', method: 'HEAD' }, { path: 'knowledge-bases', method: 'TRACE' }]) {
    await assert.rejects(tool.execute(args, {}), (error) => error instanceof WorkspaceControlError)
  }
  await assert.rejects(tool.execute({ path: 'knowledge-bases', method: 'GET', body: {} }, {}), hasCode('body_not_allowed'))
  await assert.rejects(tool.execute({ path: 'knowledge-bases/kb-1', method: 'DELETE', body: {} }, {}), hasCode('body_not_allowed'))
  await assert.rejects(tool.execute({ path: 'knowledge-bases', query: { page: [] } }, {}), hasCode('invalid_query'))
  await assert.rejects(tool.execute({ path: 'tenants/7/api-keys' }, {}), hasCode('path_forbidden'))
  assert.equal(calls.length, 0)
})

test('workspace responses redact common credential fields recursively without mutating the projection', async () => {
  const { tool, setHandler } = fixture()
  setHandler(async () => json({
    success: true,
    api_key: 'host-only-secret',
    nested: {
      token: 'short-token', password: 'pw', client_secret: 'client-secret', authorization: 'Bearer abc', cookie: 'sid=x',
      passwordHash: 'not-in-secret-field-list', safe: 'visible', empty_token: '',
    },
    list: [{ refresh_token: 'r', name: 'keep' }],
  }))
  const result = await tool.execute({ path: 'knowledge-bases' }, {})
  assert.equal(JSON.stringify(result).includes('host-only-secret'), false)
  assert.equal(JSON.stringify(result).includes('short-token'), false)
  assert.equal(JSON.stringify(result).includes('client-secret'), false)
  assert.equal(JSON.stringify(result).includes('sid=x'), false)
  assert.equal(result.data.api_key, '[redacted]')
  assert.equal(result.data.nested.token, '[redacted]')
  assert.equal(result.data.nested.empty_token, '')
  assert.equal(result.data.nested.passwordHash, 'not-in-secret-field-list')
  assert.equal(result.data.nested.safe, 'visible')
  assert.deepEqual(result.data.list, [{ refresh_token: '[redacted]', name: 'keep' }])
  const value = { one: { access_token: 'secret' }, two: { access_token: 'secret2' } }
  assert.equal(sanitizeWorkspaceValue(value).two.access_token, '[redacted]')
  assert.equal(value.one.access_token, 'secret')
})

test('upstream HTTP errors use stable categories and never echo the API key or raw private bodies', async () => {
  const { tool, setHandler } = fixture()
  const statuses = [[400, 'invalid_request'], [422, 'invalid_request'], [401, 'unauthorized'], [403, 'forbidden'], [404, 'not_found'], [409, 'conflict'], [500, 'upstream_error']]
  for (const [status, code] of statuses) {
    setHandler(async () => json({ error: { message: `private detail host-only-secret sk-abcdefghijk ${status}` } }, status))
    await assert.rejects(tool.execute({ path: 'knowledge-bases' }, {}), (error) => {
      assert.equal(error.name, 'Error')
      assert.ok(error.message.includes(`${code} (HTTP ${status})`))
      assert.equal(error.message.includes('host-only-secret'), false)
      assert.equal(error.message.includes('sk-abcdefghijk'), false)
      assert.match(error.message, /\[redacted\]/)
      return true
    })
  }
  setHandler(async () => new Response('raw private host-only-secret failure', { status: 503, headers: { 'content-type': 'text/plain' } }))
  await assert.rejects(tool.execute({ path: 'knowledge-bases' }, {}), (error) => {
    assert.match(error.message, /upstream_error \(HTTP 503\)/)
    assert.equal(error.message.includes('host-only-secret'), false)
    return true
  })
})

test('timeouts, cancellation and unreachable network failures cannot leak internal errors', async () => {
  for (const [name, code] of [['TimeoutError', 'timeout'], ['AbortError', 'cancelled'], ['TypeError', 'unreachable']]) {
    const runtime = fixture().runtime
    const tool = createWorkspaceControlTools(runtime, { fetchImpl: async () => { throw new Error(`secret ${name}`) } })[0]
    await assert.rejects(tool.execute({ path: 'knowledge-bases' }, {}), (error) => error instanceof WorkspaceControlError && error.code === 'unreachable')
    const domRuntime = fixture().runtime
    const domTool = createWorkspaceControlTools(domRuntime, { fetchImpl: async (_url, init) => {
      assert.equal(init.signal instanceof AbortSignal, true)
      throw new DOMException('private', name)
    } })[0]
    await assert.rejects(domTool.execute({ path: 'knowledge-bases' }, {}), hasCode(code))
  }
  const baseRuntime = fixture().runtime
  const runtime = { ...baseRuntime, config: { ...baseRuntime.config, requestTimeoutMs: 100 } }
  const timeoutTool = createWorkspaceControlTools(runtime, { fetchImpl: async (_url, init) => {
    return await new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
    })
  } })[0]
  await assert.rejects(timeoutTool.execute({ path: 'knowledge-bases' }, {}), hasCode('timeout'))
  const controller = new AbortController()
  controller.abort(new DOMException('caller cancelled', 'AbortError'))
  const cancelTool = createWorkspaceControlTools(runtime, { fetchImpl: async (_url, init) => {
    if (init.signal.aborted) throw new DOMException('caller cancelled', 'AbortError')
    throw new Error('not aborted')
  } })[0]
  await assert.rejects(cancelTool.execute({ path: 'knowledge-bases' }, { signal: controller.signal }), hasCode('cancelled'))
})

test('204, text and binary responses are handled without exposing raw binary bytes', async () => {
  const { tool, setHandler } = fixture()
  setHandler(async () => new Response(null, { status: 204 }))
  const empty = await tool.execute({ path: 'knowledge-bases/kb-1', method: 'delete' }, { agent: { id: 'agent-1' } })
  assert.equal(empty.data, null)
  assert.match(empty.rendered, /HTTP 204/)

  setHandler(async () => new Response('plain response host-only-secret', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } }))
  const text = await tool.execute({ path: 'knowledge-bases/export' }, {})
  assert.equal(text.text, 'plain response host-only-secret')
  assert.equal('data' in text, false)
  assert.match(text.rendered, /plain response/)

  setHandler(async () => new Response(new Uint8Array([0, 1, 2, 255]), { status: 200, headers: { 'content-type': 'application/octet-stream' } }))
  const binary = await tool.execute({ path: 'knowledge-bases/kb-1/download' }, {})
  assert.equal(binary.binary, true)
  assert.equal(binary.bytes, 4)
  assert.equal('data' in binary, false)
  assert.equal('text' in binary, false)
  assert.match(binary.rendered, /未将二进制内容传给模型/)
})

test('JSON and text responses are truncated; malformed JSON and oversized responses fail safely', async () => {
  const { tool, setHandler } = fixture()
  setHandler(async () => json({ items: 'x'.repeat(MAX_RESULT_CHARS + 1000) }))
  const truncated = await tool.execute({ path: 'knowledge-bases' }, {})
  assert.equal(truncated.truncated, true)
  assert.ok(truncated.responseChars > MAX_RESULT_CHARS)
  assert.equal(truncated.data, undefined)
  assert.match(truncated.rendered, /已截断/)
  assert.match(truncated.rendered, /JSON 预览/)
  assert.ok(truncated.rendered.length < 8300)

  setHandler(async () => new Response('x'.repeat(13000), { status: 200, headers: { 'content-type': 'text/plain' } }))
  const text = await tool.execute({ path: 'knowledge-bases/export' }, {})
  assert.equal(Array.from(text.text).length, 12000)

  setHandler(async () => new Response('{broken', { status: 200, headers: { 'content-type': 'application/json' } }))
  await assert.rejects(tool.execute({ path: 'knowledge-bases' }, {}), hasCode('invalid_response'))

  setHandler(async () => new Response(JSON.stringify({ items: 'x'.repeat(MAX_RESPONSE_BYTES) }), {
    status: 200, headers: { 'content-type': 'application/json', 'content-length': String(MAX_RESPONSE_BYTES + 1000) },
  }))
  await assert.rejects(tool.execute({ path: 'knowledge-bases' }, {}), (error) => error.code === 'response_too_large' && error.status === 200)

  setHandler(async () => new Response(JSON.stringify({ items: 'x'.repeat(MAX_RESPONSE_BYTES + 100) }), {
    status: 200, headers: { 'content-type': 'application/json' },
  }))
  await assert.rejects(tool.execute({ path: 'knowledge-bases' }, {}), (error) => error.code === 'response_too_large' && error.status === 200)
})

test('a JSON scalar is returned as value rather than data', async () => {
  const { tool, setHandler } = fixture()
  setHandler(async () => json('plain-json-string'))
  const result = await tool.execute({ path: 'knowledge-bases/kb-1' }, {})
  assert.equal(result.value, 'plain-json-string')
  assert.equal('data' in result, false)
})
