#!/usr/bin/env node
/**
 * Read-only evaluation of the real, configured WeKnora retrieval facade.
 *
 * The script reuses the installed DSH profile's bundle row (never printing its
 * credential) and exercises the same unified tools the model calls. Cases and
 * their acceptance criteria live in scripts/eval-cases.json so they can be
 * edited and rerun as the knowledge base evolves.
 */
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveConfig, createRetrievalRuntime } from '../index.js'
import { createUnifiedTools } from '../unified-retrieval.js'
import { createWikiTransport } from '../wiki-tools.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const AGENT_ID = 'weknora-live-evaluator'

function parseArgs(argv) {
  const options = { profile: process.env.DSH_PROFILE_DIR || join(homedir(), '.dsh', 'profiles', 'desktop'), cases: join(here, 'eval-cases.json'), cwd: process.cwd(), json: false, report: undefined, verbose: false }
  // Some pnpm versions forward the lifecycle separator as a literal argument.
  if (argv[0] === '--') argv = argv.slice(1)
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--exhaustive') options.exhaustive = true
    else if (arg === '--json') options.json = true
    else if (arg === '--verbose') options.verbose = true
    else if (arg === '--profile' || arg === '--cases' || arg === '--cwd' || arg === '--report') {
      const value = argv[++i]
      if (!value) throw new Error(`missing value for ${arg}`)
      options[arg.slice(2)] = value
    } else throw new Error(`unknown argument: ${arg}`)
  }
  return options
}

function help() {
  return [
    'Usage: pnpm run eval:live -- [options]',
    '',
    'Options:',
    '  --profile <dir>   DSH profile with cordis.patch.yml (default: DSH_PROFILE_DIR or ~/.dsh/profiles/desktop)',
    '  --cases <file>    Evaluation cases JSON (default: scripts/eval-cases.json)',
    '  --cwd <dir>       Workspace used to resolve project knowledge bindings (default: current directory)',
    '  --report <file>   Write the sanitized JSON report to a file',
    '  --exhaustive      Run every planned Wiki term for a baseline comparison',
    '  --json            Print the sanitized JSON report to stdout',
    '  --verbose         Print hit titles and suggested follow-ups (never contents or credentials)',
    '  --help            Show this message',
    '',
    'The evaluator is read-only: it calls the unified search/read tools and never exposes the API key.',
  ].join('\n')
}

function safeTitles(result) {
  return [
    ...(result.evidence ?? []).map((card) => card.title).filter(Boolean),
    ...(result.wiki ?? []).map((page) => page.title).filter(Boolean),
  ]
}

function evaluateCase(testCase, result) {
  const failures = []
  const expected = testCase.expect ?? {}
  if (result.ok !== true) failures.push('tool did not report ok')
  if (expected.outcome && result.outcome !== expected.outcome) failures.push(`outcome ${result.outcome} != ${expected.outcome}`)
  if (expected.source === 'document') {
    if ((result.counts?.documents ?? 0) < 1) failures.push('expected a document hit')
  } else if (expected.source === 'wiki') {
    if ((result.counts?.wiki ?? 0) < 1) failures.push('expected a Wiki hit')
  } else if (expected.source === 'either') {
    if (((result.counts?.documents ?? 0) + (result.counts?.wiki ?? 0)) < 1) failures.push('expected a document or Wiki hit')
  }
  if ((result.counts?.documents ?? 0) < (expected.minDocuments ?? 0)) failures.push(`documents ${result.counts?.documents ?? 0} < ${expected.minDocuments}`)
  if ((result.counts?.wiki ?? 0) < (expected.minWiki ?? 0)) failures.push(`wiki ${result.counts?.wiki ?? 0} < ${expected.minWiki}`)
  if (Array.isArray(expected.titleIncludesAny) && expected.titleIncludesAny.length > 0) {
    const titles = safeTitles(result).join(' ').toLowerCase()
    if (!expected.titleIncludesAny.some((term) => titles.includes(String(term).toLowerCase()))) {
      failures.push(`none of the returned titles contains: ${expected.titleIncludesAny.join(' / ')}`)
    }
  }
  const facets = result.facets
  const evidence = Array.isArray(result.evidence) ? result.evidence : []
  const wiki = Array.isArray(result.wiki) ? result.wiki : []
  if (!facets || !Array.isArray(facets.knowledgeBases) || !facets.sourceTypes || !facets.freshness) {
    failures.push('structured facets missing')
  } else {
    const passages = evidence.reduce((count, card) => count + (card.passages?.length ?? 0), 0)
    if (facets.sourceTypes.documents !== evidence.length) failures.push('facet document-card count is inconsistent')
    if (facets.sourceTypes.documentPassages !== passages) failures.push('facet passage count is inconsistent')
    if (facets.sourceTypes.wiki !== wiki.length) failures.push('facet Wiki count is inconsistent')
    const freshness = facets.freshness.fresh + facets.freshness.stale + facets.freshness.unknown
    if (freshness !== evidence.length + wiki.length) failures.push('freshness buckets do not cover every returned candidate')
    if (facets.knowledgeBases.some((row) => row.total !== (row.documents + row.wiki))) failures.push('knowledge-base facet total is inconsistent')
    if (expected.minFacetKnowledgeBases && facets.knowledgeBases.length < expected.minFacetKnowledgeBases) failures.push(`facet knowledge bases ${facets.knowledgeBases.length} < ${expected.minFacetKnowledgeBases}`)
  }
  if (expected.requireNextActions && !(Array.isArray(result.nextActions) && result.nextActions.length > 0)) failures.push('expected actionable nextActions')
  return failures
}

function summarize(result, elapsedMs) {
  return {
    outcome: result.outcome,
    counts: result.counts,
    facets: result.facets,
    nextActions: (result.nextActions ?? []).map((item) => ({ action: item.action, tool: item.tool, arguments: item.arguments, reason: item.reason })),
    warnings: result.warnings ?? [],
    elapsedMs,
  }
}

async function main() {
  let options
  try { options = parseArgs(process.argv.slice(2)) } catch (error) { console.error(error.message); console.error(help()); process.exitCode = 2; return }
  if (options.help) { console.log(help()); return }
  const profileDir = resolve(options.profile)
  const patchFile = join(profileDir, 'cordis.patch.yml')
  if (!existsSync(patchFile)) throw new Error(`DSH profile patch not found: ${patchFile}`)
  const profileRequire = createRequire(join(profileDir, 'package.json'))
  const YAML = profileRequire('yaml')
  const rows = YAML.parse(readFileSync(patchFile, 'utf8'))
  const row = Array.isArray(rows) ? rows.find((item) => item?.name === 'dsh-weknora-ui' || item?.id === 'weknora-ui') : undefined
  if (!row) throw new Error('dsh-weknora-ui bundle row is not present in this profile')
  if (row.disabled === true) throw new Error('dsh-weknora-ui is disabled in this profile')
  const gateway = resolveConfig(row.config)
  const runtime = createRetrievalRuntime(row.config?.retrieval, gateway)
  if (!runtime.enabled) throw new Error(`configured retrieval is not enabled (${runtime.status}/${runtime.reason})`)
  if (!Array.isArray(runtime.tools) || runtime.tools.length === 0) throw new Error('configured retrieval did not register tools')
  runtime.sessionLookup = (agentId) => agentId === AGENT_ID ? { header: { cwd: resolve(options.cwd) } } : undefined
  runtime.exhaustiveWiki = !!options.exhaustive
  let requests = 0, wikiRequests = 0
  const fetchJson = runtime.client.fetchJson.bind(runtime.client)
  runtime.client.fetchJson = (...args) => { requests++; return fetchJson(...args) }
  const wikiTransport = createWikiTransport(runtime.config)
  runtime.wikiTransport = (...args) => { wikiRequests++; return wikiTransport(...args) }
  const definitions = createUnifiedTools(runtime)
  const search = definitions.find((item) => item.name.endsWith('_search'))
  const reader = definitions.find((item) => item.name.endsWith('_read_document'))
  if (!search || !reader) throw new Error('unified search/read tools unavailable')
  const suite = JSON.parse(readFileSync(resolve(options.cases), 'utf8'))
  if (!Array.isArray(suite.cases) || suite.cases.length === 0) throw new Error('cases file must contain a non-empty cases array')
  const seen = new Set()
  for (const testCase of suite.cases) {
    if (!testCase || typeof testCase.name !== 'string' || typeof testCase.query !== 'string' || !testCase.query.trim()) throw new Error('every case needs a non-empty name and query')
    if (seen.has(testCase.name)) throw new Error(`duplicate case name: ${testCase.name}`)
    seen.add(testCase.name)
  }

  const report = { suite: suite.version ?? 1, generatedAt: new Date().toISOString(), version: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, profile: profileDir, cases: [] }
  const controller = new AbortController()
  const exec = { agent: { id: AGENT_ID }, signal: controller.signal }
  const hardStop = setTimeout(() => controller.abort(), Math.max(30000, Number(runtime.config.requestTimeoutMs ?? 15000) * suite.cases.length + 5000))
  try {
    for (const testCase of suite.cases) {
      requests = 0
      wikiRequests = 0
      const started = performance.now()
      try {
        const args = { query: testCase.query, ...(testCase.search ?? {}) }
        const result = await search.execute(args, exec)
        const elapsedMs = Math.round(performance.now() - started)
        const failures = evaluateCase(testCase, result)
        const summary = summarize(result, elapsedMs)
        const titles = safeTitles(result)
        summary.requests = requests + wikiRequests
        summary.wikiRequests = wikiRequests
        const terms = testCase.expect?.titleIncludesAny
        if (terms?.length) {
          const source = testCase.expect.source === 'wiki' ? result.wiki : testCase.expect.source === 'document'
            ? result.evidence : [...result.evidence.slice(0, 3), ...result.wiki.slice(0, 3)]
          summary.titleInTop3 = source.slice(0, testCase.expect.source === 'either' ? 6 : 3)
            .some(row => terms.some(term => row.title?.toLowerCase().includes(term.toLowerCase())))
        }
        if (testCase.followUpRead) {
          const target = testCase.expect?.source === 'document' ? result.evidence?.[0] : result.wiki?.[0]
          if (!target?.readAction) failures.push('followUpRead requested but no readable hit was returned')
          else {
            const readStarted = performance.now()
            const read = await reader.execute(target.readAction.arguments, exec)
            summary.followUpRead = { elapsedMs: Math.round(performance.now() - readStarted), ok: read.ok === true,
              type: read.type, hasMore: read.hasMore === true, truncated: read.truncated === true }
            if (read.ok !== true || !read.content) failures.push('follow-up read returned no usable content')
            if (testCase.expect?.contentIncludesAny?.length &&
              !testCase.expect.contentIncludesAny.some(term => read.content?.includes(term))) failures.push('missing expected evidence in read')
          }
        }
        report.cases.push({ name: testCase.name, query: testCase.query, pass: failures.length === 0, failures, ...summary })
        if (!options.json) {
          const facets = summary.facets?.knowledgeBases ?? []
          const actionNames = [...new Set(summary.nextActions.map((item) => item.action))].join(', ') || 'none'
          console.log(`${failures.length === 0 ? 'PASS' : 'FAIL'}  ${testCase.name}  [${summary.outcome ?? 'error'}; docs ${summary.counts?.documents ?? 0}, wiki ${summary.counts?.wiki ?? 0}; facets ${facets.length} KB; ${elapsedMs} ms]`)
          if (failures.length) for (const failure of failures) console.log(`      - ${failure}`)
          if (options.verbose) {
            console.log(`      titles: ${titles.join(' | ') || '(none)'}`)
            console.log(`      nextActions: ${actionNames}`)
            if (facets.length) console.log(`      knowledgeBases: ${facets.map((item) => `${item.knowledgeBaseId} (docs ${item.documents}, passages ${item.documentPassages}, wiki ${item.wiki})`).join(' | ')}`)
          }
        }
      } catch (error) {
        const elapsedMs = Math.round(performance.now() - started)
        const code = typeof error?.code === 'string' ? error.code : undefined
        const stable = typeof error?.message === 'string' ? error.message.split(':')[0].slice(0, 100) : 'tool_error'
        report.cases.push({ name: testCase.name, query: testCase.query, pass: false, requests: requests + wikiRequests, wikiRequests, failures: [`tool error (${code ?? stable})`], elapsedMs })
        if (!options.json) console.log(`FAIL  ${testCase.name}  [error ${code ?? stable}; ${elapsedMs} ms]`)
      }
    }
  } finally { clearTimeout(hardStop) }
  const scored = report.cases.filter(row => row.titleInTop3 !== undefined)
  const sorted = report.cases.map(row => row.elapsedMs).sort((a, b) => a - b)
  report.searchMetrics = {
    mode: runtime.exhaustiveWiki ? 'exhaustive' : 'staged',
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    requests: report.cases.reduce((n, row) => n + (row.requests ?? 0), 0),
    wikiRequests: report.cases.reduce((n, row) => n + (row.wikiRequests ?? 0), 0),
    titleInTop3: scored.filter(row => row.titleInTop3).length, scored: scored.length,
  }
  if (!options.json) console.log(JSON.stringify(report.searchMetrics))
  report.passed = report.cases.filter((item) => item.pass).length
  report.failed = report.cases.length - report.passed
  if (options.report) {
    const target = resolve(options.report)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  }
  if (options.json) console.log(JSON.stringify(report, null, 2))
  else console.log(`\n${report.passed}/${report.cases.length} real retrieval cases passed (plugin ${report.version}).`)
  if (report.failed > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(`eval setup failed: ${error?.message ?? 'unknown error'}`)
  process.exitCode = 2
})
