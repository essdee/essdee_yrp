import { callMethod, callRead } from "../../api/frappe.js"

const WORK_ENTRY = "essdee_yrp.hr.work_entry"
const WORK_ENTRY_REPORT = "essdee_yrp.hr.work_entry_report"

export function getWorkEntryContext(departmentScope = "") {
	const params = {}
	if (departmentScope) params.department_scope = departmentScope
	return callRead(`${WORK_ENTRY}.get_work_entry_context`, params)
}

export function getGrnOptions({
	operation = null,
	lot = null,
	excludeEntry = null,
	entryType = null,
	departmentScope = "",
} = {}) {
	const params = {}
	if (operation) params.operation = operation
	if (lot) params.lot = lot
	if (excludeEntry) params.exclude_entry = excludeEntry
	if (entryType) params.entry_type = entryType
	if (departmentScope) params.department_scope = departmentScope
	return callRead(`${WORK_ENTRY}.get_grn_options`, params)
}

export function getRateMap(departmentScope = "") {
	const params = {}
	if (departmentScope) params.department_scope = departmentScope
	return callRead(`${WORK_ENTRY}.get_rate_map`, params)
}

export function fetchCuttingProduction(date, location = "") {
	const params = { date }
	if (location) params.location = location
	return callRead(`${WORK_ENTRY}.fetch_cutting_production`, params)
}

export function submitCuttingBatch(values, name = null) {
	return callMethod(`${WORK_ENTRY}.submit_cutting_batch`, {
		values,
		name: name || undefined,
	})
}

export function getPrintEntries(names, departmentScope = "") {
	const payload = { names }
	if (departmentScope) payload.department_scope = departmentScope
	return callRead(`${WORK_ENTRY}.get_print_entries`, payload)
}

export async function listOperations() {
	const rows = await callRead(`${WORK_ENTRY}.list_operations`)
	return Array.isArray(rows) ? rows : []
}

export async function listPieceRateCutters() {
	const rows = await callRead(`${WORK_ENTRY}.list_piece_rate_cutters`)
	return Array.isArray(rows) ? rows : []
}

export function listRates(params = {}) {
	const payload = { ...params }
	if (params.department_scope) payload.department_scope = params.department_scope
	else delete payload.department_scope
	return callRead(`${WORK_ENTRY}.list_rates`, payload)
}

export function saveRate(values, name = null, departmentScope = "") {
	const payload = {
		values,
		name: name || undefined,
	}
	if (departmentScope) payload.department_scope = departmentScope
	return callMethod(`${WORK_ENTRY}.save_rate`, payload)
}

export function approveRate(name, rate) {
	return callMethod(`${WORK_ENTRY}.approve_rate`, { name, rate })
}

export function rejectRate(name, reason) {
	return callMethod(`${WORK_ENTRY}.reject_rate`, { name, reason })
}

export function expireRate(name) {
	return callMethod(`${WORK_ENTRY}.expire_rate`, { name })
}

export function duplicateRate(name) {
	return callMethod(`${WORK_ENTRY}.duplicate_rate`, { name })
}

export function bulkCancelRates(names) {
	return callMethod(`${WORK_ENTRY}.bulk_cancel_rates`, { names })
}

export function bulkDeleteRates(names) {
	return callMethod(`${WORK_ENTRY}.bulk_delete_rates`, { names })
}

export function fetchWorkEntryRateRows({ fromDate, toDate, location = "", departmentScope = "cutting" } = {}) {
	const payload = {
		from_date: fromDate,
		to_date: toDate,
		department_scope: departmentScope,
	}
	if (location) payload.location = location
	return callRead(`${WORK_ENTRY}.fetch_work_entry_rate_rows`, payload)
}

export function applyGeneratedRates({ updates, fromDate = "", toDate = "", location = "", departmentScope = "cutting" } = {}) {
	const payload = {
		updates,
		department_scope: departmentScope,
	}
	if (fromDate) payload.from_date = fromDate
	if (toDate) payload.to_date = toDate
	if (location) payload.location = location
	return callMethod(`${WORK_ENTRY}.apply_generated_rates`, payload)
}

export function getActiveRate(item, operation, uom = undefined) {
	const payload = { item, operation }
	if (uom) payload.uom = uom
	return callRead(`${WORK_ENTRY}.get_active_rate`, payload)
}

export function listWorkEntries(params = {}) {
	const payload = { ...params }
	if (params.department_scope) payload.department_scope = params.department_scope
	else delete payload.department_scope
	return callRead(`${WORK_ENTRY}.list_work_entries`, payload)
}

export function getWorkEntryListSummaries(names, departmentScope = "") {
	const payload = { names }
	if (departmentScope) payload.department_scope = departmentScope
	return callRead(`${WORK_ENTRY}.get_work_entry_list_summaries`, payload)
}

export async function searchWorkEntryNames(txt = "", departmentScope = "") {
	const payload = { txt }
	if (departmentScope) payload.department_scope = departmentScope
	const rows = await callRead(`${WORK_ENTRY}.search_work_entry_names`, payload)
	return Array.isArray(rows) ? rows : []
}

export function getWorkEntry(name, departmentScope = "") {
	const payload = { name }
	if (departmentScope) payload.department_scope = departmentScope
	return callRead(`${WORK_ENTRY}.get_work_entry`, payload)
}

export function saveWorkEntry(values, nameOrOptions = null, submit = false, departmentScope = "") {
	let name = nameOrOptions
	let shouldSubmit = submit
	let scope = departmentScope
	if (nameOrOptions && typeof nameOrOptions === "object") {
		name = nameOrOptions.name ?? null
		shouldSubmit = Boolean(nameOrOptions.submit)
		scope = nameOrOptions.departmentScope ?? nameOrOptions.department_scope ?? departmentScope
	}
	const payload = {
		values,
		name: name || undefined,
		submit: Boolean(shouldSubmit),
	}
	if (scope) payload.department_scope = scope
	return callMethod(`${WORK_ENTRY}.save_work_entry`, payload)
}

export function submitWorkEntry(name) {
	return callMethod(`${WORK_ENTRY}.submit_work_entry`, { name })
}

export function cancelWorkEntry(name, departmentScope = "") {
	const payload = { name }
	if (departmentScope) payload.department_scope = departmentScope
	return callMethod(`${WORK_ENTRY}.cancel_work_entry`, payload)
}

export function bulkSubmitWorkEntries(names, departmentScope = "") {
	const payload = { names }
	if (departmentScope) payload.department_scope = departmentScope
	return callMethod(`${WORK_ENTRY}.bulk_submit_work_entries`, payload)
}

export function bulkCancelWorkEntries(names, departmentScope = "") {
	const payload = { names }
	if (departmentScope) payload.department_scope = departmentScope
	return callMethod(`${WORK_ENTRY}.bulk_cancel_work_entries`, payload)
}

export function bulkDeleteWorkEntries(names, departmentScope = "") {
	const payload = { names }
	if (departmentScope) payload.department_scope = departmentScope
	return callMethod(`${WORK_ENTRY}.bulk_delete_work_entries`, payload)
}

export async function searchLocalLink(doctype, txt = "", pageLength = 20) {
	const rows = await callRead(`${WORK_ENTRY}.search_local_link`, {
		doctype,
		txt,
		page_length: pageLength,
	})
	return Array.isArray(rows) ? rows : []
}

export async function searchHrEmployees(txt = "", pageLength = 25, designations = null, options = {}) {
	const params = {
		txt,
		page_length: pageLength,
	}
	if (options?.localAllActive) {
		params.local_all_active = 1
	} else if (Array.isArray(designations) && designations.length > 0) {
		params.designations = designations
	}
	const rows = await callRead(`${WORK_ENTRY}.search_hr_employees`, params)
	return Array.isArray(rows) ? rows : []
}

export async function searchWorkEntryReportEmployees(txt = "", departmentScope = "", pageLength = 25) {
	const params = { txt, page_length: pageLength }
	if (departmentScope) params.department_scope = departmentScope
	const rows = await callRead(`${WORK_ENTRY_REPORT}.search_work_entry_report_employees`, params)
	return Array.isArray(rows) ? rows : []
}
