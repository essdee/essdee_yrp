import { loadResultChunks } from "./chunks"
import { createEngine } from "./engine"

/** The report's rows live only here; the page asks for queries and visible windows. */
const engine = createEngine()
let loadTicket = 0

const handlers = {
	/** Load a finished run; chunk 0's meta goes to the page first as progress. */
	async load({ requestId, chunkCount }, progress) {
		const ticket = ++loadTicket
		const checkCurrent = () => {
			if (ticket !== loadTicket) throw new DOMException("Report load superseded", "AbortError")
		}
		await loadResultChunks(requestId, chunkCount, {
			onMeta(meta) {
				checkCurrent()
				engine.reset({ columns: meta.columns, rowCount: meta.row_count, spans: meta.spans })
				progress({ meta, loaded: 0 })
			},
			onChunk(chunk) {
				checkCurrent()
				progress({ loaded: engine.append(chunk) })
			},
		})
		engine.finish()
		return { loaded: engine.loaded }
	},
	query: (args) => engine.query(args),
	toggle: (args) => engine.toggle(args),
	expandAll: (args) => engine.expandAll(args),
	rows: ({ start, count }) => engine.getRows(start, count),
	view: () => engine.getView(),
	all: () => engine.getAll(),
	group: ({ group }) => engine.getGroup(group),
}

function serializeError(error) {
	return { name: error?.name, message: String(error?.message ?? error), status: error?.status, body: error?.body }
}

self.onmessage = async ({ data: { id, op, args } }) => {
	try {
		const result = await handlers[op](args, (progress) => self.postMessage({ id, progress }))
		self.postMessage({ id, result })
	} catch (error) {
		self.postMessage({ id, error: serializeError(error) })
	}
}
