import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { createGateway, resolveConfig } from '../index.js'
import { bindReaderUrl, documentReaderUrl, wikiReaderUrl } from '../source-links.js'
import { createSourceReader } from '../source-reader.js'

const BASE = 'http://127.0.0.1:62080'

function fakeRuntime() {
  const calls = { documents: [], chunks: [], wikis: [], bases: 0 }
  const runtime = {
    configured: true,
    sessionLookup: id => id === 'a' ? { header: { cwd: process.cwd() } } : undefined,
    config: {
      knowledgeBaseIds: ['kb-a'],
      maxChunkChars: 1200,
    },
    client: {
      async listKnowledgeBases() {
        calls.bases++
        return [{ id: 'kb-a' }, { id: 'kb-b' }]
      },
      async getDocument(id) {
        calls.documents.push(id)
        if (id === 'doc-1') {
          return {
            id,
            knowledge_base_id: 'kb-a',
            title: '10-代码规范.md',
            file_name: '10-代码规范.md',
            description: '摘要 <b>不应执行</b>',
            updated_at: '2026-12-26T20:22:38.989069+08:00',
          }
        }
        if (id === 'doc-other') return { id, knowledge_base_id: 'kb-b', title: 'out of scope' }
        const error = new Error('upstream secret detail')
        error.status = 500
        throw error
      },
      async listChunks({ knowledgeId, page, pageSize }) {
        calls.chunks.push({ knowledgeId, page, pageSize })
        if (page === 1) {
          return {
            page: 1,
            pageSize: 2,
            total: 3,
            chunks: [
              { id: 'c2', chunk_index: 1, content: '第二段 <script>alert(1)</script>，含 **重点** 与 `const x = 1`。' },
              { id: 'c1', chunk_index: 0, content: '# 常量定义\n\n- 命名\n- 作用域' },
            ],
          }
        }
        return { page: 2, pageSize: 2, total: 3, chunks: [{ id: 'c3', chunk_index: 2, content: '第三段 [详情](https://example.test/docs?a=1&b=2)' }] }
      },
      async fetchJson(path) {
        calls.wikis.push(path)
        if (path.endsWith('/index')) {
          return {
            knowledge_base_id: 'kb-a',
            title: 'Index',
            slug: 'index',
            page_type: 'index',
            status: 'published',
            version: 4,
            updated_at: '2026-12-27T17:21:34.923039+08:00',
            content: '# Index\n\n- [规则](concept/rules)',
          }
        }
        return {
          knowledge_base_id: 'kb-a',
          title: '团队 <规范>',
          slug: 'concept/rules',
          page_type: 'concept',
          status: 'draft',
          version: 2,
          updated_at: '2026-12-27T17:21:34.923039+08:00',
          summary: '摘要内容',
          content: '# 规则\n\n> 引用\n\n| 列 | 值 |\n| --- | --- |\n| x | <img src=x onerror=alert(1)> |',
        }
      },
    },
  }
  return { runtime, calls }
}

async function invoke(url, runtime, method = 'GET') {
  let status = 0
  const headers = {}
  let body = ''
  const res = {
    writeHead(code, values) {
      status = code
      for (const [key, value] of Object.entries(values || {})) headers[key.toLowerCase()] = value
    },
    setHeader(key, value) { headers[key.toLowerCase()] = value },
    end(data) { if (data !== undefined) body += Buffer.isBuffer(data) ? data.toString('utf8') : String(data) },
  }
  const signed = runtime.configured && url.startsWith(BASE) ? bindReaderUrl(runtime, 'a', url) : url
  const handled = await createSourceReader(runtime)({ url: signed, method, headers: {} }, res)
  return { handled, status, headers, body }
}

test('reader serves the complete original document without SPA login and renders source text inertly', async () => {
  const { runtime, calls } = fakeRuntime()
  const url = documentReaderUrl(BASE, 'kb-a', 'doc-1')
  const page = await invoke(url, runtime)

  assert.equal(page.handled, true)
  assert.equal(page.status, 200)
  assert.match(page.headers['content-type'], /^text\/html; charset=utf-8$/)
  assert.equal(page.headers['cache-control'], 'no-store')
  assert.equal(page.headers['x-content-type-options'], 'nosniff')
  assert.equal(page.headers['referrer-policy'], 'no-referrer')
  assert.match(page.headers['content-security-policy'], /default-src 'none'/)
  assert.doesNotMatch(page.headers['content-security-policy'], /frame-ancestors/)
  assert.equal(page.headers['set-cookie'], undefined)
  assert.equal(new URL(url).searchParams.has('apiKey'), false)

  assert.deepEqual(calls.chunks.map(({ page: number, knowledgeId, pageSize }) => ({ number, knowledgeId, pageSize })), [
    { number: 1, knowledgeId: 'doc-1', pageSize: 100 },
    { number: 2, knowledgeId: 'doc-1', pageSize: 100 },
  ])
  assert.match(page.body, /<title>10-代码规范\.md · WeKnora 原文<\/title>/)
  assert.match(page.body, /免登录 · 只读/)
  assert.match(page.body, /<h1>常量定义<\/h1>/)
  assert.match(page.body, /<strong>重点<\/strong>/)
  assert.match(page.body, /<code>const x = 1<\/code>/)
  assert.match(page.body, /第二段 &lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(page.body, /<script>alert\(1\)<\/script>/)
  assert.doesNotMatch(page.body, /<img src=x/)
  assert.match(page.body, /第三段 .*example\.test/)
  assert.match(page.body, /摘要 &lt;b&gt;不应执行&lt;\/b&gt;/)
  assert.match(page.body, /不是 WeKnora 工作台的登录会话/)
  // The first page was returned out of index order; the reader restores it.
  assert.ok(page.body.indexOf('常量定义') < page.body.indexOf('第二段'))
  assert.ok(page.body.indexOf('第二段') < page.body.indexOf('第三段'))
})

test('reader refuses documents outside the configured scope and never echoes upstream error details', async () => {
  const { runtime, calls } = fakeRuntime()
  const denied = await invoke(documentReaderUrl(BASE, 'kb-a', 'doc-other'), runtime)
  assert.equal(denied.status, 403)
  assert.match(denied.body, /不在当前知识范围内/)
  assert.doesNotMatch(denied.body, /out of scope/)
  assert.equal(calls.chunks.length, 0)

  const outside = await invoke(documentReaderUrl(BASE, 'kb-b', 'doc-other'), runtime)
  assert.equal(outside.status, 403)
  assert.doesNotMatch(outside.body, /out of scope/)

  const failing = await invoke(documentReaderUrl(BASE, 'kb-a', 'doc-missing'), runtime)
  assert.equal(failing.status, 502)
  assert.match(failing.body, /暂时无法连接 WeKnora|无法展示此来源/)
  assert.doesNotMatch(failing.body, /upstream secret detail/)

  const invalid = await invoke('/dsh-weknora/source/document?knowledgeBaseId=kb-a', runtime)
  assert.equal(invalid.status, 400)
  assert.match(invalid.body, /来源地址不完整/)
})

test('reader serves versioned Wiki pages, preserves draft warnings and encodes each slug segment', async () => {
  const { runtime, calls } = fakeRuntime()
  // An empty allowlist inherits the bases visible to the configured key.
  runtime.config.knowledgeBaseIds = []
  const page = await invoke(wikiReaderUrl(BASE, 'kb-a', 'concept/rules 规范'), runtime)
  assert.equal(page.status, 200)
  assert.equal(calls.bases, 1)
  assert.deepEqual(calls.wikis, ['/knowledgebase/kb-a/wiki/pages/concept/rules%20%E8%A7%84%E8%8C%83'])
  assert.match(page.body, /<title>团队 &lt;规范&gt; · WeKnora 原文<\/title>/)
  assert.match(page.body, /项目 Wiki · 页面原文/)
  assert.match(page.body, /草稿（可能尚未定稿）/)
  assert.match(page.body, /版本 v2/)
  assert.match(page.body, /此页面状态为「草稿」/)
  assert.match(page.body, /<h1>规则<\/h1>/)
  assert.match(page.body, /<blockquote><p>引用<\/p><\/blockquote>/)
  assert.match(page.body, /<table><thead>/)
  assert.match(page.body, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.doesNotMatch(page.body, /<img src=x/)

  runtime.config.knowledgeBaseIds = ['kb-a']
  const other = await invoke(wikiReaderUrl(BASE, 'kb-b', 'index'), runtime)
  assert.equal(other.status, 403)
  assert.equal(calls.wikis.length, 1, 'out-of-scope Wiki requests must not reach the upstream API')
})

test('reader is unavailable before configuration and only claims its own namespace', async () => {
  const unconfigured = await invoke(documentReaderUrl(BASE, 'kb-a', 'doc-1'), { configured: false })
  assert.equal(unconfigured.handled, true)
  assert.equal(unconfigured.status, 503)
  assert.match(unconfigured.body, /尚未配置知识检索/)

  let touched = false
  const runtime = { configured: false, client: { getDocument() { touched = true } } }
  const foreign = await invoke('/api/v1/auth/me', runtime)
  assert.equal(foreign.handled, false)
  assert.equal(foreign.status, 0)
  assert.equal(touched, false)

  const wrongMethod = await invoke(documentReaderUrl(BASE, 'kb-a', 'doc-1'), runtime, 'POST')
  assert.equal(wrongMethod.handled, true)
  assert.equal(wrongMethod.status, 405)
  assert.equal(wrongMethod.headers.allow, 'GET, HEAD')
})

test('gateway routes the reader locally and still proxies every other path to WeKnora', async (t) => {
  const hits = []
  const upstream = http.createServer((req, res) => {
    hits.push(req.url)
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('upstream')
  })
  const address = await new Promise((resolve, reject) => {
    upstream.once('error', reject)
    upstream.listen(0, '127.0.0.1', () => resolve(upstream.address()))
  })
  t.after(() => new Promise((resolve) => { upstream.close(resolve); upstream.closeAllConnections?.() }))
  const { runtime } = fakeRuntime()
  const gateway = createGateway({
    ...resolveConfig({ upstream: `http://127.0.0.1:${address.port}`, proxyPort: 0 }),
    handleLocalRequest: createSourceReader(runtime),
  })
  const local = await gateway.listen()
  t.after(() => gateway.close())
  const base = `http://${local.host}:${local.port}`

  const reader = await fetch(bindReaderUrl(runtime, 'a', documentReaderUrl(base, 'kb-a', 'doc-1')))
  assert.equal(reader.status, 200)
  assert.match(await reader.text(), /10-代码规范\.md/)
  assert.deepEqual(hits, [])

  const official = await fetch(`${base}/platform/knowledge-bases/kb-a?tab=wiki`)
  assert.equal(official.status, 200)
  assert.equal(await official.text(), 'upstream')
  assert.deepEqual(hits, ['/platform/knowledge-bases/kb-a?tab=wiki'])
})
