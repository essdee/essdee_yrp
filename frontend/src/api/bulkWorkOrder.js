import { callMethod, callRead } from "./frappe.js"

const WEB_METHOD = "essdee_yrp.bulk_work_order.web"

export function getBulkWorkOrderEditor(name = "") {
	return callMethod(`${WEB_METHOD}.get_bulk_work_order_editor`, { name: name || undefined })
}

export function saveBulkWorkOrder(values, { name = "", submit = false, expectedModified = "" } = {}) {
	return callMethod(`${WEB_METHOD}.save_bulk_work_order`, {
		values,
		name: name || undefined,
		submit: submit ? 1 : 0,
		expected_modified: expectedModified || undefined,
	})
}

export function amendBulkWorkOrder(name) {
	return callMethod(`${WEB_METHOD}.amend_bulk_work_order`, { name })
}

export function getBulkLocationDefaults(location) {
	return callRead(`${WEB_METHOD}.get_location_defaults`, { location })
}

/** Calculate pop-up context for one lot row: { kind: "Garment" | "Fabric", context }. */
export function getBulkCalculateContext(form, row, sourceProcess = "") {
	return callMethod("essdee_yrp.bulk_work_order.get_calculate_context", {
		lot: row.lot,
		process_name: form.process_name,
		item: row.item,
		production_detail: row.production_detail,
		supplier: form.supplier,
		wo_date: form.wo_date,
		source_process: sourceProcess || undefined,
	})
}

export function previewBulkLot(bulkName, rowName) {
	return callMethod("essdee_yrp.bulk_work_order.preview.preview_lot", { bulk_name: bulkName, row_name: rowName })
}

/** Workflow actions this user could apply to a new Process Cost with these values. */
export function getNewProcessCostActions(values) {
	return callRead(`${WEB_METHOD}.get_new_process_cost_actions`, { values })
}

export function getBulkWorkOrderLots(name) {
	return callRead(`${WEB_METHOD}.get_bulk_work_order_lots`, { name })
}
