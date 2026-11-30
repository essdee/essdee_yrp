import { formatDisplayDate } from "../../../../utils/dateFormat.js"
import { dayCount, getRunningDelay } from "../timeAndAction.js"

const LEAD_COLUMNS = [
	{ key: "lot", label: "Lot", width: 120, kind: "lot" },
	{ key: "item", label: "Style", width: 220 },
	{ key: "season", label: "Season", width: 110 },
	{ key: "master_description", label: "Action Master", width: 230, defaultHidden: true },
	{ key: "product_type", label: "Category", width: 120, defaultHidden: true },
	{ key: "fabric", label: "Fabric", width: 130, defaultHidden: true },
	{ key: "emblishment", label: "Embellishment", width: 130, defaultHidden: true },
	{ key: "sizes", label: "Sizes", width: 140, defaultHidden: true },
	{ key: "production_order", label: "Production Order", width: 140, defaultHidden: true },
	{ key: "assigned_person_name", label: "Assigned To", width: 150, defaultHidden: true },
	{ key: "qty", label: "Planned Qty", width: 100, kind: "number" },
	{ key: "cutting_qty", label: "Cutting Qty", width: 100, kind: "number", defaultHidden: true },
	{ key: "start_date", label: "Start Date", width: 108, kind: "date", defaultHidden: true },
]
const TAIL_COLUMNS = [
	{ key: "end_date", label: "Expected Delivery", width: 120, kind: "date" },
	{ key: "delay", label: "Running Delay", width: 150, kind: "running" },
	{ key: "status", label: "Status", width: 110 },
	{ key: "name", label: "T&A", width: 130, kind: "time-and-action" },
]
const STEP_PARTS = [
	{ field: "planned", label: "Planned", width: 104, kind: "step-date" },
	{ field: "rescheduled", label: "Rescheduled", width: 108, kind: "step-date", defaultHidden: true },
	{ field: "actual", label: "Actual", width: 104, kind: "step-date" },
	{ field: "diff", label: "Diff", width: 64, kind: "step-diff" },
]

/** Sheet columns: Lot facts, then Planned / Rescheduled / Actual / Diff per action in `steps` order, then status. */
export function getSheetColumns(steps) {
	const stepColumns = steps.flatMap(({ action }, index) => STEP_PARTS.map((part) => ({
		...part, key: `${action}::${part.field}`, group: action, band: index % 2,
	})))
	return [...LEAD_COLUMNS, ...stepColumns, ...TAIL_COLUMNS]
}

const stepOf = (column, row) => row.steps?.[column.group] || null

export function cellValue(column, row) {
	return column.group ? stepOf(column, row)?.[column.field] ?? null : row[column.key] ?? null
}

/** Display text of a cell; dates DD-MM-YYYY, a Diff only once the action has an actual date. */
export function cellText(column, row) {
	const value = cellValue(column, row)
	if (column.kind === "step-diff") {
		if (!stepOf(column, row)?.actual) return ""
		const days = Number(value) || 0
		return days > 0 ? `+${days}` : String(days)
	}
	if (column.kind === "running") return getRunningDelay(value).text
	if (value === null || value === "") return ""
	if (column.kind === "date" || column.kind === "step-date") return formatDisplayDate(value, "")
	if (column.kind === "number") return Number(value).toLocaleString("en-IN")
	return String(value)
}

/** Highlight: `late` (actual after the rescheduled date, negative Diff), `overdue` (no actual, date passed), `done`, `early`. */
export function cellTone(column, row, today) {
	if (column.kind === "running") return Number(row.delay) < 0 ? "late" : ""
	const step = stepOf(column, row)
	if (!step) return ""
	if (column.kind === "step-diff") {
		if (!step.actual) return ""
		return step.diff < 0 ? "late" : step.diff > 0 ? "early" : ""
	}
	if (column.field === "actual" && step.actual) return step.actual > step.rescheduled ? "late" : "done"
	if (column.field !== "actual" && !step.actual && step.rescheduled && step.rescheduled < today) return "overdue"
	return ""
}

function diffText(step) {
	if (!step.actual) return "Pending"
	const days = Number(step.diff) || 0
	if (!days) return "On time"
	return `${Math.abs(days)} working ${Math.abs(days) === 1 ? "day" : "days"} ${days < 0 ? "late" : "early"}`
}

/** Hover card content for one action of a row, or null when the T&A has no such action. */
export function stepCard(row, action) {
	const step = row.steps?.[action]
	if (!step) return null
	const lines = [
		{ label: "Planned", value: formatDisplayDate(step.planned) },
		{ label: "Rescheduled", value: formatDisplayDate(step.rescheduled) },
		{ label: "Actual", value: formatDisplayDate(step.actual, "Not done") },
		{ label: "Diff", value: diffText(step) },
		{ label: "Lead time", value: dayCount(Number(step.lead_time) || 0) },
	]
	if (step.reason) lines.push({ label: "Reason", value: step.reason })
	return { title: `${row.lot} · ${action}`, lines }
}
