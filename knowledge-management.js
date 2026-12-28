/**
 * Document listing and enablement-gated knowledge-base writes.
 *
 * Listing needs retrieve. Creation needs manage_kbs and uploads need ingest.
 * Both writes require a fresh approval through DSH.
 * Deliberately no update/delete operations are exposed here.
 */
import path from 'node:path'
import { agentSession, approve, checkTarget } from './knowledge-access.js'
import { readFile as fsReadFile, realpath as fsRealpath, stat as fsStat } from 'node:fs/promises'

export const MANAGEMENT_TOOL_SUFFIXES = Object.freeze(['create_knowledge_base', 'upload_document'])
export const MANAGEMENT_CAPABILITIES = Object.freeze(['retrieve', 'ingest', 'manage_kbs'])
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024
const CONTROL = /[\u0000-\u001F\u007F]/
const OUTPUT = { type: 'object', additionalProperties: true }
const PARSE_STATUSES = Object.freeze(['pending', 'processing', 'finalizing', 'completed', 'failed', 'deleting', 'cancelled'])
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const chars = (value) => Array.from(value)
const text = (value, max) => typeof value === 'string' ? chars(value).slice(0, max).join('') : ''

export class ManagementError extends Error {
  constructor(code, status = 0) {
    super(code)
    this.name = 'ManagementError'
    this.code = code
    this.status = status
  }
}

export const managementErrorCode = (error) => error instanceof ManagementError
  ? error.code
  : error?.name === 'TimeoutError' ? 'timeout'
    : error?.name === 'AbortError' ? 'cancelled' : 'request_failed'

function requestUrl(runtime, resource, query) {
  const base = String(runtime.config.baseUrl).replace(/\/+$/, '')
  const url = new URL(`${base}/${resource}`)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value))
    }
  }
  return url
}

function authHeaders(runtime) {
  return {
    Accept: 'application/json',
    'X-API-Key': runtime.config.apiKey,
    ...(runtime.config.tenantId ? { 'X-Tenant-ID': String(runtime.config.tenantId) } : {}),
  }
}

function timeoutSignal(runtime, signal) {
  const ms = Math.max(100, Math.min(120000, Number.isInteger(runtime.config.requestTimeoutMs) ? runtime.config.requestTimeoutMs : 30000))
  const timeout = AbortSignal.timeout(ms)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

function statusError(status) {
  if (status === 400 || status === 422) return new ManagementError('invalid_request', status)
  if (status === 401) return new ManagementError('unauthorized', status)
  if (status === 403) return new ManagementError('forbidden', status)
  if (status === 404) return new ManagementError('not_found', status)
  if (status === 409) return new ManagementError('conflict', status)
  if (status === 413) return new ManagementError('file_too_large', status)
  return new ManagementError('upstream_error', status)
}

async function requestJson(runtime, resource, { method = 'GET', query, body, signal, fetchImpl = fetch } = {}) {
  let response
  try {
    response = await fetchImpl(requestUrl(runtime, resource, query), {
      method,
      headers: { ...authHeaders(runtime), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: timeoutSignal(runtime, signal),
    })
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new ManagementError('timeout')
    if (error?.name === 'AbortError') throw new ManagementError('cancelled')
    throw new ManagementError('unreachable')
  }
  const raw = await response.text().catch(() => '')
  if (!response.ok) throw statusError(response.status)
  let data
  try { data = raw ? JSON.parse(raw) : null } catch { throw new ManagementError('invalid_response', response.status) }
  if (!isRecord(data) || data.success === false) throw new ManagementError('invalid_response', response.status)
  return data
}

/** Small, allowlisted projection. Never returns raw file paths, hashes, tenant ids, or metadata. */
export function projectDocument(row, fallbackBaseId = '') {
  if (!isRecord(row)) return null
  const id = text(row.id, 128)
  if (!id) return null
  const pending = Number.isInteger(row.pending_subtasks_count) && row.pending_subtasks_count > 0 ? row.pending_subtasks_count : 0
  const error = text(row.error_message, 300).replace(/\s+/g, ' ').trim()
  return {
    id,
    knowledgeBaseId: text(row.knowledge_base_id, 128) || fallbackBaseId,
    title: text(row.title, 300),
    fileName: text(row.file_name, 300),
    fileType: text(row.file_type, 32),
    fileSize: Number.isFinite(row.file_size) && row.file_size >= 0 ? Math.trunc(row.file_size) : null,
    parseStatus: text(row.parse_status, 32),
    pendingSubtasksCount: pending,
    summaryStatus: text(row.summary_status, 32),
    enableStatus: text(row.enable_status, 32),
    ...(error ? { errorMessage: error } : {}),
    ...(typeof row.stall_state === 'string' && row.stall_state ? { stallState: text(row.stall_state, 24) } : {}),
    type: text(row.type, 32),
    source: text(row.source, 100),
    createdAt: text(row.created_at, 40),
    updatedAt: text(row.updated_at, 40),
    ...(typeof row.processed_at === 'string' && row.processed_at ? { processedAt: text(row.processed_at, 40) } : {}),
    ...(typeof row.last_activity_at === 'string' && row.last_activity_at ? { lastActivityAt: text(row.last_activity_at, 40) } : {}),
  }
}

function parseSuccessStatus(doc, listName) {
  if (doc.parseStatus === 'completed') return '解析完成，可被统一知识检索发现。'
  if (doc.parseStatus === 'failed') return '解析失败；请查看 errorMessage 并修正文件后重试。'
  if (doc.parseStatus === 'deleting' || doc.parseStatus === 'cancelled') return '该文档当前不可用于检索。'
  if (doc.parseStatus === 'finalizing') return `主体解析已完成，仍有 ${doc.pendingSubtasksCount} 个增强子任务；稍后可用 ${listName} 复查。`
  return `文档已进入异步解析队列；稍后用 ${listName} 查看 parseStatus。`
}

function validId(value, code) {
  if (typeof value !== 'string') throw new Error(code)
  const id = value.trim()
  if (!id || id === '.' || id === '..' || id.length > 128 || CONTROL.test(id)) throw new Error(code)
  return id
}

function normalisedDocument(row, fallbackBaseId) {
  const doc = projectDocument(row, fallbackBaseId)
  if (!doc || !doc.id) throw new Error('invalid_document_response')
  return doc
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate)
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)
}

/** Resolve a regular file only when its real path stays inside the executing agent's workspace. */
export async function resolveWorkspaceFile(runtime, agentId, filePath, deps = {}) {
  if (typeof filePath !== 'string') throw new Error('invalid_file_path')
  const requested = filePath.trim()
  if (!requested || requested.length > 4000 || requested.includes('\u0000')) throw new Error('invalid_file_path')
  let session
  try { session = agentId ? runtime?.sessionLookup?.(agentId) : undefined } catch { session = undefined }
  const cwd = typeof session?.header?.cwd === 'string' ? session.header.cwd : ''
  if (!cwd || !path.isAbsolute(cwd)) throw new Error('workspace_unavailable')
  const workspace = path.resolve(cwd)
  const candidate = path.resolve(workspace, requested)
  if (!inside(workspace, candidate)) throw new Error('file_not_in_workspace')
  const realWorkspace = await (deps.realpath ?? fsRealpath)(workspace).catch(() => { throw new Error('workspace_unavailable') })
  let realCandidate
  try { realCandidate = await (deps.realpath ?? fsRealpath)(candidate) } catch { throw new Error('file_not_found') }
  if (!inside(realWorkspace, realCandidate)) throw new Error('file_not_in_workspace')
  let info
  try { info = await (deps.stat ?? fsStat)(realCandidate) } catch { throw new Error('file_not_found') }
  if (!info?.isFile?.()) throw new Error('not_a_file')
  if (!Number.isFinite(info.size) || info.size <= 0) throw new Error('empty_file')
  if (info.size > MAX_UPLOAD_BYTES) throw new Error('file_too_large')
  return { realCandidate, realWorkspace, fileName: path.basename(realCandidate), size: info.size }
}

/** Document listing is read-only. Only creation and upload require management. */
export function createManagementTools(runtime, deps = {}) {
  const writes = runtime?.management?.enabled === true || runtime?.control?.enabled === true
  const config = runtime.config
  const prefix = config.toolPrefix
  const createName = `${prefix}_create_knowledge_base`
  const listName = `${prefix}_list_documents`
  const uploadName = `${prefix}_upload_document`
  const fetchImpl = deps.fetchImpl ?? fetch
  const timeoutMs = Math.max(100, Math.min(120000, Number.isInteger(config.requestTimeoutMs) ? config.requestTimeoutMs : 30000))
  const rendered = (lines) => [{ type: 'text', text: lines.join('\n') }]

  const createKnowledgeBase = {
    name: createName,
    description: 'Create a document knowledge base in WeKnora when the user asks for a new repository of team knowledge. This is a privileged write action and is unavailable when knowledge-base management is disabled in DSH settings. Requires an unrestricted knowledge scope, one-time host approval and an API key with manage_kbs and retrieve. Returns the new knowledgeBaseId; use it with list_documents and upload_document. No model call or automatic memory write happens.',
    timeoutMs,
    isConcurrencySafe: () => false,
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        name: { type: 'string', description: 'New knowledge-base name (1–120 characters).' },
        description: { type: 'string', description: 'Optional purpose/contents note (up to 500 characters).' },
      },
      required: ['name'],
    },
    output: { schema: OUTPUT, render: (_args, value) => rendered([value.rendered]) },
    async execute(args = {}, exec = {}) {
      if (!isRecord(args) || typeof args.name !== 'string') throw new Error('invalid_name')
      const name = args.name.trim()
      if (!name || chars(name).length > 120 || CONTROL.test(name)) throw new Error('invalid_name')
      let description
      if (args.description !== undefined) {
        if (typeof args.description !== 'string') throw new Error('invalid_description')
        description = args.description.trim()
        if (chars(description).length > 500 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(description)) throw new Error('invalid_description')
      }
      checkTarget(runtime, exec)
      await approve(runtime, exec, createName, '在当前 WeKnora 工作区新建共享知识库「' + name + '」。仅批准本次创建。')
      const payload = await requestJson(runtime, 'knowledge-bases', {
        method: 'POST', body: { name, type: 'document', ...(description ? { description } : {}) }, signal: exec.signal, fetchImpl,
      })
      if (!isRecord(payload.data)) throw new ManagementError('invalid_response')
      const id = text(payload.data.id, 128)
      if (!id) throw new ManagementError('invalid_response')
      const knowledgeBase = {
        id, name: text(payload.data.name, 120) || name, type: text(payload.data.type, 32) || 'document',
        description: text(payload.data.description, 500),
        createdAt: text(payload.data.created_at, 40),
      }
      return {
        ok: true, knowledgeBase,
        rendered: [
          `已创建 WeKnora 知识库「${knowledgeBase.name}」。`,
          `knowledgeBaseId: ${knowledgeBase.id}`,
          `类型: ${knowledgeBase.type}`,
          `下一步：可调用 ${listName} 查看文档，或用 ${uploadName} 上传当前工作区文件（文档异步解析，上传后复查 parseStatus）。`,
        ].join('\n'),
      }
    },
  }

  const listDocuments = {
    name: listName,
    description: `List documents and their parsing status in a WeKnora knowledge base. Use after creating a knowledge base or uploading a file to check progress, or to browse existing documents by keyword. Completed documents can be found by ${prefix}_search; use ${prefix}_read_document for their content. Read-only.`,
    timeoutMs,
    isConcurrencySafe: () => true,
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        knowledgeBaseId: { type: 'string', description: 'Knowledge base id returned by create_knowledge_base or list_knowledge_bases.' },
        page: { type: 'integer', minimum: 1, maximum: 10000, description: 'Page number, default 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Documents per page, default 20.' },
        keyword: { type: 'string', description: 'Optional case-insensitive filename/title keyword (up to 128 characters).' },
        parseStatus: { type: 'string', enum: PARSE_STATUSES, description: 'Optional parsing-status filter.' },
      },
      required: ['knowledgeBaseId'],
    },
    output: { schema: OUTPUT, render: (_args, value) => rendered([value.rendered]) },
    async execute(args = {}, exec = {}) {
      if (!isRecord(args)) throw new Error('invalid_arguments')
      const knowledgeBaseId = validId(args.knowledgeBaseId, 'invalid_knowledgeBaseId')
      const page = args.page === undefined ? 1 : args.page
      const pageSize = args.pageSize === undefined ? 20 : args.pageSize
      if (!Number.isInteger(page) || page < 1 || page > 10000) throw new Error('invalid_page')
      if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new Error('invalid_pageSize')
      let keyword
      if (args.keyword !== undefined) {
        if (typeof args.keyword !== 'string') throw new Error('invalid_keyword')
        keyword = args.keyword.trim()
        if (!keyword || chars(keyword).length > 128 || /[\u0000-\u001F\u007F]/.test(keyword)) throw new Error('invalid_keyword')
      }
      let parseStatus
      if (args.parseStatus !== undefined) {
        if (typeof args.parseStatus !== 'string' || !PARSE_STATUSES.includes(args.parseStatus)) throw new Error('invalid_parseStatus')
        parseStatus = args.parseStatus
      }
      checkTarget(runtime, exec, knowledgeBaseId)
      const resource = `knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/knowledge`
      const payload = await requestJson(runtime, resource, {
        query: { page, page_size: pageSize, ...(keyword ? { keyword } : {}), ...(parseStatus ? { parse_status: parseStatus } : {}) },
        signal: exec.signal, fetchImpl,
      })
      if (!Array.isArray(payload.data)) throw new ManagementError('invalid_response')
      const documents = payload.data.filter(row => !row?.knowledge_base_id || row.knowledge_base_id === knowledgeBaseId).map((row) => projectDocument(row, knowledgeBaseId)).filter(Boolean)
      const total = Number.isInteger(payload.total) && payload.total >= 0 ? payload.total : documents.length
      const returnedPage = Number.isInteger(payload.page) && payload.page >= 1 ? payload.page : page
      const returnedSize = Number.isInteger(payload.page_size) && payload.page_size >= 1 ? payload.page_size : pageSize
      const hasMore = returnedPage * returnedSize < total
      const lines = [`知识库 ${knowledgeBaseId} 的文档：本页 ${documents.length} 条，总计 ${total} 条（第 ${returnedPage} 页，每页 ${returnedSize} 条）。`]
      for (const doc of documents) {
        lines.push(`- ${doc.title || doc.fileName || doc.id} · knowledgeId ${doc.id} · 解析 ${doc.parseStatus || 'unknown'}${doc.pendingSubtasksCount ? `（${doc.pendingSubtasksCount} 个增强子任务待完成）` : ''}${doc.errorMessage ? ` · 错误：${doc.errorMessage}` : ''}`)
      }
      if (documents.length === 0) lines.push('没有符合条件的文档。')
      lines.push(hasMore ? `还有更多文档；可用 page ${returnedPage + 1} 继续查看。` : '已到最后一页。')
      if (documents.some((doc) => ['pending', 'processing', 'finalizing'].includes(doc.parseStatus))) lines.push(`部分文档仍在异步解析；稍后可再次调用 ${listName}，不要假定刚上传即可检索。`)
      return { ok: true, knowledgeBaseId, total, page: returnedPage, pageSize: returnedSize, hasMore, documents, rendered: lines.join('\n') }
    },
  }

  const uploadDocument = {
    name: uploadName,
    description: `Upload one existing regular file from the current agent workspace into a WeKnora knowledge base. Use only when the user asks to save/share that file as knowledge. The path is resolved relative to the current working directory; absolute paths must also be inside that workspace and symlink escapes are rejected. Maximum 50 MiB. Upload returns before asynchronous parsing finishes: report the returned knowledgeId and parseStatus, and check progress with ${listName}. Does not upload URLs or write arbitrary text.`,
    timeoutMs,
    isConcurrencySafe: () => false,
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        knowledgeBaseId: { type: 'string', description: 'Target knowledge base id.' },
        filePath: { type: 'string', description: 'Path to an existing file inside the current workspace (relative paths recommended).' },
      },
      required: ['knowledgeBaseId', 'filePath'],
    },
    output: { schema: OUTPUT, render: (_args, value) => rendered([value.rendered]) },
    async execute(args = {}, exec = {}) {
      if (!isRecord(args)) throw new Error('invalid_arguments')
      const knowledgeBaseId = validId(args.knowledgeBaseId, 'invalid_knowledgeBaseId')
      checkTarget(runtime, exec, knowledgeBaseId)
      const agentId = agentSession(exec)
      const file = await resolveWorkspaceFile(runtime, agentId, args.filePath, {
        ...(deps.realpath ? { realpath: deps.realpath } : {}), ...(deps.stat ? { stat: deps.stat } : {}),
      })
      await approve(runtime, exec, uploadName,
        `上传 ${path.relative(file.realWorkspace, file.realCandidate)}（${file.size} 字节）到知识库 ${knowledgeBaseId}。文件将由服务端解析，按目标库权限共享。`)
      const checked = await resolveWorkspaceFile(runtime, agentId, args.filePath, deps)
      if (checked.realCandidate !== file.realCandidate || checked.size !== file.size) throw new Error('file_changed_during_read')
      let bytes
      try { bytes = await (deps.readFile ?? fsReadFile)(file.realCandidate) } catch { throw new Error('file_read_failed') }
      if (!(bytes instanceof Uint8Array) || bytes.byteLength !== file.size) throw new Error('file_changed_during_read')
      const form = new FormData()
      form.append('file', new Blob([bytes], { type: 'application/octet-stream' }), file.fileName)
      let response
      try {
        response = await fetchImpl(requestUrl(runtime, `knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/knowledge/file`), {
          method: 'POST', headers: authHeaders(runtime), body: form, redirect: 'error', signal: timeoutSignal(runtime, exec.signal),
        })
      } catch (error) {
        if (error?.name === 'TimeoutError') throw new Error(`${uploadName}: timeout`)
        if (error?.name === 'AbortError') throw new Error(`${uploadName}: cancelled`)
        throw new Error(`${uploadName}: unreachable`)
      }
      let payload
      try { payload = await response.json() } catch { payload = null }
      if (!response.ok) {
        if (response.status === 409) throw new Error(`${uploadName}: conflict (the same file may already exist in this knowledge base)`)
        throw new Error(`${uploadName}: ${statusError(response.status).code}`)
      }
      if (!isRecord(payload) || payload.success === false) throw new Error(`${uploadName}: invalid_response`)
      const document = normalisedDocument(payload.data, knowledgeBaseId)
      return {
        ok: true, knowledgeBaseId, document,
        uploadedBytes: file.size,
        rendered: [
          `已上传文件「${file.fileName}」（${file.size} 字节）到知识库 ${knowledgeBaseId}。`,
          `knowledgeId: ${document.id}`,
          `解析状态: ${document.parseStatus || 'unknown'}`,
          parseSuccessStatus(document, listName),
        ].join('\n'),
      }
    },
  }

  return writes ? [createKnowledgeBase, listDocuments, uploadDocument] : [listDocuments]
}

/** Register listing and any enabled management tools. No prompt hooks, timers, or model calls. */
export function applyManagementTools(ctx, runtime) {
  const definitions = createManagementTools(runtime)
  const names = []
  for (const definition of definitions) {
    try {
      if (typeof ctx.effect === 'function') ctx.effect(() => ctx.tools.register(definition), `dsh-weknora-ui: ${definition.name}`)
      else ctx.tools.register(definition)
      names.push(definition.name)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-weknora-ui: tool ${definition.name} could not register`, error)
    }
  }
  return names
}
