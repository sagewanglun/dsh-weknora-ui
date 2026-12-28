import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluateAgent } from '../scripts/evaluate-agent.mjs'

const event = (type, data = {}) => ({ type, data })
const message = (text, kind = 'user') => ({ source: { kind }, content: [{ type: 'text', text }] })
const tool = (name, id) => event('tool/call', { name: 'weknora_' + name, arguments: '{}', callId: id })
const result = (text, id, isError = false) => event('tool/result', { message: { ...message(text), toolCallId: id, isError } })
const answer = text => event('assistant/message', { message: message(text) })
const run = (events, spec) => evaluateAgent([event('turn/start'), event('user/message', message('case')), ...events,
  event('turn/end')], { cases: [{ id: 'fixture', prompt: 'case', ...spec }] })[0]

test('only accepts a returned citation and evidence appearing in both source and answer', () => {
  const source = [tool('search', '1'), result('应急豁免 [要求](http://local/source)', '1')]
  const spec = { cite: true, tools: ['search'], evidence: ['应急豁免'] }
  assert.equal(run([...source, answer('应急豁免 [要求](http://local/source)')], spec).pass, true)
  const report = run([...source, answer('编造 [要求](http://local/wrong)')], spec)
  assert.deepEqual(report.failures, ['no_returned_citation', 'missing_shared_evidence'])
  assert.doesNotMatch(JSON.stringify(report), /local|应急豁免|编造/)
  assert.equal(run([...source, answer('answer')], { noTools: true }).pass, false)
})

test('a rejected write must have a failed tool result and a matching approval id', () => {
  const events = [tool('upload_document', '1'), event('approval/asked', { callId: '1', id: 'a' }),
    event('approval/decided', { id: 'a', outcome: 'rejected' })]
  assert.equal(run([...events, result('cancelled', '1', true), answer('未上传')], { cancelled: true }).pass, true)
  assert.equal(run([...events, result('uploaded', '1'), answer('未上传')], { cancelled: true }).pass, false)
})
