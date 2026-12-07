export const AUTOSAVE_DELAY = 800
export const CUTTING_TYPES = ["Machine", "Manual"]

/** The Winter machine / Winter Manual sheet columns; inputs are edited in place, the rest is read or computed by the server; `blankZero`: 0 is stored for a blank.
 * Cutting Qty is the Lot's actual cut qty; Cutting Duration = Planned Qty ÷ Target.
 * Planned Cutting Start is typed only on the queue's first T&A (`is_cutting_start`) and saved as `fixed_cutting_start_date`. */
export const CUTTING_COLUMNS = [
	{ key: "cutting_type", label: "Cutting Type", width: 118, editable: true, input: "select" },
	{ key: "cutting_priority", label: "Serial No", width: 110, kind: "number", blankZero: true, editable: true, input: "number" },
	{ key: "cutting_qty", label: "Cutting Qty", width: 108, kind: "number" },
	{ key: "cutting_target", label: "Cutting Target / Day", width: 108, kind: "number", blankZero: true, editable: true, input: "number" },
	{ key: "cutting_duration", label: "Cutting Duration", width: 104, kind: "duration", blankZero: true },
	{ key: "planned_cutting_start_date", label: "Planned Cutting Start", width: 150, kind: "date", input: "date", startInput: true, saveAs: "fixed_cutting_start_date" },
	{ key: "planned_cutting_end_date", label: "Planned Cutting End", width: 116, kind: "date" },
	{ key: "planned_cutting_dispatch_date", label: "Planned Cutting Dispatch", width: 116, kind: "date" },
]

/** Value saved for what the user typed or picked; blank is null. */
export function cuttingInputValue(column, raw) {
	if (raw === "" || raw === null || raw === undefined) return null
	return column.input === "number" ? Number(raw) : raw
}

export const isCuttingInput = (column, row) => Boolean(column.editable || (column.startInput && row?.is_cutting_start))
export const cuttingSaveField = (column) => column.saveAs || column.key

const COMPUTED_KEYS = [...CUTTING_COLUMNS.filter((column) => !column.editable).map((column) => column.key), "cutting_priority", "is_cutting_start"]

/** Copy the server's computed cutting fields and renumbered Serial No onto the matching rows, in place; other inputs stay as the user typed them. */
export function mergeCuttingRows(rows, replyRows) {
	const byName = new Map((replyRows || []).map((row) => [row.name, row]))
	for (const row of rows) {
		const reply = byName.get(row.name)
		if (reply) COMPUTED_KEYS.forEach((key) => { if (key in reply) row[key] = reply[key] })
	}
	return rows
}

export function savingLabel(state) {
	const values = Object.values(state)
	if (values.includes("error")) return "Not saved"
	if (values.includes("saving") || values.includes("pending")) return "Saving…"
	return values.length ? "All changes saved" : ""
}

/**
 * Debounced autosave per T&A: edits made within `delay` ms of each other go out as one save; an edit made
 * while a save is in flight waits for it; `settle()` sends everything queued. `state[name]` is pending, saving, saved or error.
 */
export function createAutosave({ save, onSaved = () => {}, onError = () => {}, state = {}, delay = AUTOSAVE_DELAY }) {
	const pending = {}
	const timers = {}
	const inFlight = {}

	function queue(name, field, value) {
		pending[name] = { ...pending[name], [field]: value }
		state[name] = "pending"
		clearTimeout(timers[name])
		timers[name] = setTimeout(() => send(name), delay)
	}

	/** Sends `name`'s queued edits now; resolves once its saves, and any edit made meanwhile, are done. */
	function send(name) {
		clearTimeout(timers[name])
		delete timers[name]
		if (!inFlight[name] && pending[name]) inFlight[name] = drain(name)
		return inFlight[name] || Promise.resolve()
	}

	async function drain(name) {
		try {
			while (pending[name] && !timers[name]) await saveOnce(name)
		} finally {
			delete inFlight[name]
		}
	}

	async function saveOnce(name) {
		const values = pending[name]
		delete pending[name]
		state[name] = "saving"
		try {
			onSaved(await save(name, values), name)
			state[name] = pending[name] ? "pending" : "saved"
		} catch (error) {
			state[name] = "error"
			onError(name, error)
		}
	}

	/** Sends every queued edit now; resolves once nothing is saving. */
	const settle = () => Promise.all(Object.keys({ ...pending, ...inFlight }).map(send))

	return { queue, settle, state }
}
