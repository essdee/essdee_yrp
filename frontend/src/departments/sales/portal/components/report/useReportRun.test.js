import { describe, expect, it, vi } from "vitest"
import { setSessionExpiredHandler } from "@/api/client"
import { FrappeError } from "@/api/errors"
import { createReportRun, loadMeta, REPORT_EVENT } from "./useReportRun"

function fakeSocket(connected = true) {
	const handlers = {}
	return {
		connected,
		on: (event, handler) => (handlers[event] = handler),
		off: vi.fn((event) => delete handlers[event]),
		emit: (event, payload) => handlers[event]?.(payload),
		handlers,
	}
}

const meta = { request_id: "req-1", status: "done", row_count: 3, chunk_count: 1, columns: [], export_formats: ["xlsx"] }
const done = { request_id: "req-1", report: "retail-demand", status: "done", chunk_count: 1 }
const queued = (requestId = "req-1") => ({ request_id: requestId, report: "retail-demand", status: "queued", reused: false, export_formats: ["xlsx"] })
const flush = () => new Promise((resolve) => setTimeout(resolve))

function setup({ connected = true } = {}) {
	const socket = fakeSocket(connected)
	const api = {
		runReport: vi.fn(async () => queued()),
		cancelReport: vi.fn(async (requestId) => ({ request_id: requestId, status: "cancelled" })),
		getReportResult: vi.fn(async (requestId) => ({ request_id: requestId, status: "queued" })),
	}
	const loadResult = vi.fn(async (run, onProgress) => {
		onProgress({ meta: { ...meta, request_id: run.request_id }, loaded: 0 })
		onProgress({ loaded: 3 })
	})
	const notify = vi.fn()
	const reportRun = createReportRun({ report: "retail-demand", socket, loadResult, api, notify })
	return { socket, api, loadResult, notify, reportRun, state: reportRun.state }
}

describe("report run calls", () => {
	it("a fresh run is one POST, no status read, then the result loader", async () => {
		const { reportRun, state, socket, api, loadResult } = setup()
		await reportRun.run({ from_date: "2026-10-01" })
		expect(api.runReport).toHaveBeenCalledWith("retail-demand", { from_date: "2026-10-01" }, { force: false, replaces: null })
		socket.emit(REPORT_EVENT, { request_id: "req-1", status: "running" })
		expect(state.status).toBe("running")
		await socket.emit(REPORT_EVENT, done)
		expect(loadResult).toHaveBeenCalledWith({ ...done, export_formats: ["xlsx"] }, expect.any(Function))
		expect(api.getReportResult).not.toHaveBeenCalled()
		expect([state.status, state.loaded, state.result.row_count]).toEqual(["ready", 3, 3])
	})

	it("loads a reused or already finished run from the POST answer", async () => {
		const { reportRun, state, api, loadResult } = setup()
		api.runReport.mockResolvedValueOnce({ ...done, reused: true, export_formats: [] })
		await reportRun.run({})
		expect(loadResult).toHaveBeenCalledTimes(1)
		expect(api.getReportResult).not.toHaveBeenCalled()
		expect(state.status).toBe("ready")
	})

	it("replaces a waiting run in the same POST, without a cancel call", async () => {
		const { reportRun, state, api } = setup()
		await reportRun.run({})
		api.runReport.mockResolvedValueOnce(queued("req-2"))
		await reportRun.run({ customer: "C" }, { force: true })
		expect(api.runReport).toHaveBeenLastCalledWith("retail-demand", { customer: "C" }, { force: true, replaces: "req-1" })
		expect(api.cancelReport).not.toHaveBeenCalled()
		expect(state.requestId).toBe("req-2")
	})

	it("replaces a run whose POST is still out with the id it answers", async () => {
		const { reportRun, state, api } = setup()
		let answer
		api.runReport.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
		api.runReport.mockResolvedValueOnce(queued("req-2"))
		const older = reportRun.run({ customer: "A" })
		const newer = reportRun.run({ customer: "B" })
		await flush()
		answer(queued("req-1"))
		await Promise.all([older, newer])
		expect(api.runReport).toHaveBeenLastCalledWith("retail-demand", { customer: "B" }, { force: false, replaces: "req-1" })
		expect([state.requestId, state.status]).toEqual(["req-2", "queued"])
	})

	it("never polls while disconnected or after a connection error", async () => {
		vi.useFakeTimers()
		try {
			const { reportRun, api, socket } = setup({ connected: false })
			await reportRun.run({})
			for (const event of ["disconnect", "connect_error"]) {
				socket.emit(event)
				await vi.advanceTimersByTimeAsync(120_000)
			}
			expect(api.getReportResult).not.toHaveBeenCalled()
			await socket.emit("connect")
			expect(api.getReportResult).toHaveBeenCalledTimes(1)
			reportRun.dispose()
		} finally {
			vi.useRealTimers()
		}
	})

	it("report code has no timers or polling", () => {
		const sources = import.meta.glob(["./**/*.{js,vue}", "!./**/*.test.js"], { query: "?raw", import: "default", eager: true })
		expect(Object.keys(sources).length).toBeGreaterThan(5)
		for (const [path, source] of Object.entries(sources)) expect([path, /setInterval|poll\(/i.test(source)]).toEqual([path, false])
	})
})

describe("report run events", () => {
	it("follows events of its own run and ignores other runs", async () => {
		const { reportRun, state, socket } = setup()
		await reportRun.run({})
		socket.emit(REPORT_EVENT, { request_id: "other", status: "failed", error: { message: "x" } })
		expect(state.status).toBe("queued")
		socket.emit(REPORT_EVENT, { request_id: "req-1", status: "failed", error: { message: "Too many rows", reference: "" } })
		expect([state.status, state.error.message]).toEqual(["failed", "Too many rows"])
	})

	it("sets a cancelled run", async () => {
		const { reportRun, state, socket } = setup()
		await reportRun.run({})
		socket.emit(REPORT_EVENT, { request_id: "req-1", status: "cancelled" })
		expect(state.status).toBe("cancelled")
	})

	it("keeps events sent before the POST answered and replays its run's own once", async () => {
		const { reportRun, state, socket, api, loadResult } = setup()
		let answer
		api.runReport.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
		const running = reportRun.run({})
		socket.emit(REPORT_EVENT, { request_id: "old", status: "done", chunk_count: 1 })
		socket.emit(REPORT_EVENT, done)
		socket.emit(REPORT_EVENT, done)
		await flush()
		answer(queued())
		await running
		await flush()
		expect(loadResult).toHaveBeenCalledTimes(1)
		expect(loadResult.mock.calls[0][0].request_id).toBe("req-1")
		expect(state.status).toBe("ready")
	})

	it("does not go back to queued after running", async () => {
		const { reportRun, state, socket } = setup()
		await reportRun.run({})
		socket.emit(REPORT_EVENT, { request_id: "req-1", status: "running" })
		socket.emit(REPORT_EVENT, { request_id: "req-1", status: "queued" })
		expect(state.status).toBe("running")
	})

	it("re-reads the run once on reconnect", async () => {
		const { reportRun, state, socket, api } = setup()
		await reportRun.run({})
		socket.emit("disconnect")
		expect(state.isLive).toBe(false)
		api.getReportResult.mockResolvedValueOnce(meta)
		socket.emit("connect")
		await flush()
		expect(api.getReportResult).toHaveBeenCalledTimes(1)
		expect([state.isLive, state.status]).toEqual([true, "ready"])
	})

	it("a reconnect while the POST is out reads the run once after it answers", async () => {
		const { reportRun, socket, api } = setup()
		let answer
		api.runReport.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
		const running = reportRun.run({})
		socket.emit("connect")
		socket.emit("connect")
		expect(api.getReportResult).not.toHaveBeenCalled()
		await flush()
		answer(queued())
		await running
		expect(api.getReportResult).toHaveBeenCalledTimes(1)
	})

	it("stops listening when disposed", async () => {
		const { reportRun, socket } = setup()
		reportRun.dispose()
		expect(socket.off).toHaveBeenCalledWith(REPORT_EVENT, expect.any(Function))
		expect(socket.handlers[REPORT_EVENT]).toBeUndefined()
	})
})

describe("report run cancel and errors", () => {
	it("cancels the run", async () => {
		const { reportRun, state, api } = setup()
		await reportRun.run({})
		await reportRun.cancel()
		expect(api.cancelReport).toHaveBeenCalledWith("req-1")
		expect(state.status).toBe("cancelled")
	})

	it("loads the result when the run finished before the cancel reached it", async () => {
		const { reportRun, state, api, loadResult } = setup()
		await reportRun.run({})
		api.cancelReport.mockResolvedValueOnce(meta)
		await reportRun.cancel()
		expect(loadResult).toHaveBeenCalledTimes(1)
		expect(state.status).toBe("ready")
	})

	it("ignores a load failure of a run the user already replaced", async () => {
		const { reportRun, state, socket, api, loadResult, notify } = setup()
		await reportRun.run({})
		let failLoad
		loadResult.mockImplementationOnce(() => new Promise((_, reject) => (failLoad = reject)))
		socket.emit(REPORT_EVENT, done)
		api.runReport.mockResolvedValueOnce(queued("req-2"))
		await reportRun.run({ customer: "B" })
		failLoad(new Error("network"))
		await flush()
		expect([state.requestId, state.status]).toEqual(["req-2", "queued"])
		expect(notify).not.toHaveBeenCalled()
	})

	it("marks an expired result and toasts other failures", async () => {
		const { reportRun, state, api, notify, loadResult, socket } = setup()
		await reportRun.run({})
		loadResult.mockRejectedValueOnce(new FrappeError("expired", { status: 404, excType: "DoesNotExistError" }))
		await socket.emit(REPORT_EVENT, done)
		expect(state.status).toBe("expired")
		expect(notify).not.toHaveBeenCalled()

		const denied = new FrappeError("No access", { status: 403, excType: "PermissionError" })
		api.runReport.mockRejectedValueOnce(denied)
		await reportRun.run({})
		expect(state.status).toBe("failed")
		expect(notify).toHaveBeenCalledWith(denied)
	})

	it.each([403, 404])("stops after a terminal reconnect read HTTP %s", async (status) => {
		const { reportRun, state, api, socket } = setup()
		await reportRun.run({})
		api.getReportResult.mockRejectedValueOnce(new FrappeError("Unavailable", { status }))
		await socket.emit("connect")
		expect(state.status).toBe(status === 404 ? "expired" : "failed")
		await socket.emit("connect")
		expect(api.getReportResult).toHaveBeenCalledTimes(1)
	})

	it("keeps waiting after a transient reconnect read error", async () => {
		const { reportRun, state, api, socket, notify } = setup()
		await reportRun.run({})
		const error = new Error("temporary network failure")
		api.getReportResult.mockRejectedValueOnce(error)
		await socket.emit("connect")
		expect([state.status, notify.mock.calls[0][0]]).toEqual(["queued", error])
		await socket.emit(REPORT_EVENT, done)
		expect(state.status).toBe("ready")
	})

	it("hands an expired session from the chunk loader to the session handler", async () => {
		const handler = vi.fn(() => true)
		setSessionExpiredHandler(handler)
		const socket = fakeSocket()
		const api = { runReport: async () => ({ ...done, reused: true }), cancelReport: vi.fn(), getReportResult: vi.fn() }
		const expired = new FrappeError("Not permitted", { status: 403, excType: "PermissionError", hasExpiredSession: true })
		const reportRun = createReportRun({ report: "retail-demand", socket, api, loadResult: () => Promise.reject(expired) })
		await reportRun.run({})
		expect(reportRun.state.status).toBe("failed")
		expect(handler).toHaveBeenCalledWith(expired)
		setSessionExpiredHandler(null)
	})

	it("goes back to idle on reset, cancelling a waiting run and ignoring its late events", async () => {
		const { reportRun, state, socket, api } = setup()
		await reportRun.run({})
		await reportRun.reset()
		expect(api.cancelReport).toHaveBeenCalledWith("req-1")
		expect([state.status, state.requestId, state.result]).toEqual(["idle", null, null])
		socket.emit(REPORT_EVENT, done)
		expect(state.status).toBe("idle")
	})

	it("a reset while the POST is out cancels the run it answers", async () => {
		const { reportRun, state, api } = setup()
		let answer
		api.runReport.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
		const running = reportRun.run({})
		const resetting = reportRun.reset()
		await flush()
		answer(queued())
		await Promise.all([running, resetting])
		expect(api.cancelReport).toHaveBeenCalledWith("req-1")
		expect(state.status).toBe("idle")
	})
})

describe("meta loader", () => {
	it("reads only chunk 0 and hands over its meta", async () => {
		const body = await new Response(new Response(JSON.stringify({ meta, chunk: null })).body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer()
		const fetcher = vi.fn(async () => new Response(body, { status: 200 }))
		vi.stubGlobal("fetch", fetcher)
		try {
			const onProgress = vi.fn()
			await loadMeta({ request_id: "req-1", chunk_count: 4 }, onProgress)
			expect(fetcher).toHaveBeenCalledTimes(1)
			expect(onProgress).toHaveBeenCalledWith({ meta, loaded: 0 })
		} finally {
			vi.unstubAllGlobals()
		}
	})
})

describe("opening a named prepared report", () => {
	it("loads the original run and filters through one GET without queueing or polling", async () => {
		const { reportRun, api, state, loadResult } = setup()
		const filters = { from_date: "2025-01-01", to_date: "2025-01-31" }
		api.getPreparedReportResult = vi.fn(async () => ({ ...meta, filters }))
		const onFilters = vi.fn()
		await reportRun.run({}, { preparedReportName: "prepared-1", onFilters })
		expect(api.getPreparedReportResult).toHaveBeenCalledWith("retail-demand", "prepared-1")
		expect(onFilters).toHaveBeenCalledWith(filters)
		expect(api.runReport).not.toHaveBeenCalled()
		expect(api.getReportResult).not.toHaveBeenCalled()
		expect(loadResult).toHaveBeenCalledTimes(1)
		expect([state.status, state.requestId, state.loaded]).toEqual(["ready", "req-1", 3])
	})

	it("shows denied or expired saved results without silently running current filters", async () => {
		const { reportRun, api, state } = setup()
		api.getPreparedReportResult = vi.fn(async () => { throw new Error("This report result has expired") })
		await reportRun.run({}, { preparedReportName: "expired" })
		expect(state.status).toBe("failed")
		expect(state.error.message).toContain("expired")
		expect(api.runReport).not.toHaveBeenCalled()
	})

	it("ignores a late saved response after another report was requested", async () => {
		const { reportRun, api, state } = setup()
		let answer
		api.getPreparedReportResult = vi.fn(() => new Promise((resolve) => { answer = resolve }))
		const onFilters = vi.fn()
		const first = reportRun.run({}, { preparedReportName: "old", onFilters })
		await flush()
		const second = reportRun.run({ customer: "new" })
		answer({ ...meta, filters: { customer: "old" } })
		await Promise.all([first, second])
		expect(onFilters).not.toHaveBeenCalled()
		expect(state.status).toBe("queued")
	})
})
