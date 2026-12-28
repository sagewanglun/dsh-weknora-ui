import { resolveToolScope } from './knowledge-context.js'

export function agentSession(exec) {
  return exec?.agent?.session?.id ?? exec?.agent?.id
}

export function checkTarget(runtime, exec, id) {
  const scope = resolveToolScope(runtime, agentSession(exec))
  if (scope.knowledgeBaseIds.length && !scope.knowledgeBaseIds.includes(id)) {
    throw new Error('knowledge_base_not_in_session_scope')
  }
}

export async function approve(runtime, exec, toolName, reason) {
  if (!exec?.agent || !runtime.requestApproval) throw new Error('approval_unavailable')
  const outcome = await runtime.requestApproval({
    agent: exec.agent, toolName, callId: exec.callId, signal: exec.signal, reason,
  })
  if (outcome !== 'allowed-once') {
    throw new Error(outcome === 'rejected' || outcome === 'cancelled' ? 'approval_' + outcome : 'approval_unavailable')
  }
  exec.signal?.throwIfAborted()
}

export function baseProfile(base) {
  const clean = (value, limit) => typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit) : ''
  const list = (value, n, limit) => Array.isArray(value) ? value.slice(0, n).map(item => clean(item, limit)).filter(Boolean) : []
  const profile = base.generated_profile
  return {
    id: base.id, name: clean(base.name, 100), description: clean(base.description, 500),
    ...(profile && profile.status !== 'failed' ? {
      gist: clean(profile.gist, 220), topics: list(profile.topics, 5, 60),
      questions: list(profile.typical_questions, 2, 100),
    } : {}),
  }
}
