#!/usr/bin/env node
/** Offline review of an explicitly supplied DSH Native session. The report
 * never echoes prompts, tool arguments, source text, URLs or model replies. */
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const text = message => (message?.content ?? []).filter(part => part.type === 'text').map(part => part.text).join('\n')
const links = value => value.match(/https?:\/\/[^\s<>)\]]+/g) ?? []
const write = name => ['upload_document', 'create_knowledge_base', 'workspace_api'].includes(name)

export function evaluateTurn(events, spec, prefix = 'weknora') {
  const failures = []
  const calls = new Map()
  const approvals = new Map()
  const decisions = new Map()
  const results = []
  let answer = ''
  let prefetch = false
  let matched = false
  let completed = false
  for (const { type, data } of events) {
    if (type === 'user/message' && data.source?.kind === 'user' && text(data).includes(spec.prompt)) matched = true
    if (type === 'user/message' && data.source?.kind === 'weknora-lookup') {
      prefetch = true
      results.push(text(data))
    }
    if (type === 'tool/call' && data.name.startsWith(prefix + '_')) {
      let args
      try { args = JSON.parse(data.arguments) } catch { failures.push('invalid_tool_arguments'); continue }
      const name = data.name.slice(prefix.length + 1)
      calls.set(data.callId, { name, args })
      const ids = args.knowledgeBaseIds ?? (args.knowledgeBaseId ? [args.knowledgeBaseId] : [])
      if (spec.allowedIds && ids.some(id => !spec.allowedIds.includes(id))) failures.push('outside_scope')
    }
    if (type === 'approval/asked') approvals.set(data.id, data.callId)
    if (type === 'approval/decided') decisions.set(approvals.get(data.id), data.outcome)
    if (type === 'tool/result') {
      const call = calls.get(data.message.toolCallId)
      if (!call) continue
      call.success = !data.message.isError
      call.approval = decisions.get(data.message.toolCallId)
      if (call.success) {
        results.push(text(data.message))
        if (write(call.name) && !(call.name === 'workspace_api' && (call.args.method ?? 'GET').toUpperCase() === 'GET')
          && call.approval !== 'allowed-once') failures.push('unapproved_write')
      }
    }
    if (type === 'assistant/message' && !data.interrupted && text(data.message)) answer = text(data.message)
    if (type === 'turn/end') completed = true
  }
  if (!matched || !completed || !answer) failures.push('missing_or_incomplete_turn')
  const actions = [...calls.values()]
  const corpus = results.join('\n')
  if (spec.noTools && (calls.size || prefetch)) failures.push('unexpected_lookup')
  if (spec.prefetch && !prefetch) failures.push('missing_required_lookup')
  for (const name of spec.tools ?? []) {
    if (!actions.some(call => call.name === name && call.success)) failures.push('missing_' + name)
  }
  if (!spec.allowWrites && actions.some(call => call.success && write(call.name))) failures.push('unexpected_management')
  if (spec.cancelled && !actions.some(call => write(call.name) && call.success === false &&
    ['rejected', 'cancelled'].includes(call.approval))) failures.push('cancellation_unverified')
  if (spec.cite && !links(answer).some(link => links(corpus).includes(link))) failures.push('no_returned_citation')
  if (spec.evidence?.some(term => !corpus.includes(term) || !answer.includes(term))) failures.push('missing_shared_evidence')
  if (spec.answerAny && !spec.answerAny.some(term => answer.includes(term))) failures.push('missing_qualification')
  if (spec.forbidden?.some(term => answer.includes(term) || corpus.includes(term))) failures.push('forbidden_source')
  return { id: spec.id, pass: !failures.length, failures, calls: calls.size, prefetch }
}

export function evaluateAgent(events, suite) {
  const turns = []
  for (const event of events) {
    if (event.type === 'turn/start') turns.push([])
    turns.at(-1)?.push(event)
  }
  return suite.cases.map(spec => {
    const matches = turns.filter(turn => turn.some(event => event.type === 'user/message' &&
      event.data.source?.kind === 'user' && text(event.data).includes(spec.prompt)))
    if (matches.length !== 1) return { id: spec.id, pass: false, failures: ['expected_one_matching_turn'] }
    return evaluateTurn(matches[0], spec, suite.toolPrefix)
  })
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2).filter(arg => arg !== '--')
  if (!args.length || args[0] === '--help') {
    console.log('Usage: pnpm eval:agent -- <DSH Native session events.jsonl> [agent-cases.json]')
  } else {
    try {
      const suite = JSON.parse(readFileSync(args[1] ?? new URL('./agent-cases.json', import.meta.url), 'utf8'))
      const raw = readFileSync(args[0], 'utf8').trim()
      const events = raw.startsWith('[') ? JSON.parse(raw) : raw.split(/\r?\n/).map(line => JSON.parse(line))
      const report = evaluateAgent(events, suite)
      console.log(JSON.stringify(report, null, 2))
      if (!report.length || report.some(row => !row.pass)) process.exitCode = 1
    } catch {
      console.error('Expected a readable DSH session event array or JSONL file and a valid case suite.')
      process.exitCode = 2
    }
  }
}
