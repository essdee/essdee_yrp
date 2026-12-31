import { onBeforeUnmount, reactive } from "vue"
import { handleApiError } from "@/api/client"
import { getExportState, getExportUrl, requestExport } from "@/api/reports"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"
import { saveFile } from "@/utils/download"

export const EXPORT_EVENT = "partner_report_export"
export const EXCEL_MAX_ROWS = 1_048_576
/** Sheet rows besides the data: preamble, header and totals. The export job checks the exact count. */
const EXCEL_EXTRA_ROWS = 100
const EXCEL_DATA_ROWS = EXCEL_MAX_ROWS - EXCEL_EXTRA_ROWS
const WAITING = new Set(["requesting", "queued", "running"])
const DEFAULT_API = { requestExport, getExportState }

function isIdentity(view, rowCount) {
	if (view.length !== rowCount) return false
	for (let position = 0; position < view.length; position += 1) if (view[position] !== position) return false
	return true
}

function toBase64(bytes) {
	let text = ""
	for (let start = 0; start < bytes.length; start += 0x8000) text += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
	return btoa(text)
}

/** The screen's row order for the server: base64 of gzip of int32 little-endian deltas; null when it is the report's own order. */
export async function encodeView(view, rowCount) {
	if (isIdentity(view, rowCount)) return null
	const deltas = new DataView(new ArrayBuffer(view.length * 4))
	for (let position = 0; position < view.length; position += 1) deltas.setInt32(position * 4, view[position] - (position ? view[position - 1] : 0), true)
	const stream = new Blob([deltas]).stream().pipeThrough(new CompressionStream("gzip"))
	return toBase64(new Uint8Array(await new Response(stream).arrayBuffer()))
}

/** Save the finished file; a refused download shows the server's error like any API call. */
export function downloadExport(exportId, filename, options) {
	return saveFile(getExportUrl(exportId), filename, options)
}

/**
 * One report screen's export: requesting -> queued -> running (percent) -> done (file saved) or failed.
 * Socket events carry only an export ID; re-read once on an event or socket (re)connect.
 */
export function createReportExport({ socket, api = DEFAULT_API, download = downloadExport, notify = handleApiError, toast = null }) {
	const state = reactive({ status: "idle", exportId: null, fileFormat: null, percent: 0, error: null })
	let finishing = null
	let snapshot = 0

	const isWaiting = () => WAITING.has(state.status)

	async function apply(payload) {
		if (!payload || payload.export_id !== state.exportId || !isWaiting()) return
		state.percent = payload.percent ?? state.percent
		if (payload.status === "done") return finish(payload)
		state.status = payload.status
		if (payload.status === "failed") fail(payload.error)
	}

	async function finish(payload) {
		if (finishing === payload.export_id) return
		finishing = payload.export_id
		try {
			await download(payload.export_id, payload.filename)
			Object.assign(state, { status: "done", percent: 100 })
			toast?.success("Export ready", payload.filename)
		} catch (error) {
			state.status = "failed"
			notify(error)
		}
	}

	function fail(error) {
		state.error = error
		const reference = error?.reference ? ` (Reference: ${error.reference})` : ""
		toast?.error("Export failed", `${error?.message ?? "The export could not be created."}${reference}`)
	}

	async function resync() {
		const exportId = state.exportId
		if (!exportId || !isWaiting() || finishing) return
		const current = ++snapshot
		const isLatest = () => current === snapshot && exportId === state.exportId && isWaiting() && !finishing
		let payload
		try {
			payload = await api.getExportState(exportId)
		} catch (error) {
			if (!isLatest() || error?.name === "AbortError") return
			// Keep the export recoverable after a transient snapshot failure.
			if (error?.isNotFound || error?.isPermission || error?.isSessionExpired) state.status = "failed"
			notify(error)
			return
		}
		if (isLatest()) await apply(payload)
	}

	const onEvent = (payload) => (payload?.export_id === state.exportId ? resync() : undefined)
	const onConnect = () => resync()
	const listeners = { [EXPORT_EVENT]: onEvent, connect: onConnect }
	for (const [event, handler] of Object.entries(listeners)) socket.on(event, handler)

	/** Start one export of what the screen shows (Fusion); `getView` gives the screen's row order, `reportRows` the report's own row count. Omit `getView` to export all stored rows in server order. */
	async function start({ requestId, fileFormat, isGrouped, reportRows, getView }) {
		if (isWaiting()) return
		snapshot += 1
		Object.assign(state, { status: "requesting", exportId: null, fileFormat, percent: 0, error: null })
		finishing = null
		try {
			const view = getView ? await encodeView(await getView(), reportRows) : null
			const payload = await api.requestExport(requestId, { fileFormat, view, isGrouped })
			Object.assign(state, { exportId: payload.export_id, status: "queued" })
			await resync()
		} catch (error) {
			state.status = "failed"
			notify(error)
		}
	}

	function dispose() {
		snapshot += 1
		for (const [event, handler] of Object.entries(listeners)) socket.off(event, handler)
		state.exportId = null
	}

	return { state, start, dispose }
}

/** `createReportExport` on the shared page socket, released when the component unmounts. */
export function useReportExport() {
	const socket = acquireSocket(useBootStore().socket)
	const reportExport = createReportExport({ socket, toast: useToastStore() })
	onBeforeUnmount(() => {
		reportExport.dispose()
		releaseSocket()
	})
	return reportExport
}

const BUTTONS = { xlsx: { label: "XLSX", icon: "fileSpreadsheet" }, csv: { label: "CSV", icon: "fileText" }, pdf: { label: "PDF", icon: "fileDown" } }

/** Fusion's separate XLSX and PDF buttons for the formats the server offers; past Excel's row limit XLSX becomes CSV. */
export function getExportButtons(formats, rows) {
	const tooBig = rows > EXCEL_DATA_ROWS && formats.includes("csv")
	const shown = [formats.includes("xlsx") && (tooBig ? "csv" : "xlsx"), formats.includes("pdf") && "pdf"].filter(Boolean)
	return shown.map((format) => ({ format, ...BUTTONS[format], limit: getRowLimitMessage(format, rows) }))
}

/** Why a format cannot take this many rows, or "". */
export function getRowLimitMessage(fileFormat, rows) {
	if (fileFormat === "xlsx" && rows > EXCEL_DATA_ROWS) return "Excel holds at most 1,048,576 rows. Use CSV instead."
	return ""
}
