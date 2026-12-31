import { getCustomPrintButtons } from "../../utils/customPrintButtons.js"
import { buildPrintUrl } from "../../utils/printUrl.js"

export const BULK_WORK_ORDER_DOCTYPE = "SD YRP Bulk Work Order"

export const BULK_PRINT_FORMATS = Object.freeze({
	deliverables: "Essdee Bulk WO Deliverables",
	receivables: "Essdee Bulk WO Receivables",
	challans: "Essdee Bulk WO Delivery Challans",
})

export const BULK_HEADER_REQUIRED = Object.freeze([
	["wo_date", "WO Date"],
	["supplier", "Supplier"],
	["process_name", "Process"],
	["source_location", "Source Stock Location"],
	["planned_start_date", "Planned Start"],
	["planned_end_date", "Planned End"],
	["expected_delivery_date", "Expected Delivery"],
])

const SEND_FOR_APPROVAL = "Send for Approval"
const APPROVE = "Approve"

/** Labels of the required header fields that are still empty. */
export function missingHeaderFields(values = {}) {
	return BULK_HEADER_REQUIRED.filter(([fieldname]) => !String(values[fieldname] ?? "").trim()).map(([, label]) => label)
}

/** Process Cost chip state of a lot row: approved, pending, draft or missing. */
export function processCostState(row = {}) {
	if (row.process_cost_status === "Approved") return "approved"
	if (row.process_cost_status !== "Pending") return "missing"
	return row.process_cost_detail?.workflow_state === "Draft" ? "draft" : "pending"
}

/** Workflow steps the server lets this user run for `label` (Send for Approval or Approve), or null. */
export function processCostSteps(row = {}, label) {
	return (row.process_cost_actions || []).find((action) => action.label === label)?.actions || null
}

export function canSendForApproval(row) { return Boolean(processCostSteps(row, SEND_FOR_APPROVAL)) }

export function canApprove(row) { return Boolean(processCostSteps(row, APPROVE)) }

/** Every reason the Submit pre-check stops, in lot order. Stock is checked by the server on submit. */
export function lotProblems(lots = []) {
	return lots.flatMap((row) => {
		const problems = []
		const cost = processCostState(row)
		if (!row.calc_input) problems.push({ row, kind: "Not calculated", text: "has no calculated quantities.", action: "calculate", label: "Calculate" })
		if (cost === "missing") problems.push({ row, kind: "Cost missing", text: "has no Process Cost for this Process and Supplier.", action: "create_cost", label: "Create Process Cost" })
		if (cost === "draft") problems.push({ row, kind: "Cost not sent", text: `Process Cost ${row.process_cost} is a draft.`, ...costFix(row) })
		if (cost === "pending") problems.push({ row, kind: "Cost unapproved", text: `Process Cost ${row.process_cost} is waiting for approval.`, ...costFix(row) })
		return problems
	})
}

function costFix(row) {
	if (canApprove(row)) return { action: "approve", label: APPROVE }
	if (canSendForApproval(row)) return { action: "send", label: SEND_FOR_APPROVAL }
	return { action: "", label: "" }
}

export function plannedUnit(row = {}) { return row.calc_kind === "Fabric" ? "Kg" : "pcs" }

/** Lot count, calculated count and planned quantity per unit. */
export function lotTotals(lots = []) {
	const calculated = lots.filter((row) => row.calc_input)
	const planned = {}
	for (const row of calculated) planned[plannedUnit(row)] = (planned[plannedUnit(row)] || 0) + Number(row.planned_quantity || 0)
	return { lots: lots.length, calculated: calculated.length, planned }
}

export function formatQuantity(value, unit = "") {
	const text = Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: unit === "Kg" ? 3 : 0 })
	return unit ? `${text} ${unit}` : text
}

export function plannedText(planned = {}) {
	const parts = Object.entries(planned).map(([unit, quantity]) => formatQuantity(quantity, unit))
	return parts.join(" · ") || "0"
}

/** Row values the server takes; it derives everything else. */
export function rowInput(row) {
	const input = { lot: row.lot, item: row.item, production_detail: row.production_detail, calc_input: row.calc_input || null }
	return row.name ? { name: row.name, ...input } : input
}

/** New rows for the Lot's Item / IPD choices that are not in the table yet. */
export function newLotRows(lots, lot, options = []) {
	const taken = new Set(lots.map((row) => `${row.lot}|${row.production_detail}`))
	return options
		.filter((option) => !taken.has(`${lot}|${option.production_detail}`))
		.map((option) => ({ lot, item: option.item, production_detail: option.production_detail, calc_input: null }))
}

/** The garment Calculate context with the quantities a stored calculation entered; others start at 0. */
export function withStoredGarmentQuantities(context, calcInput) {
	const rows = parseCalcInput(calcInput)?.rows
	if (!context || !Array.isArray(rows)) return context
	const stored = new Map(rows.map((row) => [String(row.source_row), Number(row.qty) || 0]))
	const next = JSON.parse(JSON.stringify(context))
	for (const row of next.matrix_rows || []) {
		for (const cell of Object.values(row.values || {})) if (cell?.source_row) cell.qty = stored.get(String(cell.source_row)) || 0
	}
	for (const row of next.rows || []) if (row.source_row) row.qty = stored.get(String(row.source_row)) || 0
	return next
}

function parseCalcInput(calcInput) {
	if (!calcInput) return null
	if (typeof calcInput !== "string") return calcInput
	try { return JSON.parse(calcInput) } catch { return null }
}

/** Work Order and Delivery Challan counts a submit creates; bundle-tracked lots get their DC from a Cut Panel Movement. */
export function submitSummary(lots = [], submitChallans = true) {
	const count = lots.length
	const challanState = submitChallans ? "submitted" : "draft"
	return `This creates ${count} Work Order${count === 1 ? "" : "s"} and a Delivery Challan for each (${challanState}). Lots that move through a Cut Panel Movement get their Delivery Challan there.`
}

export function resultSummary(lots = []) {
	const workOrders = lots.filter((row) => row.work_order).length
	const challans = lots.filter((row) => row.delivery_challan).length
	return `${workOrders} Work Order${workOrders === 1 ? "" : "s"} and ${challans} Delivery Challan${challans === 1 ? "" : "s"} created`
}

export function bulkPrintUrl(name, kind) {
	return buildPrintUrl({ doctype: BULK_WORK_ORDER_DOCTYPE, name, format: BULK_PRINT_FORMATS[kind], triggerPrint: false, noLetterhead: true })
}


const LOT_PRINTS = Object.freeze([["deliverables", "Print Deliverables"], ["receivables", "Print Receivables"]])

/** Print menu items of one lot row; a preview needs the lot saved and calculated. */
export function lotPrintActions(row = {}, { dirty = false } = {}) {
	if (!row.work_order && !row.calc_input) return []
	const disabled = !row.work_order && (dirty || !row.name)
	return LOT_PRINTS.map(([kind, label]) => ({ kind, label, disabled }))
}

export function lotPrintNote(row = {}, { dirty = false } = {}) {
	if (row.work_order) return `Prints of Work Order ${row.work_order}.`
	if (dirty || !row.name) return "Save the Bulk Work Order to print this lot."
	return "Preview of this lot only. Its Work Order is created on submit."
}

/** The Work Order's own prints after submit, else this lot's section of the bulk print. */
export function lotPrintUrl(bulkName, row, kind) {
	if (row.work_order) return getCustomPrintButtons("YRP Work Order", { name: row.work_order }, { can_print: true }).find((button) => button.key === kind).url
	return `${bulkPrintUrl(bulkName, kind)}&row=${encodeURIComponent(row.name)}`
}
