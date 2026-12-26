const CHUNK_METHOD = "/api/method/essdee_yrp_partner.api.reports.get_report_chunk"
const PARALLEL = 4

export function getChunkUrl(requestId, index) {
	return `${CHUNK_METHOD}?${new URLSearchParams({ request_id: requestId, index: String(index) })}`
}

/** A failed chunk carries the Frappe response, so the page can show the same error as any API call. */
export class ChunkError extends Error {
	constructor(status, body) {
		super(`Report chunk failed (HTTP ${status})`)
		this.status = status
		this.body = body
	}
}

function isRetryable(error) {
	return error?.name !== "AbortError" && !(error?.status < 500)
}

/** One stored chunk: gzip bytes, decompressed in the browser; a network or server error is retried once.
 * No app imports, so it runs in a Web Worker. */
export async function fetchChunk(requestId, index, { fetcher = fetch, signal, retries = 1 } = {}) {
	try {
		const response = await fetcher(getChunkUrl(requestId, index), { credentials: "same-origin", signal })
		if (!response.ok) throw new ChunkError(response.status, await response.json().catch(() => ({})))
		const stream = response.body.pipeThrough(new DecompressionStream("gzip"))
		return JSON.parse(await new Response(stream).text())
	} catch (error) {
		if (!retries || !isRetryable(error)) throw error
		return fetchChunk(requestId, index, { fetcher, signal, retries: retries - 1 })
	}
}

/** A finished run's chunks, fetched in parallel and handed over in order. Chunk 0 is `{meta, chunk}`: `onMeta`
 * gets the meta before any rows; an empty result has a null chunk. At least chunk 0 is read. */
export function loadResultChunks(requestId, chunkCount, { onMeta, onChunk }, getChunk = (index) => fetchChunk(requestId, index)) {
	return loadChunks(Math.max(chunkCount, 1), getChunk, (data, index) => {
		if (index === 0) onMeta(data.meta)
		const chunk = index === 0 ? data.chunk : data
		if (chunk) onChunk(chunk, index)
	})
}

/** Fetch up to four chunks at a time and hand them over strictly in order. */
export async function loadChunks(count, getChunk, onChunk, parallel = PARALLEL) {
	const pending = []
	let next = 0
	const startNext = () => {
		if (next >= count) return
		const promise = getChunk(next++)
		promise.catch(() => {})
		pending.push(promise)
	}
	for (let slot = 0; slot < parallel; slot += 1) startNext()
	for (let index = 0; index < count; index += 1) {
		const chunk = await pending.shift()
		onChunk(chunk, index)
		startNext()
	}
}
