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
export function resolveKnowledgeScope(scope, { sessionId, cwd, globalIds = [] } = {}) {
  const global = Array.isArray(globalIds) ? [...globalIds] : []
  const context = scope && typeof scope === 'object' ? scope : {}
  const session = typeof sessionId === 'string'
    ? context.sessions?.find((entry) => entry.sessionId === sessionId && entry.knowledgeBaseIds?.length > 0)
    : undefined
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
  let session
  try { session = agentId ? runtime?.sessionLookup?.(agentId) : undefined } catch { session = undefined }
  const cwd = typeof session?.header?.cwd === 'string' ? session.header.cwd : undefined
  return resolveKnowledgeScope(runtime?.scope, { sessionId: agentId, cwd, globalIds })
}
