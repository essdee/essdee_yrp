export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/** Create defaults to the current month and year. */
export function getDefaultPeriod(today = new Date()) {
	return { month: MONTHS[today.getMonth()], year: String(today.getFullYear()) }
}

/** Case-insensitive match of `txt` on any of the given fields. */
export function matches(row, txt, fields) {
	const needle = String(txt ?? "").trim().toLowerCase()
	return !needle || fields.some((field) => String(row[field] ?? "").toLowerCase().includes(needle))
}

export const LOCATION_FIELDS = ["supplier_name", "name"]

/** A location's staff as one line of names. */
export function getAssigneeNames(location) {
	return (location.assignees ?? []).map((assignee) => assignee.full_name || assignee.user).join(", ")
}

/** Colour band of a level % or progress: green from 80, orange from 60, red below 60, nil when not audited (null).
 * The PDF report uses the same bands (`scoring.percent_band`). */
export function getPercentBand(percent) {
	if (percent === null || percent === undefined) return "nil"
	if (percent >= 80) return "green"
	return percent >= 60 ? "orange" : "red"
}

/** A % shown as a tinted chip. */
export const PERCENT_BAND_CLASSES = {
	green: "bg-surface-green-1 text-ink-green-3",
	orange: "bg-surface-orange-1 text-ink-orange-3",
	red: "bg-surface-red-1 text-ink-red-4",
	nil: "bg-surface-gray-1 text-ink-gray-5",
}
/** A progress bar's fill. */
export const PERCENT_BAR_CLASSES = { green: "bg-surface-green-3", orange: "bg-surface-orange-3", red: "bg-surface-red-5", nil: "" }
/** A % shown as plain text. */
export const PERCENT_TEXT_CLASSES = { green: "text-ink-green-3", orange: "text-ink-orange-3", red: "text-ink-red-4", nil: "text-ink-gray-5" }

/** A location the managers marked Not Audited: no score or level. */
export const NOT_AUDITED = "Not Audited"

export const formatPercent = (percent) => (percent === null || percent === undefined ? "–" : `${percent}%`)
/** The current level: the lowest level not complete; none left when every level is. */
export const formatCurrentLevel = (level) => (level ? `L${level}` : "All levels completed")
/** The current level on a small chip. */
export const formatCurrentLevelShort = (level) => (level ? `L${level}` : "All")

/** Growth ▲ or decline ▼ against the previous month; null when there is no previous audit. */
export function formatChange(change) {
	if (change === null || change === undefined) return "–"
	if (change > 0) return `▲ +${change}%`
	return change < 0 ? `▼ ${change}%` : "no change"
}

export const ANSWER = "EYP Inventory Audit Answer"
/** A row of a location's sample stock count; its own record, read again on Frappe's list_update. */
export const SAMPLE_COUNT = "EYP Inventory Audit Sample Count"

/** Physical - system, rounded to 3 places: signed, "0" when they tie up. */
export const formatDifference = (difference) => {
	const rounded = Number(Number(difference || 0).toFixed(3))
	return rounded > 0 ? `+${rounded}` : String(rounded)
}

/** Answer statuses: the stored value, its button label, icon and report pill colours. */
export const ANSWER_STATUSES = [
	{ value: "Complete", label: "Complete", icon: "circleCheck", pill: "bg-surface-green-1 text-ink-green-3" },
	{ value: "Partial", label: "Partial", icon: "circleHalf", pill: "bg-surface-amber-1 text-ink-amber-3" },
	{ value: "Not Done", label: "Not Done", icon: "circleX", pill: "bg-surface-red-1 text-ink-red-4" },
	{ value: "N/A", label: "N/A", icon: "ban", pill: "bg-surface-gray-2 text-ink-gray-7" },
]
/** Does not apply: needs a reason (saved as the question's comment) and is left out of the score. */
export const NOT_APPLICABLE = "N/A"

/** The recorder format the browser supports, as MediaRecorder mime type and file extension. */
export function getRecorderFormat(isSupported = globalThis.MediaRecorder?.isTypeSupported?.bind(globalThis.MediaRecorder)) {
	const formats = [
		["audio/webm;codecs=opus", "webm"],
		["audio/webm", "webm"],
		["audio/mp4", "m4a"],
		["audio/ogg;codecs=opus", "ogg"],
	]
	const found = isSupported ? formats.find(([type]) => isSupported(type)) : null
	return found ? { mimeType: found[0], extension: found[1] } : { mimeType: "", extension: "webm" }
}

/** "m:ss" for a recording's elapsed seconds. */
export function formatElapsed(seconds) {
	const whole = Math.max(0, Math.floor(seconds))
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`
}

/** The text of a check as the Physical Audit Form prints it: code, title, guidance, steps and what each status means. */
export const FORM_FIELDS = ["code", "question", "description", "steps", "complete_means", "partial_means", "not_done_means"]

/** Settings > questions in display order for save_audit_level_questions; a saved row left out would be deactivated. */
export function toQuestionsPayload(rows) {
	return rows.map((row) => ({
		name: row.name || null,
		...Object.fromEntries(FORM_FIELDS.map((field) => [field, String(row[field] ?? "").trim()])),
		proof_mandatory: row.proof_mandatory ? 1 : 0,
		is_active: row.is_active ? 1 : 0,
	}))
}
