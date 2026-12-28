import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import {
  projectContains,
  resolveKnowledgeScope,
  resolveToolScope,
} from '../knowledge-context.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'
const project = path.join(root, 'acme')
const nested = path.join(project, 'packages', 'api')
const sibling = path.join(root, 'acme-tools')
const scope = {
  projects: [
    { path: root, knowledgeBaseIds: ['global-project'] },
    { path: project, knowledgeBaseIds: ['acme'] },
    { path: project, knowledgeBaseIds: ['duplicate'] },
  ],
  sessions: [
    { sessionId: 'session-one', knowledgeBaseIds: ['explicit-session'] },
    { sessionId: 'empty-session', knowledgeBaseIds: [] },
  ],
}

test('project paths match only on complete path-segment boundaries', () => {
  assert.equal(projectContains(project, project), true)
  assert.equal(projectContains(project, nested), true)
  assert.equal(projectContains(root, project), true)
  assert.equal(projectContains(project, sibling), false)
  assert.equal(projectContains(project, `${project}-other`), false)
  assert.equal(projectContains(project, undefined), false)
  assert.equal(projectContains(42, project), false)
})

test('a session binding wins, then the longest project path, then the global allowlist', () => {
  const globalIds = ['global-a', 'global-b']
  assert.deepEqual(resolveKnowledgeScope(scope, { sessionId: 'session-one', cwd: nested, globalIds }).knowledgeBaseIds, ['explicit-session'])
  assert.equal(resolveKnowledgeScope(scope, { sessionId: 'session-one', cwd: nested }).source, 'session')
  const projectScope = resolveKnowledgeScope(scope, { sessionId: 'empty-session', cwd: nested, globalIds })
  assert.equal(projectScope.source, 'project')
  assert.deepEqual(projectScope.knowledgeBaseIds, ['acme'])
  // A session row with an empty allowlist inherits; it does not deny everything.
  assert.equal(resolveKnowledgeScope(scope, { sessionId: 'empty-session', cwd: nested }).source, 'project')
  const elsewhere = process.platform === 'win32' ? 'D:\\elsewhere' : '/elsewhere'
  const global = resolveKnowledgeScope(scope, { cwd: elsewhere, globalIds })
  assert.equal(global.source, 'global')
  assert.deepEqual(global.knowledgeBaseIds, ['global-a', 'global-b'])
  assert.deepEqual(resolveKnowledgeScope(scope, { cwd: project, globalIds }).knowledgeBaseIds, ['acme'])
  assert.equal(resolveKnowledgeScope(scope, { sessionId: 'unknown', cwd: elsewhere }).knowledgeBaseIds.length, 0)
  const returned = resolveKnowledgeScope(scope, { cwd: nested })
  returned.knowledgeBaseIds.push('mutated')
  assert.deepEqual(scope.projects[1].knowledgeBaseIds, ['acme'], 'bindings are not mutated by a tool call')
})

test('tool scope uses only the executing session working directory and safely falls back', () => {
  const runtime = {
    config: { knowledgeBaseIds: ['global-default'] },
    scope,
    sessionLookup(agentId) {
      if (agentId === 'known-agent') return { header: { cwd: nested } }
      if (agentId === 'broken') throw new Error('session vanished')
      return undefined
    },
  }
  assert.deepEqual(resolveToolScope(runtime, 'known-agent').knowledgeBaseIds, ['acme'])
  assert.deepEqual(resolveToolScope(runtime, 'missing-agent').knowledgeBaseIds, ['global-default'])
  assert.deepEqual(resolveToolScope(runtime, 'broken').knowledgeBaseIds, ['global-default'])
  assert.deepEqual(resolveToolScope(runtime).knowledgeBaseIds, ['global-default'])
  assert.deepEqual(resolveToolScope(undefined, 'anything').knowledgeBaseIds, [])
  assert.deepEqual(resolveKnowledgeScope({ sessions: [{ sessionId: 's', knowledgeBaseIds: ['x'] }] }, { sessionId: 's' }).knowledgeBaseIds, ['x'])
})

test('subagent sessions inherit a parent session binding but ignore legacy turn policies', () => {
  const parent = { header: { cwd: nested } }
  const child = { header: { cwd: nested, parentSession: 'parent' } }
  const grandchild = { header: { cwd: nested, parentSession: 'child' } }
  const scoped = {
    projects: [{ path: project, knowledgeBaseIds: ['project-wide'] }],
    sessions: [{ sessionId: 'parent', knowledgeBaseIds: ['parent-private'] }],
  }
  const runtime = {
    config: { knowledgeBaseIds: ['global-a', 'global-b'] },
    allowedKnowledgeBaseIds: ['global-a', 'global-b', 'parent-private'],
    scope: scoped,
    turns: { active() { throw new Error('legacy per-turn policy must not be consulted') } },
    sessionLookup(id) {
      return { parent, child, grandchild }[id]
    },
  }
  for (const id of ['child', 'grandchild']) {
    const inherited = resolveToolScope(runtime, id)
    assert.equal(inherited.source, 'session')
    assert.deepEqual(inherited.knowledgeBaseIds, ['parent-private'])
  }
  runtime.allowedKnowledgeBaseIds = ['global-a']
  assert.throws(() => resolveToolScope(runtime, 'child'), /no_knowledge_base_in_scope/)
})

test('the retired context injector and its registration hooks are not part of knowledge-context', async () => {
  const module = await import('../knowledge-context.js')
  assert.deepEqual(Object.keys(module).sort(), ['projectContains', 'resolveKnowledgeScope', 'resolveToolScope'])
  const source = await readFile(new URL('../knowledge-context.js', import.meta.url), 'utf8')
  assert.equal(source.includes('agent/pre-step'), false)
  assert.equal(source.includes('wiki/search'), false)
  assert.equal(source.includes('registerAutomaticRetrieval'), false)
  const index = await readFile(new URL('../index.js', import.meta.url), 'utf8')
  assert.equal(index.includes('agent/pre-step'), false)
  assert.equal(index.includes('createContextMessage'), false)
  assert.equal(index.includes('applyWikiTools'), false)
  assert.equal(source.includes('weknora_disabled_for_turn'), false)
  assert.equal(source.includes('runtime?.turns'), false)
  assert.equal(index.includes('createTurnController'), false)
  assert.equal(index.includes("action === 'turn'"), false)
  await assert.rejects(import('../conversation.js'), /ERR_MODULE_NOT_FOUND/)
})
