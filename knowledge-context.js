/**
 * Project/session allowlist resolution for model-initiated WeKnora calls.
 * These bindings only narrow enterprise knowledge access. They are not
 * project-experience memory, and nothing here contributes text to a prompt.
 */
import path from 'node:path'

function comparable(value) {
  const resolved = path.normalize(value).replace(/[\\/]+$/, '') || path.parse(value).root
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

/** A project contains the session only on a complete path-segment boundary. */
export function projectContains(projectPath, cwd) {
  if (typeof projectPath !== 'string' || typeof cwd !== 'string') return false
  const project = comparable(projectPath)
  const current = comparable(cwd)
  if (current === project) return true
  const separator = path.sep
  if (project.endsWith(separator)) return current.startsWith(project)
  return current.startsWith(`${project}${separator}`)
}

/**
 * Resolve a session's allowed knowledge bases. A non-empty session binding
 * wins, then the longest matching project binding, then the installation-wide
 * scope. Empty binding lists inherit; they never mean "allow everything".
 */
export function resolveKnowledgeScope(scope, { sessionId, sessionIds, cwd, globalIds = [] } = {}) {
  const global = Array.isArray(globalIds) ? [...globalIds] : []
  const context = scope && typeof scope === 'object' ? scope : {}
  const ids = Array.isArray(sessionIds) ? sessionIds : [sessionId]
  const session = ids.filter((id) => typeof id === 'string')
    .map((id) => context.sessions?.find((entry) => entry.sessionId === id && entry.knowledgeBaseIds?.length > 0))
    .find(Boolean)
  if (session) return { source: 'session', session, knowledgeBaseIds: [...session.knowledgeBaseIds], globalIds: global }
  const projects = typeof cwd === 'string'
    ? (context.projects ?? []).filter((entry) => entry.knowledgeBaseIds?.length > 0 && projectContains(entry.path, cwd))
      .sort((a, b) => b.path.length - a.path.length)
    : []
  if (projects.length > 0) return { source: 'project', project: projects[0], knowledgeBaseIds: [...projects[0].knowledgeBaseIds], globalIds: global }
  return { source: 'global', knowledgeBaseIds: global, globalIds: global }
}

/** Resolve the allowlist for the executing agent's session. Missing metadata falls back to global. */
export function resolveToolScope(runtime, agentId) {
  const globalIds = Array.isArray(runtime?.config?.knowledgeBaseIds) ? runtime.config.knowledgeBaseIds : []
  // Subagents run under a fresh session id. Their explicit parent chain carries
  // a one-turn policy and a session-specific binding that must not be dropped
  // merely because the child has another id or working directory.
  const lineage = []
  const seen = new Set()
  let current = agentId
  while (typeof current === 'string' && current && !seen.has(current) && lineage.length < 32) {
    seen.add(current)
    let session
    try { session = runtime?.sessionLookup?.(current) } catch { session = undefined }
    lineage.push({ id: current, session })
    current = session?.header?.parentSession
  }
  const cwd = typeof lineage[0]?.session?.header?.cwd === 'string' ? lineage[0].session.header.cwd : undefined
  const resolved = resolveKnowledgeScope(runtime?.scope, {
    sessionId: agentId, sessionIds: lineage.map((entry) => entry.id), cwd, globalIds,
  })
  // Never turn an empty intersection into the "all visible" default.
  const turns = lineage.map((entry) => runtime?.turns?.active(entry.id)).filter(Boolean)
  if (turns.some((turn) => turn.mode === 'off')) throw new Error('weknora_disabled_for_turn')
  const limits = [runtime?.allowedKnowledgeBaseIds, ...turns.map((turn) => turn.knowledgeBaseIds)]
  for (const ids of limits) {
    if (!ids?.length) continue
    resolved.knowledgeBaseIds = resolved.knowledgeBaseIds.length
      ? resolved.knowledgeBaseIds.filter((id) => ids.includes(id))
      : [...ids]
    if (!resolved.knowledgeBaseIds.length) throw new Error('no_knowledge_base_in_scope')
  }
  if (turns.some((turn) => turn.knowledgeBaseIds?.length)) resolved.source = 'turn'
  return resolved
}
