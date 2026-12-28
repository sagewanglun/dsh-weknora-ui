import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  MAX_UPLOAD_BYTES,
  applyManagementTools,
  createManagementTools,
  projectDocument,
  resolveWorkspaceFile,
} from '../knowledge-management.js'
import { apply, createRetrievalRuntime, resolveConfig } from '../index.js'

const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal }
const tools = (list) => Object.fromEntries(list.map((tool) => [tool.name, tool]))
const json = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status, headers: { 'content-type': 'application/json' },
})

function fixture({ cwd = process.cwd(), management = { enabled: true }, ...overrides } = {}) {
  const calls = []
  let handler = async () => json({ success: true, data: {} })
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    return await handler(String(url), init)
  }
  const runtime = {
    config: {
      baseUrl: 'http://weknora.test/api/v1', apiKey: 'host-only-secret', tenantId: 'tenant-7',
      toolPrefix: 'weknora', requestTimeoutMs: 5000,
    },
    management,
    requestApproval: async () => 'allowed-once',
    sessionLookup(agentId) {
      return agentId === 'agent-1' ? { header: { cwd } } : undefined
    },
    ...overrides,
  }
  return {
    calls, runtime, fetchImpl,
    setHandler(fn) { handler = fn },
    get definitions() { return createManagementTools(runtime, { fetchImpl }) },
  }
}

test('listing stays available when management is off and writes remain gated', () => {
  const disabled = fixture({ management: { enabled: false } })
  assert.deepEqual(disabled.definitions.map(t => t.name), ['weknora_list_documents'])
  assert.deepEqual(createManagementTools({ ...disabled.runtime, management: undefined }).map(t => t.name), ['weknora_list_documents'])

  const enabled = fixture()
  const definitions = enabled.definitions
  assert.deepEqual(definitions.map((item) => item.name), [
    'weknora_create_knowledge_base', 'weknora_list_documents', 'weknora_upload_document',
  ])
  assert.equal(JSON.stringify(definitions).includes('host-only-secret'), false)
  assert.equal(tools(definitions).weknora_create_knowledge_base.isConcurrencySafe(), false)
  assert.equal(tools(definitions).weknora_list_documents.isConcurrencySafe(), true)
  assert.equal(tools(definitions).weknora_upload_document.isConcurrencySafe(), false)
  for (const definition of definitions) {
    assert.equal(definition.parameters.additionalProperties, false)
    assert.equal(definition.output.schema.type, 'object')
    assert.equal(typeof definition.output.render, 'function')
    assert.match(definition.description, /when knowledge-base management is disabled in DSH settings|Use only when the user asks|Use only when the user explicitly asks|Read-only/)
  }
  assert.equal(definitions.some((item) => /delete|update/i.test(item.name)), false)
})

test('applyManagementTools registers definitions and disposes them through the host effect', () => {
  const enabled = fixture()
  const registered = []
  const disposers = []
  const ctx = {
    effect(fn, label) {
      assert.match(label, /^dsh-weknora-ui: weknora_/)
      disposers.push(fn())
    },
    tools: { register(definition) { registered.push(definition.name); return () => registered.splice(registered.indexOf(definition.name), 1) } },
  }
  const names = applyManagementTools(ctx, enabled.runtime)
  assert.deepEqual(names, registered)
  assert.equal(registered.length, 3)
  for (const dispose of disposers) dispose()
  assert.deepEqual(registered, [])
  assert.deepEqual(applyManagementTools(ctx, fixture({ management: { enabled: false } }).runtime), ['weknora_list_documents'])
})

test('create_knowledge_base creates a document knowledge base and returns only an allowlisted projection', async () => {
  const { definitions, calls, fetchImpl, setHandler } = fixture()
  setHandler(async () => json({ success: true, data: {
    id: 'kb-new', name: 'Team knowledge', type: 'document', description: 'Shared notes',
    created_at: '2026-12-27T00:00:00Z', tenant_id: 'must-not-leak', creator_id: 'private-user',
  } }))
  const tool = tools(definitions).weknora_create_knowledge_base
  const result = await tool.execute({ name: '  Team knowledge  ', description: '  Shared notes  ' }, exec)
  assert.equal(calls.length, 1)
  const { url, init } = calls[0]
  assert.equal(url, 'http://weknora.test/api/v1/knowledge-bases')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers['X-API-Key'], 'host-only-secret')
  assert.equal(init.headers['X-Tenant-ID'], 'tenant-7')
  assert.equal(init.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(init.body), { name: 'Team knowledge', type: 'document', description: 'Shared notes' })
  assert.deepEqual(result.knowledgeBase, {
    id: 'kb-new', name: 'Team knowledge', type: 'document', description: 'Shared notes', createdAt: '2026-12-27T00:00:00Z',
  })
  assert.match(result.rendered, /已创建 WeKnora 知识库「Team knowledge」/)
  assert.match(result.rendered, /knowledgeBaseId: kb-new/)
  assert.match(result.rendered, /weknora_upload_document/)
  assert.equal(JSON.stringify(result).includes('must-not-leak'), false)
  assert.equal(tool.output.render({}, result)[0].text, result.rendered)
  assert.equal(fetchImpl instanceof Function, true)
})

test('create_knowledge_base validates names and descriptions before any request', async () => {
  const { definitions, calls } = fixture()
  const tool = tools(definitions).weknora_create_knowledge_base
  for (const args of [null, {}, { name: 7 }, { name: '   ' }, { name: 'x'.repeat(121) }, { name: 'bad\nname' }, { name: 'ok', description: 7 }, { name: 'ok', description: 'x'.repeat(501) }, { name: 'ok', description: 'bad\u0007name' }]) {
    await assert.rejects(tool.execute(args, exec), /invalid_(name|description)/)
  }
  assert.equal(calls.length, 0)
})

test('list_documents passes filters, projects rows and flags asynchronous parsing', async () => {
  const { definitions, calls, fetchImpl, setHandler } = fixture()
  setHandler(async () => json({
    success: true, total: 5, page: 2, page_size: 2,
    data: [
      {
        id: 'doc-1', knowledge_base_id: 'kb-a', title: '发布规范', file_name: 'release.md', file_type: 'md', file_size: 1200,
        parse_status: 'completed', pending_subtasks_count: 0, summary_status: 'completed', enable_status: 'enabled',
        type: 'file', source: 'upload', created_at: '2026-12-27T00:00:00Z', updated_at: '2026-12-27T00:01:00Z',
        tenant_id: 'must-not-leak', file_hash: 'private-hash', metadata: { private: true },
      },
      {
        id: 'doc-2', knowledge_base_id: 'kb-a', title: '仍在解析', file_name: 'slow.pdf',
        parse_status: 'finalizing', pending_subtasks_count: 2, error_message: '  still   running  ',
      },
    ],
  }))
  const tool = tools(definitions).weknora_list_documents
  const result = await tool.execute({ knowledgeBaseId: ' kb-a ', page: 2, pageSize: 2, keyword: ' 发布 ', parseStatus: 'completed' }, exec)
  assert.equal(calls.length, 1)
  const url = new URL(calls[0].url)
  assert.equal(url.pathname, '/api/v1/knowledge-bases/kb-a/knowledge')
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(url.searchParams.get('page_size'), '2')
  assert.equal(url.searchParams.get('keyword'), '发布')
  assert.equal(url.searchParams.get('parse_status'), 'completed')
  assert.equal(calls[0].init.method, 'GET')
  assert.equal(calls[0].init.headers['X-API-Key'], 'host-only-secret')
  assert.equal(result.total, 5)
  assert.equal(result.page, 2)
  assert.equal(result.pageSize, 2)
  assert.equal(result.hasMore, true)
  assert.equal(result.documents.length, 2)
  assert.equal(result.documents[0].knowledgeBaseId, 'kb-a')
  assert.equal(result.documents[0].parseStatus, 'completed')
  assert.equal(result.documents[0].fileSize, 1200)
  assert.equal(result.documents[1].pendingSubtasksCount, 2)
  assert.equal(result.documents[1].errorMessage, 'still running')
  assert.match(result.rendered, /本页 2 条，总计 5 条/)
  assert.match(result.rendered, /weknora_list_documents/)
  assert.match(result.rendered, /还有更多文档/)
  const serialized = JSON.stringify(result)
  for (const secret of ['must-not-leak', 'private-hash', 'private']) assert.equal(serialized.includes(secret), false)
  assert.equal(projectDocument({ id: 'x', knowledge_base_id: 'kb-a', pending_subtasks_count: -1 }).pendingSubtasksCount, 0)
  assert.equal(projectDocument({ title: 'missing id' }), null)
  assert.equal(fetchImpl instanceof Function, true)
})

test('list_documents rejects malformed arguments without calling WeKnora', async () => {
  const { definitions, calls } = fixture()
  const tool = tools(definitions).weknora_list_documents
  const invalid = [
    null, {}, { knowledgeBaseId: '' }, { knowledgeBaseId: 'bad\nid' }, { knowledgeBaseId: 'x'.repeat(129) },
    { knowledgeBaseId: 'kb-a', page: 0 }, { knowledgeBaseId: 'kb-a', page: 10001 }, { knowledgeBaseId: 'kb-a', page: 1.5 },
    { knowledgeBaseId: 'kb-a', pageSize: 0 }, { knowledgeBaseId: 'kb-a', pageSize: 101 },
    { knowledgeBaseId: 'kb-a', keyword: ' ' }, { knowledgeBaseId: 'kb-a', keyword: 'x'.repeat(129) }, { knowledgeBaseId: 'kb-a', keyword: 'a\u0000b' },
    { knowledgeBaseId: 'kb-a', parseStatus: 'unknown' },
  ]
  for (const args of invalid) await assert.rejects(tool.execute(args, exec), /invalid_/)
  assert.equal(calls.length, 0)
})

test('upload_document sends only workspace bytes as multipart and reports asynchronous status', async (t) => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'weknora-upload-'))
  t.after(() => rm(workspace, { recursive: true, force: true }))
  await mkdir(path.join(workspace, 'docs'))
  const bytes = Buffer.from('# Release\n\nRun all tests.\n', 'utf8')
  await writeFile(path.join(workspace, 'docs', 'release.md'), bytes)
  const { definitions, calls, fetchImpl, setHandler } = fixture({ cwd: workspace })
  let uploaded
  setHandler(async (_url, init) => {
    assert.equal(init.body instanceof FormData, true)
    uploaded = init.body.get('file')
    return json({ success: true, data: {
      id: 'doc-42', knowledge_base_id: 'kb-a', title: 'release.md', file_name: 'release.md', file_type: 'md',
      file_size: bytes.length, parse_status: 'pending', pending_subtasks_count: 1, tenant_id: 'must-not-leak',
    } })
  })
  const tool = tools(definitions).weknora_upload_document
  const result = await tool.execute({ knowledgeBaseId: 'kb-a', filePath: 'docs/release.md' }, exec)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'http://weknora.test/api/v1/knowledge-bases/kb-a/knowledge/file')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers['X-API-Key'], 'host-only-secret')
  assert.equal(calls[0].init.headers['X-Tenant-ID'], 'tenant-7')
  assert.equal('Content-Type' in calls[0].init.headers, false, 'multipart boundary is supplied by FormData')
  assert.equal(uploaded.name, 'release.md')
  assert.equal(await uploaded.text(), bytes.toString('utf8'))
  assert.equal(result.ok, true)
  assert.equal(result.uploadedBytes, bytes.length)
  assert.equal(result.document.id, 'doc-42')
  assert.equal(result.document.parseStatus, 'pending')
  assert.match(result.rendered, /已上传文件「release.md」/)
  assert.match(result.rendered, /异步解析队列/)
  assert.match(result.rendered, /weknora_list_documents/)
  assert.equal(JSON.stringify(result).includes('must-not-leak'), false)
  assert.equal(fetchImpl instanceof Function, true)
})

test('workspace file resolution rejects escapes, directories, empty files and oversized files', async (t) => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'weknora-scope-'))
  const outside = await mkdtemp(path.join(os.tmpdir(), 'weknora-outside-'))
  t.after(() => rm(workspace, { recursive: true, force: true }))
  t.after(() => rm(outside, { recursive: true, force: true }))
  await writeFile(path.join(workspace, 'ok.txt'), 'ok')
  await writeFile(path.join(workspace, 'empty.txt'), '')
  await mkdir(path.join(workspace, 'folder'))
  await writeFile(path.join(outside, 'secret.txt'), 'secret')
  const { runtime } = fixture({ cwd: workspace })

  const good = await resolveWorkspaceFile(runtime, 'agent-1', 'ok.txt')
  assert.equal(good.fileName, 'ok.txt')
  assert.equal(good.size, 2)
  const absoluteInside = await resolveWorkspaceFile(runtime, 'agent-1', path.join(workspace, 'ok.txt'))
  assert.equal(absoluteInside.realCandidate, good.realCandidate)

  for (const [agentId, filePath, code] of [
    ['agent-1', '../escape.txt', 'file_not_in_workspace'],
    ['agent-1', path.join(outside, 'secret.txt'), 'file_not_in_workspace'],
    ['agent-1', 'missing.txt', 'file_not_found'],
    ['agent-1', 'folder', 'not_a_file'],
    ['agent-1', 'empty.txt', 'empty_file'],
    ['agent-1', '', 'invalid_file_path'],
    ['agent-1', 'bad\u0000.txt', 'invalid_file_path'],
    ['agent-unknown', 'ok.txt', 'workspace_unavailable'],
  ]) {
    await assert.rejects(resolveWorkspaceFile(runtime, agentId, filePath), { message: code }, `${agentId}:${filePath}`)
  }

  const symlinkEscape = path.join(workspace, 'link.txt')
  await assert.rejects(resolveWorkspaceFile(runtime, 'agent-1', 'link.txt', {
    realpath: async (value) => value === path.join(workspace, 'link.txt') ? path.join(outside, 'secret.txt') : value,
    stat: async () => ({ isFile: () => true, size: 10 }),
  }), { message: 'file_not_in_workspace' })

  await assert.rejects(resolveWorkspaceFile(runtime, 'agent-1', 'ok.txt', {
    stat: async () => ({ isFile: () => true, size: MAX_UPLOAD_BYTES + 1 }),
  }), { message: 'file_too_large' })
})

test('upload_document rejects a file changed during read and exposes stable upstream errors', async (t) => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'weknora-upload-errors-'))
  t.after(() => rm(workspace, { recursive: true, force: true }))
  await writeFile(path.join(workspace, 'report.txt'), 'original')
  const changed = fixture({ cwd: workspace })
  const changedTools = createManagementTools(changed.runtime, {
    fetchImpl: changed.fetchImpl, readFile: async () => Buffer.from('short'),
  })
  await assert.rejects(tools(changedTools).weknora_upload_document.execute({ knowledgeBaseId: 'kb-a', filePath: 'report.txt' }, exec), /file_changed_during_read/)
  assert.equal(changed.calls.length, 0)

  const failing = fixture({ cwd: workspace })
  const upload = tools(failing.definitions).weknora_upload_document
  failing.setHandler(async () => json({ success: false, error: 'private upstream detail and host-only-secret' }, 403))
  await assert.rejects(upload.execute({ knowledgeBaseId: 'kb-a', filePath: 'report.txt' }, exec), (error) => {
    assert.equal(error.message, 'weknora_upload_document: forbidden')
    assert.equal(JSON.stringify(error).includes('private upstream detail'), false)
    return true
  })
  failing.setHandler(async () => json({ success: false }, 409))
  await assert.rejects(upload.execute({ knowledgeBaseId: 'kb-a', filePath: 'report.txt' }, exec), /weknora_upload_document: conflict/)
  failing.setHandler(async () => new Response('<html>private</html>', { status: 200 }))
  await assert.rejects(upload.execute({ knowledgeBaseId: 'kb-a', filePath: 'report.txt' }, exec), /weknora_upload_document: invalid_response/)
})

test('management requests map failures to stable codes without reflecting response bodies', async () => {
  const { definitions, setHandler } = fixture()
  const create = tools(definitions).weknora_create_knowledge_base
  for (const [status, code] of [[400, 'invalid_request'], [401, 'unauthorized'], [403, 'forbidden'], [404, 'not_found'], [409, 'conflict'], [413, 'file_too_large'], [500, 'upstream_error']]) {
    setHandler(async () => json({ success: false, error: 'private upstream detail' }, status))
    await assert.rejects(create.execute({ name: 'KB' }, exec), (error) => error.message === code && !error.message.includes('private'))
  }
  setHandler(async () => new Response('not json', { status: 200 }))
  await assert.rejects(create.execute({ name: 'KB' }, exec), /invalid_response/)
  setHandler(async () => { throw new TypeError('network private detail') })
  await assert.rejects(create.execute({ name: 'KB' }, exec), /unreachable/)
  setHandler(async () => { throw new DOMException('private', 'TimeoutError') })
  await assert.rejects(create.execute({ name: 'KB' }, exec), /timeout/)
  setHandler(async () => { throw new DOMException('private', 'AbortError') })
  await assert.rejects(create.execute({ name: 'KB' }, exec), /cancelled/)
})

test('createRetrievalRuntime enables management by default, honors opt-out, and checks managed-key grants', () => {
  const gateway = resolveConfig(undefined)
  const raw = { enabled: true, apiKey: 'manual-secret-key', management: { enabled: true } }
  const manual = createRetrievalRuntime(raw, gateway)
  assert.equal(manual.management.requested, true)
  assert.equal(manual.management.enabled, true)
  assert.equal(manual.management.needsAuthorization, false)
  assert.deepEqual(manual.tools, ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases', 'weknora_list_documents'])

  const defaultRuntime = createRetrievalRuntime({ enabled: true, apiKey: 'manual-secret-key' }, gateway)
  assert.equal(defaultRuntime.management.enabled, true)
  assert.equal(defaultRuntime.management.requested, true)
  const optedOut = createRetrievalRuntime({ enabled: true, apiKey: 'manual-secret-key', management: { enabled: false } }, gateway)
  assert.equal(optedOut.management.enabled, false)
  assert.equal(optedOut.management.requested, false)

  const managed = (capabilities) => ({ keyId: '12', capabilities })
  const unauthorized = createRetrievalRuntime({ ...raw, managed: managed(['retrieve']) }, gateway)
  assert.equal(unauthorized.management.requested, true)
  assert.equal(unauthorized.management.enabled, false)
  assert.equal(unauthorized.management.needsAuthorization, true)
  assert.equal(unauthorized.management.needsDowngrade, false)

  const granted = createRetrievalRuntime({ ...raw, managed: managed(['retrieve', 'ingest', 'manage_kbs', 'full_access']) }, gateway)
  assert.equal(granted.management.enabled, true)
  assert.deepEqual(granted.management.managedCapabilities, ['retrieve', 'ingest', 'manage_kbs'])
  assert.equal(granted.management.needsAuthorization, false)

  const downgrade = createRetrievalRuntime({ enabled: true, apiKey: 'manual-secret-key', management: { enabled: false }, managed: managed(['retrieve', 'ingest', 'manage_kbs']) }, gateway)
  assert.equal(downgrade.management.enabled, false)
  assert.equal(downgrade.management.needsDowngrade, true)

  for (const management of ['yes', [], { enabled: 'yes' }]) {
    const invalid = createRetrievalRuntime({ enabled: true, apiKey: 'manual-secret-key', management }, gateway)
    assert.equal(invalid.status, 'misconfigured')
    assert.equal(invalid.reason, 'invalid_management')
    assert.deepEqual(invalid.tools, [])
  }
})

test('apply registers management tools by default and omits them when explicitly disabled', () => {
  const run = (management) => {
    const registered = []
    const disposers = []
    const ctx = {
      logger: { info() {}, warn() {}, error() {} },
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
      },
      tools: { register(definition) { registered.push(definition.name); return () => {} } },
      webServer: { register() { return () => {} } },
    }
    apply(ctx, {
      upstream: 'http://127.0.0.1:1', proxyHost: '127.0.0.1', proxyPort: 0,
      retrieval: { enabled: true, apiKey: 'manual-secret-key', ...(management === undefined ? {} : { management: { enabled: management } }) },
    })
    for (const dispose of disposers.reverse()) dispose()
    return registered
  }
  const readOnly = ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases', 'weknora_list_documents']
  const withManagement = [
    'weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases',
    'weknora_create_knowledge_base', 'weknora_list_documents', 'weknora_upload_document',
  ]
  assert.deepEqual(run(undefined), withManagement)
  assert.deepEqual(run(true), [
    'weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases',
    'weknora_create_knowledge_base', 'weknora_list_documents', 'weknora_upload_document',
  ])
  assert.deepEqual(run(false), readOnly)
})

test('full-control runtime requires explicit opt-in and the expected managed-key grant', () => {
  const gateway = resolveConfig(undefined)
  const base = { enabled: true, apiKey: 'manual-secret-key' }
  const manual = createRetrievalRuntime({ ...base, control: { enabled: true } }, gateway)
  assert.deepEqual(manual.control, {
    requested: true, enabled: true, managedCredential: false, managedFullAccess: false,
    needsAuthorization: false, needsDowngrade: false,
  })
  assert.equal(manual.management.enabled, true, 'enabling control does not turn off the default management surface')
  const defaultRuntime = createRetrievalRuntime(base, gateway)
  assert.equal(defaultRuntime.control.enabled, false)
  assert.equal(defaultRuntime.control.requested, false)

  const managed = (fullAccess = false) => ({ keyId: '12', fullAccess, capabilities: ['retrieve'] })
  const unauthorized = createRetrievalRuntime({ ...base, control: { enabled: true }, managed: managed() }, gateway)
  assert.equal(unauthorized.control.enabled, false)
  assert.equal(unauthorized.control.needsAuthorization, true)
  const granted = createRetrievalRuntime({ ...base, control: { enabled: true }, managed: managed(true) }, gateway)
  assert.equal(granted.control.enabled, true)
  assert.equal(granted.control.managedFullAccess, true)
  assert.equal(granted.control.needsAuthorization, false)
  const downgrade = createRetrievalRuntime({ ...base, managed: managed(true) }, gateway)
  assert.equal(downgrade.control.enabled, false)
  assert.equal(downgrade.control.needsDowngrade, true)

  for (const control of ['yes', [], { enabled: 'yes' }]) {
    const invalid = createRetrievalRuntime({ ...base, control }, gateway)
    assert.equal(invalid.status, 'misconfigured')
    assert.equal(invalid.reason, 'invalid_control')
    assert.deepEqual(invalid.tools, [])
  }
})

test('apply adds the generic workspace tool only with full control, together with management', () => {
  const run = (control) => {
    const registered = []
    const disposers = []
    const ctx = {
      logger: { info() {}, warn() {}, error() {} },
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
      },
      tools: { register(definition) { registered.push(definition.name); return () => {} } },
      webServer: { register() { return () => {} } },
    }
    apply(ctx, {
      upstream: 'http://127.0.0.1:1', proxyHost: '127.0.0.1', proxyPort: 0,
      retrieval: {
        enabled: true, apiKey: 'manual-secret-key',
        ...(control === undefined ? {} : { control: { enabled: control } }),
      },
    })
    for (const dispose of disposers.reverse()) dispose()
    return registered
  }
  const base = ['weknora_search', 'weknora_read_document', 'weknora_list_knowledge_bases']
  const management = ['weknora_create_knowledge_base', 'weknora_list_documents', 'weknora_upload_document']
  assert.deepEqual(run(undefined), [...base, ...management])
  assert.deepEqual(run(false), [...base, ...management])
  assert.deepEqual(run(true), [...base, ...management, 'weknora_workspace_api'])
})
