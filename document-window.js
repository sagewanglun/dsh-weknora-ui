/** Position is always server page order or a verified neighbour link. A
 * chunk_index is a source label, never an offset into the document. */
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 256
  && id !== '.' && id !== '..' && !/[\u0000-\u001f\u007f]/.test(id)
const points = (chunk) => Array.from(typeof chunk.content === 'string' ? chunk.content : '')

function verify(chunk, knowledgeId, kb, expected) {
  if (!chunk || chunk.knowledge_id !== knowledgeId
    || (expected && chunk.id !== expected)
    || (chunk.knowledge_base_id && chunk.knowledge_base_id !== kb)) {
    throw new Error('chunk_not_in_document')
  }
  return chunk
}

async function around(client, knowledgeId, kb, id, context, signal) {
  const load = async (key) => {
    if (!validId(key)) throw new Error('invalid_chunkId')
    const result = await client.fetchJson('/chunks/by-id/' + encodeURIComponent(key), { method: 'GET' }, signal)
    return verify(result?.data, knowledgeId, kb, key)
  }
  if (typeof client.fetchJson === 'function') {
    let hit
    try { hit = await load(id) } catch (error) {
      if ((error.status ?? error.statusCode) !== 404) throw error
    }
    if (hit) {
      const walk = async (field) => {
        const rows = []
        const seen = new Set([id])
        let key = hit[field]
        while (key && rows.length < context && !seen.has(key)) {
          seen.add(key)
          const neighbour = await load(key)
          rows.push(neighbour)
          key = neighbour[field]
        }
        return rows
      }
      const [before, after] = await Promise.all([walk('pre_chunk_id'), walk('next_chunk_id')])
      return { before: before.reverse(), rows: [hit, ...after] }
    }
  }
  // Older deployments may only expose paged chunks. Bound the scan, carry
  // neighbours over page boundaries and never substitute an unrelated page.
  const chunks = []
  let index = -1
  for (let page = 1; page <= 20; page++) {
    signal?.throwIfAborted()
    const result = await client.listChunks({ knowledgeId, page, pageSize: 100 }, signal)
    const batch = result.chunks ?? []
    chunks.push(...batch.map((chunk) => verify(chunk, knowledgeId, kb)))
    if (index < 0) index = chunks.findIndex((chunk) => chunk.id === id)
    if (index >= 0 && index + context + 1 < chunks.length) break
    if (!batch.length || chunks.length >= result.total) break
  }
  if (index < 0) throw new Error('chunk_not_found_use_page_or_search_again')
  const rows = chunks.slice(index, index + context + 1).map((chunk, i) => ({
    ...chunk, next_chunk_id: chunks[index + i + 1]?.id ?? chunk.next_chunk_id,
  }))
  return { before: chunks.slice(Math.max(0, index - context), index), rows }
}

export async function readDocumentWindow(client, args, metadata, maxChars, signal) {
  const { knowledgeId, chunkId, context = 1, page = 1, pageSize = 20, chunkOffset = 0, charOffset = 0 } = args
  const kb = metadata.knowledge_base_id
  if (!validId(knowledgeId)) throw new Error('invalid_knowledgeId')
  if (!Number.isInteger(charOffset) || charOffset < 0 || charOffset > 10000000
    || !Number.isInteger(chunkOffset) || chunkOffset < 0 || chunkOffset >= pageSize) throw new Error('invalid_document_cursor')
  let rows, total, before = []
  if (chunkId !== undefined) {
    if (!validId(chunkId) || args.page !== undefined || args.pageSize !== undefined || args.chunkOffset !== undefined
      || !Number.isInteger(context) || context < 0 || context > 3) throw new Error('invalid_chunk_target')
    const window = await around(client, knowledgeId, kb, chunkId, charOffset ? 0 : context, signal)
    rows = window.rows
    before = window.before
  } else {
    if (args.context !== undefined) throw new Error('context_requires_chunkId')
    const result = await client.listChunks({ knowledgeId, page, pageSize }, signal)
    rows = result.chunks.map((chunk) => verify(chunk, knowledgeId, kb))
    total = result.total
    if (chunkOffset && chunkOffset >= rows.length) throw new Error('invalid_document_cursor')
  }

  // Reserve the full hit before taking previous context. A long preceding
  // chunk must never consume the budget and hide the requested hit itself.
  let remaining = maxChars
  const parts = []
  const reserve = chunkId ? points(rows[0]).length : 0
  for (const chunk of before.reverse()) {
    const chars = points(chunk)
    if (remaining < reserve + chars.length + 2) break
    parts.unshift(chars.join(''))
    remaining -= chars.length + 2
  }
  let next = null
  let truncated = false
  for (let i = chunkOffset; i < rows.length; i++) {
    const chars = points(rows[i])
    const start = i === chunkOffset ? charOffset : 0
    if (start > chars.length) throw new Error('invalid_document_cursor')
    if (i > chunkOffset) remaining -= 2
    const end = Math.min(chars.length, start + Math.max(0, remaining))
    if (end > start || !chars.length) parts.push(chars.slice(start, end).join(''))
    remaining -= end - start
    if (end < chars.length) {
      truncated = true
      next = chunkId
        ? { knowledgeId, chunkId: rows[i].id, context: 0, charOffset: end }
        : { knowledgeId, page, pageSize, chunkOffset: i, charOffset: end }
      break
    }
  }
  if (!next && chunkId) {
    const key = rows.at(-1).next_chunk_id
    if (validId(key) && !rows.some((chunk) => chunk.id === key)) next = { knowledgeId, chunkId: key, context: 0 }
  }
  if (!next && !chunkId && page * pageSize < total) {
    if (!rows.length || page >= 10000) throw new Error('document_paging_incomplete')
    next = { knowledgeId, page: page + 1, pageSize }
  }
  return {
    ...(chunkId ? { chunkId, context } : { page, pageSize, totalChunks: total }),
    returnedChunks: parts.length, hasMore: !!next, next, truncated, content: parts.join('\n\n'),
    summary: typeof metadata.description === 'string' ? metadata.description.slice(0, 1200) : '',
  }
}
