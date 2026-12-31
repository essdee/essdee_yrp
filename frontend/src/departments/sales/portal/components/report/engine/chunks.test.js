import { describe, expect, it, vi } from "vitest"
import { ChunkError, fetchChunk, getChunkUrl, loadChunks, loadResultChunks } from "./chunks"

async function gzip(value) {
	const stream = new Response(JSON.stringify(value)).body.pipeThrough(new CompressionStream("gzip"))
	return new Response(stream).arrayBuffer()
}

describe("report chunks", () => {
	it("decompresses a stored chunk", async () => {
		const body = await gzip({ n: 1, c: { qty: [3] } })
		const fetcher = async (url) => {
			expect(url).toBe(getChunkUrl("abc", 2))
			return new Response(body, { status: 200 })
		}
		expect(await fetchChunk("abc", 2, { fetcher })).toEqual({ n: 1, c: { qty: [3] } })
	})

	it("keeps the Frappe error of a failed chunk and does not retry it", async () => {
		const fetcher = vi.fn(async () => new Response(JSON.stringify({ exc_type: "DoesNotExistError" }), { status: 404 }))
		await expect(fetchChunk("abc", 0, { fetcher })).rejects.toMatchObject({ status: 404, body: { exc_type: "DoesNotExistError" } })
		expect(fetcher).toHaveBeenCalledTimes(1)
		expect(new ChunkError(404, {})).toBeInstanceOf(Error)
	})

	it("retries a network or server failure once", async () => {
		const body = await gzip({ n: 0, c: {} })
		const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("network")).mockResolvedValueOnce(new Response(body, { status: 200 }))
		expect(await fetchChunk("abc", 1, { fetcher })).toEqual({ n: 0, c: {} })
		const failing = vi.fn(async () => new Response("{}", { status: 502 }))
		await expect(fetchChunk("abc", 1, { fetcher: failing })).rejects.toMatchObject({ status: 502 })
		expect(failing).toHaveBeenCalledTimes(2)
	})

	it("hands chunk 0's meta over first, then the rows in order", async () => {
		const seen = []
		const chunks = [{ meta: { row_count: 2 }, chunk: "a" }, "b"]
		await loadResultChunks("abc", 2, { onMeta: (meta) => seen.push(meta), onChunk: (chunk, index) => seen.push([chunk, index]) }, async (index) => chunks[index])
		expect(seen).toEqual([{ row_count: 2 }, ["a", 0], ["b", 1]])
	})

	it("reads chunk 0 of an empty result for its meta and appends nothing", async () => {
		const getChunk = vi.fn(async () => ({ meta: { row_count: 0 }, chunk: null }))
		const onChunk = vi.fn()
		const onMeta = vi.fn()
		await loadResultChunks("abc", 0, { onMeta, onChunk }, getChunk)
		expect([getChunk.mock.calls.length, onMeta.mock.calls[0][0], onChunk.mock.calls.length]).toEqual([1, { row_count: 0 }, 0])
	})

	it("fetches four at a time and hands chunks over in order", async () => {
		let running = 0
		let peak = 0
		const seen = []
		const getChunk = async (index) => {
			running += 1
			peak = Math.max(peak, running)
			await new Promise((resolve) => setTimeout(resolve, (10 - index) * 2))
			running -= 1
			return index
		}
		await loadChunks(10, getChunk, (chunk) => seen.push(chunk))
		expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
		expect(peak).toBe(4)
	})
})
