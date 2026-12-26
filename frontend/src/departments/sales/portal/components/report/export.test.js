import { describe, expect, it, vi } from "vitest"
import { FrappeError } from "@/api/errors"
import { createReportExport, downloadExport, encodeView, EXPORT_EVENT, getExportButtons, getRowLimitMessage } from "./export"

async function decodeView(encoded) {
	const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
	const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
	const data = new DataView(await new Response(stream).arrayBuffer())
	const positions = []
	for (let offset = 0, last = 0; offset < data.byteLength; offset += 4) positions.push((last += data.getInt32(offset, true)))
	return positions
}

function fakeSocket(connected = true) {
	const handlers = {}
	return {
		connected,
		on: (event, handler) => (handlers[event] = handler),
		off: vi.fn((event) => delete handlers[event]),
		emit: (event, payload) => handlers[event]?.(payload),
	}
}

function setup({ connected = true, states = [] } = {}) {
	const socket = fakeSocket(connected)
	const queue = [...states]
	const api = {
		requestExport: vi.fn(async () => ({ export_id: "exp-1", status: "queued", percent: 0 })),
		getExportState: vi.fn(async () => queue.shift() ?? { export_id: "exp-1", status: "queued", percent: 0 }),
	}
	const download = vi.fn(async () => {})
	const notify = vi.fn()
	const toast = { success: vi.fn(), error: vi.fn() }
	const reportExport = createReportExport({ socket, api, download, notify, toast })
	return { socket, api, download, notify, toast, reportExport, state: reportExport.state }
}

const options = { requestId: "req-1", fileFormat: "xlsx", isGrouped: true, reportRows: 3, getView: async () => Uint32Array.from([0, 1, 2]) }
const done = { export_id: "exp-1", status: "done", percent: 100, filename: "Retail_Demand.xlsx" }

describe("export view index", () => {
	it("sends nothing for the report's own order", async () => {
		expect(await encodeView(Uint32Array.from([0, 1, 2]), 3)).toBeNull()
	})

	it("round-trips a sorted or filtered view as gzip deltas", async () => {
		const view = Uint32Array.from([4, 0, 3, 1])
		expect(await decodeView(await encodeView(view, 5))).toEqual([4, 0, 3, 1])
	})

	it("encodes a large view compactly", async () => {
		const view = Uint32Array.from({ length: 200_000 }, (_, index) => 199_999 - index)
		const encoded = await encodeView(view, 200_000)
		expect(encoded.length).toBeLessThan(10_000)
		expect((await decodeView(encoded)).slice(0, 3)).toEqual([199_999, 199_998, 199_997])
	})
})

describe("report export state", () => {
	it("requests the export with the current view and downloads once done", async () => {
		const { reportExport, state, api, socket, download, toast } = setup()
		await reportExport.start({ ...options, getView: async () => Uint32Array.from([2, 0, 1]) })
		const [, args] = api.requestExport.mock.calls[0]
		expect(await decodeView(args.view)).toEqual([2, 0, 1])
		expect(args).toMatchObject({ fileFormat: "xlsx", isGrouped: true })
		expect(args).not.toHaveProperty("scope")
		socket.emit(EXPORT_EVENT, { export_id: "other", status: "done", filename: "x" })
		api.getExportState.mockResolvedValueOnce({ export_id: "exp-1", status: "running", percent: 40 })
		await socket.emit(EXPORT_EVENT, { export_id: "exp-1" })
		expect([state.status, state.percent]).toEqual(["running", 40])
		api.getExportState.mockResolvedValueOnce(done)
		await socket.emit(EXPORT_EVENT, { export_id: "exp-1" })
		expect(download).toHaveBeenCalledExactlyOnceWith("exp-1", "Retail_Demand.xlsx")
		expect(state.status).toBe("done")
		expect(toast.success).toHaveBeenCalled()
	})

	it("downloads a run that finished before the request returned", async () => {
		const { reportExport, api, download, state } = setup({ states: [done] })
		api.requestExport.mockResolvedValueOnce(done)
		await reportExport.start(options)
		expect(download).toHaveBeenCalledExactlyOnceWith("exp-1", "Retail_Demand.xlsx")
		expect(state.status).toBe("done")
	})

	it("sends the filtered rows when the screen shows the report's first rows only", async () => {
		const { reportExport, api } = setup()
		await reportExport.start({ ...options, reportRows: 10, getView: async () => Uint32Array.from([0, 1]) })
		expect(await decodeView(api.requestExport.mock.calls[0][1].view)).toEqual([0, 1])
	})

	it("sends no view when the screen shows the report's own order", async () => {
		const { reportExport, api } = setup()
		await reportExport.start(options)
		expect(api.requestExport.mock.calls[0][1].view).toBeNull()
	})

	it("shows a failed export with its reference", async () => {
		const { reportExport, state, socket, api, toast, download } = setup()
		await reportExport.start(options)
		api.getExportState.mockResolvedValueOnce({ export_id: "exp-1", status: "failed", error: { message: "The report could not be generated.", reference: "ERR-1" } })
		await socket.emit(EXPORT_EVENT, { export_id: "exp-1" })
		expect(state.status).toBe("failed")
		expect(toast.error).toHaveBeenCalledWith("Export failed", "The report could not be generated. (Reference: ERR-1)")
		expect(download).not.toHaveBeenCalled()
	})

	it("waits without polling and picks up a missed event once on reconnect", async () => {
		vi.useFakeTimers()
		try {
			const { reportExport, state, api, socket, download } = setup({ connected: false, states: [{ export_id: "exp-1", status: "queued" }, done] })
			await reportExport.start(options)
			expect(state.status).toBe("queued")
			socket.emit("disconnect")
			socket.emit("connect_error")
			await vi.advanceTimersByTimeAsync(120_000)
			expect(api.getExportState).toHaveBeenCalledTimes(1)
			await socket.emit("connect")
			expect(api.getExportState).toHaveBeenCalledTimes(2)
			expect(download).toHaveBeenCalledOnce()
			expect(state.status).toBe("done")
		} finally {
			vi.useRealTimers()
		}
	})

	it("hands a refused request to the error toast", async () => {
		const { reportExport, state, api, notify } = setup()
		const error = new Error("Excel holds at most 1,048,576 rows")
		api.requestExport.mockRejectedValueOnce(error)
		await reportExport.start(options)
		expect(state.status).toBe("failed")
		expect(notify).toHaveBeenCalledWith(error)
	})


	it.each([403, 404])("stops after a terminal snapshot HTTP %s", async (status) => {
		const { reportExport, state, api, socket } = setup()
		api.getExportState.mockRejectedValueOnce(new FrappeError("Unavailable", { status }))
		await reportExport.start(options)
		expect(state.status).toBe("failed")
		await socket.emit("connect")
		expect(api.getExportState).toHaveBeenCalledTimes(1)
	})

	it("ignores a pending snapshot rejection after disposal", async () => {
		const { reportExport, state, api, socket, notify } = setup()
		await reportExport.start(options)
		let rejectRead
		api.getExportState.mockImplementationOnce(() => new Promise((_, reject) => { rejectRead = reject }))
		const pending = socket.emit("connect")
		reportExport.dispose()
		rejectRead(new Error("late failure"))
		await pending
		expect(state.status).toBe("queued")
		expect(notify).not.toHaveBeenCalled()
	})

	it.each(["connect", EXPORT_EVENT])("recovers a transient snapshot error on %s", async (event) => {
		const { reportExport, state, api, socket, notify } = setup()
		const error = new Error("temporary network failure")
		api.getExportState.mockRejectedValueOnce(error)
		await reportExport.start(options)
		expect(state.status).toBe("queued")
		expect(notify).toHaveBeenCalledWith(error)
		api.getExportState.mockResolvedValueOnce(done)
		await socket.emit(event, { export_id: "exp-1" })
		expect(state.status).toBe("done")
	})

	it.each(["queued", "done"])("ignores an older snapshot rejection after a newer %s snapshot", async (status) => {
		const { reportExport, state, api, socket, notify } = setup()
		await reportExport.start(options)
		let rejectOld
		api.getExportState.mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject }))
		const older = socket.emit(EXPORT_EVENT, { export_id: "exp-1" })
		api.getExportState.mockResolvedValueOnce({ ...done, status })
		await socket.emit("connect")
		rejectOld(new Error("old failure"))
		await older
		expect(state.status).toBe(status === "done" ? "done" : status)
		expect(state.error).toBeNull()
		expect(notify).not.toHaveBeenCalled()
	})

	it("ignores an older successful snapshot after newer progress", async () => {
		const { reportExport, state, api, socket } = setup()
		await reportExport.start(options)
		let resolveOld
		api.getExportState.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
		const older = socket.emit(EXPORT_EVENT, { export_id: "exp-1" })
		api.getExportState.mockResolvedValueOnce({ ...done, status: "running", percent: 70 })
		await socket.emit("connect")
		resolveOld({ ...done, status: "queued", percent: 0 })
		await older
		expect(state.status).toBe("running")
	})

	it("stops listening when disposed", () => {
		const { reportExport, socket } = setup()
		reportExport.dispose()
		expect(socket.off).toHaveBeenCalledWith(EXPORT_EVENT, expect.any(Function))
	})
})

describe("export download and limits", () => {
	it("turns a refused download into a Frappe error", async () => {
		const fetcher = async () => new Response(JSON.stringify({ exc_type: "PermissionError", _server_messages: JSON.stringify([JSON.stringify({ message: "This export belongs to another user" })]) }), { status: 403 })
		await expect(downloadExport("exp-1", "x.xlsx", { fetcher })).rejects.toMatchObject({ name: "FrappeError", message: "This export belongs to another user" })
	})

	it("saves the file under the export's name", async () => {
		const link = { click: vi.fn(), remove: vi.fn() }
		const document = { createElement: () => link, body: { append: vi.fn() } }
		globalThis.URL.createObjectURL = vi.fn(() => "blob:x")
		globalThis.URL.revokeObjectURL = vi.fn()
		await downloadExport("exp-1", "Retail_Demand.xlsx", { fetcher: async () => new Response("data"), document })
		expect(link).toMatchObject({ href: "blob:x", download: "Retail_Demand.xlsx" })
		expect(link.click).toHaveBeenCalled()
	})

	it("explains PDF and Excel row limits", () => {
		expect(getRowLimitMessage("pdf", 5_001)).toBe("")
		expect(getRowLimitMessage("pdf", 5_000)).toBe("")
		expect(getRowLimitMessage("xlsx", 1_048_576)).toContain("Use CSV")
		expect(getRowLimitMessage("csv", 2_000_000)).toBe("")
	})
})

describe("export buttons", () => {
	const formats = (buttons) => buttons.map((button) => button.format)

	it("shows Fusion's separate XLSX and PDF buttons for the formats offered", () => {
		expect(formats(getExportButtons(["xlsx", "csv"], 10))).toEqual(["xlsx"])
		expect(getExportButtons(["xlsx", "csv", "pdf"], 10).map((button) => button.label)).toEqual(["XLSX", "PDF"])
		expect(getExportButtons([], 10)).toEqual([])
	})

	it("offers CSV past Excel's row limit without capping PDF reports", () => {
		expect(formats(getExportButtons(["xlsx", "csv"], 1_048_560))).toEqual(["csv"])
		expect(formats(getExportButtons(["xlsx", "csv"], 1_048_476))).toEqual(["xlsx"])
		const [xlsx] = getExportButtons(["xlsx"], 1_048_560)
		expect([xlsx.format, Boolean(xlsx.limit)]).toEqual(["xlsx", true])
		const [, pdf] = getExportButtons(["xlsx", "csv", "pdf"], 5_001)
		expect(pdf.limit).toBe("")
	})
})

it("exports all stored rows without constructing a client view", async () => {
	const { reportExport, api } = setup()
	await reportExport.start({ requestId: "all-orders", fileFormat: "xlsx", isGrouped: false })
	expect(api.requestExport).toHaveBeenCalledWith("all-orders", { fileFormat: "xlsx", view: null, isGrouped: false })
	reportExport.dispose()
})
