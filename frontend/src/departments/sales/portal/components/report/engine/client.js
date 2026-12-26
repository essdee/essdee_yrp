import { parseFrappeError } from "@/api/errors"

/** A worker or chunk failure as the error any API call gives. */
export function toError(error) {
	if (error.name === "AbortError") return new DOMException(error.message, "AbortError")
	return error.status ? parseFrappeError({ status: error.status, body: error.body, wasLoggedIn: true }) : new Error(error.message)
}

function createWorker() {
	return new Worker(new URL("./report.worker.js", import.meta.url), { type: "module" })
}

/** The page side of the report worker. A query answered after a newer one was sent resolves to null. */
export function createEngineClient(worker = createWorker()) {
	const pending = new Map()
	let nextId = 0
	let latestQuery = 0

	worker.onmessage = ({ data }) => {
		const entry = pending.get(data.id)
		if (!entry) return
		if (data.progress) return entry.onProgress?.(data.progress)
		pending.delete(data.id)
		if (data.error) entry.reject(toError(data.error))
		else entry.resolve(data.result)
	}

	function send(op, args, onProgress) {
		const id = ++nextId
		return new Promise((resolve, reject) => {
			pending.set(id, { resolve, reject, onProgress })
			// Screen state (sort, filters) is often a Vue proxy, which postMessage cannot clone.
			worker.postMessage({ id, op, args: args === undefined ? args : JSON.parse(JSON.stringify(args)) })
		})
	}

	return {
		load: (args, onProgress) => send("load", args, onProgress),
		async query(args) {
			const ticket = ++latestQuery
			const result = await send("query", args)
			return ticket === latestQuery ? result : null
		},
		rows: (start, count) => send("rows", { start, count }),
		/** Expand or collapse one subtotal row's group. */
		toggle: (row) => send("toggle", { row }),
		expandAll: (expand) => send("expandAll", { expand }),
		/** View positions in display order, for exporting the current view. */
		view: () => send("view"),
		/** Every loaded row's values, for a drill-down's selection. */
		all: () => send("all"),
		/** One group's rows (`_g`), for a drill-down's context. */
		group: (group) => send("group", { group }),
		terminate() {
			worker.terminate()
			for (const entry of pending.values()) entry.reject(new DOMException("Report closed", "AbortError"))
			pending.clear()
		},
	}
}
