import { onBeforeUnmount, reactive } from "vue"
import { handleApiError } from "@/api/client"
import { cancelReport, getPreparedReportResult, getReportResult, runReport } from "@/api/reports"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"
import { loadResultChunks } from "./engine/chunks"
import { toError } from "./engine/client"

export const REPORT_EVENT = "partner_report_update"
const WAITING = new Set(["submitting", "queued", "running"])
const DEFAULT_API = { runReport, cancelReport, getReportResult, getPreparedReportResult }

/** A loader for screens without the report grid (tiles, charts, small lists): chunk 0's meta, and with
 * `onChunk` every chunk's rows; without it only chunk 0 is read. */
export function createPageLoader(onChunk = null) {
	return async (run, onProgress) => {
		const handlers = { onMeta: (meta) => onProgress({ meta, loaded: 0 }), onChunk: onChunk ?? (() => {}) }
		try {
			await loadResultChunks(run.request_id, onChunk ? run.chunk_count : 0, handlers)
		} catch (error) {
			throw toError(error)
		}
	}
}

export const loadMeta = createPageLoader()

/**
 * One report screen's run: idle -> submitting -> queued -> running -> loading -> ready,
 * or failed / cancelled / expired; `reset` goes back to idle. A user action is one POST: it replaces the
 * screen's waiting run. Socket events carry the state (`chunk_count` once done, `error` once failed); events
 * that arrive while the POST is out are kept and replayed for its run. Only a reconnect re-reads the run.
 * `loadResult(run, onProgress)` fetches the finished result; `onProgress({meta, loaded})` gives chunk 0's meta
 * (`state.result`) and the loaded row count.
 */
export function createReportRun({ report, socket, loadResult = loadMeta, api = DEFAULT_API, notify = handleApiError }) {
	const state = reactive({ status: "idle", requestId: null, result: null, error: null, loaded: 0, isLive: Boolean(socket.connected) })
	let ticket = 0
	let snapshot = 0
	let loadingFor = null
	let submission = Promise.resolve(null)
	let buffered = []
	let missedEvents = false
	let exportFormats = []

	const isCurrent = (requestId) => Boolean(requestId) && requestId === state.requestId
	const isWaiting = () => Boolean(state.requestId) && WAITING.has(state.status)
	/** The screen's unfinished run id; while a POST is out, the id it answers with. */
	const getWaitingId = () => (state.status === "submitting" ? submission : Promise.resolve(isWaiting() ? state.requestId : null))

	function fail(error) {
		if (error?.name === "AbortError") return
		if (state.requestId && error?.isNotFound) {
			state.status = "expired"
			return
		}
		state.status = "failed"
		state.error = { message: error?.message ?? String(error), reference: "" }
		notify(error)
	}

	async function load(run) {
		if (loadingFor === run.request_id) return
		loadingFor = run.request_id
		Object.assign(state, { status: "loading", loaded: 0, error: null })
		try {
			await loadResult({ ...run, export_formats: exportFormats }, ({ meta, loaded }) => {
				if (!isCurrent(run.request_id)) return
				if (meta) state.result = meta
				state.loaded = loaded
			})
			if (isCurrent(run.request_id)) state.status = "ready"
		} catch (error) {
			if (isCurrent(run.request_id)) fail(error)
		}
	}

	function apply(payload) {
		if (!isCurrent(payload?.request_id) || !isWaiting()) return
		if (payload.status === "done") return load(payload)
		if (payload.status === "queued" && state.status === "running") return
		state.status = payload.status
		state.error = payload.status === "failed" ? payload.error : null
	}

	async function resync() {
		const requestId = state.requestId
		if (!isWaiting()) return
		const current = ++snapshot
		const isLatest = () => current === snapshot && isCurrent(requestId) && isWaiting()
		let payload
		try {
			payload = await api.getReportResult(requestId)
		} catch (error) {
			if (!isLatest() || error?.name === "AbortError") return
			// A failed read does not mean the server's report failed. The next reconnect or event moves on.
			if (error?.isNotFound || error?.isPermission || error?.isSessionExpired) fail(error)
			else notify(error)
			return
		}
		if (isLatest()) await apply(payload)
	}

	const onEvent = (payload) => (state.status === "submitting" ? buffered.push(payload) : apply(payload))
	const onConnect = () => {
		state.isLive = true
		if (state.status === "submitting") missedEvents = true
		else return resync()
	}
	const onDisconnect = () => {
		state.isLive = false
	}
	const listeners = { [REPORT_EVENT]: onEvent, connect: onConnect, disconnect: onDisconnect, connect_error: onDisconnect }
	for (const [event, handler] of Object.entries(listeners)) socket.on(event, handler)

	async function start(current, response) {
		if (current !== ticket) return
		const events = buffered
		const isResyncNeeded = missedEvents
		Object.assign(state, { requestId: response.request_id, status: "queued" })
		exportFormats = response.export_formats ?? []
		buffered = []
		missedEvents = false
		await apply(response)
		for (const event of events) await apply(event)
		if (isResyncNeeded) await resync()
	}

	/** Start a run in one POST, or open a named saved result with one GET and its original filters. */
	function run(filters, { force = false, preparedReportName = null, onFilters = null } = {}) {
		const current = ++ticket
		snapshot += 1
		const previous = getWaitingId()
		Object.assign(state, { status: "submitting", requestId: null, result: null, error: null, loaded: 0 })
		loadingFor = null
		buffered = []
		missedEvents = false
		const request = previous.then((replaces) => preparedReportName
			? api.getPreparedReportResult(report, preparedReportName)
			: api.runReport(report, filters, { force, replaces }))
		submission = request.then((response) => response.request_id, () => null)
		return request.then(
			(response) => {
				if (current === ticket && preparedReportName) onFilters?.(response.filters)
				return start(current, response)
			},
			(error) => current === ticket && fail(error),
		)
	}

	async function cancel() {
		if (!isWaiting()) return
		const requestId = state.requestId
		try {
			await apply(await api.cancelReport(requestId))
		} catch (error) {
			if (isCurrent(requestId)) fail(error)
		}
	}

	/** Back to idle with nothing shown (a report waiting for a required choice); a waiting run is cancelled. */
	async function reset() {
		ticket += 1
		snapshot += 1
		const waiting = getWaitingId()
		loadingFor = null
		buffered = []
		Object.assign(state, { status: "idle", requestId: null, result: null, error: null, loaded: 0 })
		const requestId = await waiting
		if (requestId) await api.cancelReport(requestId).catch(() => {})
	}

	function dispose() {
		ticket += 1
		snapshot += 1
		for (const [event, handler] of Object.entries(listeners)) socket.off(event, handler)
		state.requestId = null
	}

	return { state, run, cancel, reset, dispose }
}

/** `createReportRun` on the shared page socket, released when the component unmounts. */
export function useReportRun(report, loadResult) {
	const socket = acquireSocket(useBootStore().socket)
	const reportRun = createReportRun({ report, socket, loadResult })
	onBeforeUnmount(() => {
		reportRun.dispose()
		releaseSocket()
	})
	return reportRun
}
