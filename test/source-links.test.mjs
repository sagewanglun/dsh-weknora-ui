import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attachEvidenceLink,
  attachEvidenceReaderLink,
  documentOpenUrl,
  documentReaderUrl,
  gatewayLinkBaseUrl,
  normalizeLinkBaseUrl,
  wikiOpenUrl,
  wikiReaderUrl,
} from '../source-links.js'

test('source link origins accept deployment subpaths and reject unsafe or ambiguous values', () => {
  assert.equal(normalizeLinkBaseUrl(' https://kb.example.test/weknora/ '), 'https://kb.example.test/weknora')
  assert.equal(normalizeLinkBaseUrl('http://127.0.0.1:62080/'), 'http://127.0.0.1:62080')
  assert.equal(normalizeLinkBaseUrl('https://kb.example.test/root///'), 'https://kb.example.test/root')
  for (const value of [
    undefined, null, 42, '', '  ', 'ftp://kb.example.test', 'javascript:alert(1)',
    'https://user:pw@kb.example.test', 'https://kb.example.test/?q=1', 'https://kb.example.test/#wiki',
    'https://kb.example.test/a\nb', 'https://kb.example.test/' + 'a'.repeat(2048), 'not a url',
  ]) {
    assert.equal(normalizeLinkBaseUrl(value), undefined, `must reject ${String(value).slice(0, 80)}`)
  }
})

test('document deep links preserve deployment subpaths and encode opaque identifiers', () => {
  const kb = 'kb/a ?#雪'
  const doc = '文档/一?#'
  const link = documentOpenUrl('https://kb.example.test/weknora/', kb, doc)
  const url = new URL(link)
  assert.equal(url.origin, 'https://kb.example.test')
  assert.equal(url.pathname, `/weknora/platform/knowledge-bases/${encodeURIComponent(kb)}`)
  assert.equal(url.searchParams.get('knowledge_id'), doc)
  assert.equal(url.hash, '')
  assert.equal(url.username, '')
  assert.equal(url.searchParams.has('tab'), false)
  assert.equal(documentOpenUrl('http://127.0.0.1:62080', 'kb-a', 'doc-1'), 'http://127.0.0.1:62080/platform/knowledge-bases/kb-a?knowledge_id=doc-1')
  for (const invalid of ['', ' ', 'a\nb']) {
    assert.equal(documentOpenUrl('https://kb.example.test', 'kb-a', invalid), undefined)
    assert.equal(documentOpenUrl('https://kb.example.test', invalid, 'doc-1'), undefined)
  }
  assert.equal(documentOpenUrl('javascript:alert(1)', 'kb-a', 'doc-1'), undefined)
  assert.equal(documentOpenUrl('https://kb.example.test', 'k'.repeat(257), 'doc-1'), undefined)
})

test('Wiki deep links select the Wiki tab and round-trip nested slugs exactly', () => {
  const slug = 'concept/release-plan/研发 规范'
  const url = new URL(wikiOpenUrl('https://kb.example.test/root/', 'kb-a', slug))
  assert.equal(url.pathname, '/root/platform/knowledge-bases/kb-a')
  assert.equal(url.searchParams.get('tab'), 'wiki')
  assert.equal(url.searchParams.get('slug'), slug)
  assert.equal(url.searchParams.has('knowledge_id'), false)
  assert.equal(url.hash, '')
  assert.equal(wikiOpenUrl('https://kb.example.test', 'kb-a', ''), undefined)
  assert.equal(wikiOpenUrl('https://kb.example.test', '', 'concept/release'), undefined)
  assert.equal(wikiOpenUrl('data:text/html,test', 'kb-a', 'concept/release'), undefined)
})

test('the local gateway fallback handles wildcards and IPv6 without trusting an arbitrary host', () => {
  assert.equal(gatewayLinkBaseUrl('127.0.0.1', 62080), 'http://127.0.0.1:62080')
  assert.equal(gatewayLinkBaseUrl('0.0.0.0', 62080), 'http://127.0.0.1:62080')
  assert.equal(gatewayLinkBaseUrl('::', 62081), 'http://[::1]:62081')
  assert.equal(gatewayLinkBaseUrl('[::1]', 62082), 'http://[::1]:62082')
  assert.equal(gatewayLinkBaseUrl('localhost', 62083), 'http://localhost:62083')
  for (const [host, port] of [['host/path', 62080], ['user@host', 62080], ['127.0.0.1', 0], ['127.0.0.1', 70000], ['127.0.0.1', 1.5]]) {
    assert.equal(gatewayLinkBaseUrl(host, port), undefined)
  }
})

test('evidence cards and their passages share one trusted document link without touching other fields', () => {
  const first = { ref: 'D1', knowledgeBaseId: 'kb-a', knowledgeId: 'doc-1', passages: [{ ref: 'D1.1' }, { ref: 'D1.2' }] }
  const incomplete = { ref: 'D2', knowledgeBaseId: 'kb-a', passages: [{ ref: 'D2.1' }] }
  const cards = [first, incomplete, null]
  attachEvidenceLink(cards, 'https://kb.example.test/weknora')
  assert.equal(first.openUrl, 'https://kb.example.test/weknora/platform/knowledge-bases/kb-a?knowledge_id=doc-1')
  assert.equal(first.passages[0].openUrl, first.openUrl)
  assert.equal(first.passages[1].openUrl, first.openUrl)
  assert.equal('openUrl' in incomplete, false)
  assert.equal('openUrl' in incomplete.passages[0], false)
  assert.equal(first.ref, 'D1')
})

test('the loopback reader links are namespaced, opaque and carry no credential', () => {
  const base = 'http://127.0.0.1:62080'
  const kb = 'kb/a ?#雪'
  const doc = '文档/一?#'
  const document = new URL(documentReaderUrl(base, kb, doc))
  assert.equal(document.pathname, '/dsh-weknora/source/document')
  assert.equal(document.searchParams.get('knowledgeBaseId'), kb)
  assert.equal(document.searchParams.get('knowledgeId'), doc)
  assert.equal(document.searchParams.has('apiKey'), false)
  assert.equal(document.username, '')
  assert.equal(document.hash, '')

  const wiki = new URL(wikiReaderUrl(base, 'kb-a', 'concept/release/研发 规范'))
  assert.equal(wiki.pathname, '/dsh-weknora/source/wiki')
  assert.equal(wiki.searchParams.get('knowledgeBaseId'), 'kb-a')
  assert.equal(wiki.searchParams.get('slug'), 'concept/release/研发 规范')
  assert.equal(wiki.searchParams.has('knowledgeId'), false)

  assert.equal(documentReaderUrl(base, 'kb-a', ''), undefined)
  assert.equal(wikiReaderUrl('javascript:alert(1)', 'kb-a', 'concept/release'), undefined)
  assert.equal(wikiReaderUrl(base, '', 'concept/release'), undefined)
  assert.equal(wikiReaderUrl(base, 'kb-a', 'a\nb'), undefined)
})

test('reader links are attached to cards and passages without mutating other fields', () => {
  const card = { ref: 'D1', knowledgeBaseId: 'kb-a', knowledgeId: 'doc-1', passages: [{ ref: 'D1.1' }] }
  const incomplete = { ref: 'D2', knowledgeBaseId: 'kb-a' }
  attachEvidenceReaderLink([card, incomplete], 'http://127.0.0.1:62080')
  assert.equal(card.openUrl, 'http://127.0.0.1:62080/dsh-weknora/source/document?knowledgeBaseId=kb-a&knowledgeId=doc-1')
  assert.equal(card.passages[0].openUrl, card.openUrl)
  assert.equal('openUrl' in incomplete, false)
  assert.equal(card.ref, 'D1')
})
