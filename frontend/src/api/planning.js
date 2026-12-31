import { callMethod, callRead } from "./frappe.js"

const LOT_METHOD = "essdee_yrp.planning.lot_workspace"
const DASHBOARD_METHOD = "essdee_yrp.planning.dashboard_workspace"
const BULK_CLOSE_METHOD = "essdee_yrp.essdee_yrp.page.work_order_bulk_close.work_order_bulk_close"

export function getOpenWorkOrders(filters) {
	return callMethod(`${BULK_CLOSE_METHOD}.get_open_work_orders`, filters)
}

export function getWorkOrderCloseDetails(workOrder) {
	return callMethod(`${BULK_CLOSE_METHOD}.get_work_order_close_details`, { work_order: workOrder })
}

export function closeWorkOrders(workOrders, values) {
	return callMethod(`${BULK_CLOSE_METHOD}.close_work_orders`, { work_orders: workOrders, ...values })
}

export function approveCloseRequests(workOrders) {
	return callMethod(`${BULK_CLOSE_METHOD}.approve_close_requests`, { work_orders: workOrders })
}

export function getWorkOrderClosePermission() {
	return callRead("yrp.yrp.doctype.yrp_work_order.yrp_work_order.get_close_permission")
}

export function getSupplierPendingReport(supplier, process) {
	return callMethod("essdee_yrp.planning.reports.supplier_pending.get_supplier_pending_report", { supplier, process })
}

export function getPlanningCapabilities() {
	return callRead("essdee_yrp.planning.web_workspace.get_capabilities")
}

export function getLotWorkspace(name) {
	return callMethod(`${LOT_METHOD}.get_lot_workspace`, { name })
}

export function unlinkLotProductionOrder(lot, expectedModified) {
	return callMethod("essdee_yrp.merch.lot_ppo.unlink_lot_production_order", { lot, expected_modified: expectedModified })
}

/** The Merch Lot's Calculate BOM command: same checks, same stored result. */
export function calculateLotBom(lot, expectedModified) {
	return callMethod("essdee_yrp.merch.lot_workspace.execute_merch_lot_command", { name: lot, command: "calculate_bom", expected_modified: expectedModified })
}

export function getLotFlowContext(lot) {
	return callRead(`${LOT_METHOD}.get_lot_flow_context`, { lot })
}

export function getLotProcessFlow(lot) {
	return callRead(`${LOT_METHOD}.get_lot_process_flow`, { lot })
}

export function getLotStepDetail(lot, key) {
	return callRead(`${LOT_METHOD}.get_lot_step_detail`, { lot, key })
}

export function getLotWorkOrderDetail(workOrder) {
	return callRead(`${LOT_METHOD}.get_lot_work_order_detail`, { work_order: workOrder })
}

export function getLotDocuments(lot) {
	return callMethod(`${LOT_METHOD}.get_lot_documents`, { lot })
}

export function getLotDocument(lot, doctype, name) {
	return callMethod(`${LOT_METHOD}.get_lot_document`, { lot, doctype, name })
}

export function getLotForm(name = null) {
	return callMethod(`${LOT_METHOD}.get_lot_form`, { name })
}

export function getLotProductionDetailContext(productionDetail, item, productionOrder = null) {
	return callMethod(`${LOT_METHOD}.get_lot_production_detail_context`, {
		production_detail: productionDetail, item, production_order: productionOrder,
	})
}

export function getLotProductionOrderItem(productionOrder) {
	return callMethod(`${LOT_METHOD}.get_lot_production_order_item`, {
		production_order: productionOrder,
	})
}

export function saveLot(values, { name, expectedModified }) {
	return callMethod(`${LOT_METHOD}.save_lot`, {
		values, name: name || null, expected_modified: expectedModified || null,
	})
}

export function getPlanningDashboard() {
	return callRead(`${DASHBOARD_METHOD}.get_dashboard`)
}

export function getPlanningProcessStatus() {
	return callRead(`${DASHBOARD_METHOD}.get_process_status`)
}

export function getPpoTrackingOptions() {
	return callRead(`${DASHBOARD_METHOD}.get_tracking_options`)
}

export function getPpoTracking(ppos, lots, productCategories) {
	return callRead(`${DASHBOARD_METHOD}.get_tracking`, { ppos: ppos || [], lots: lots || [], product_categories: productCategories || [] })
}

export function getPpoProcessDetail(lot, process) {
	return callRead(`${DASHBOARD_METHOD}.get_process_detail`, { lot, process })
}

export function getLotCuttingPlans(lot) {
	return callRead(`${LOT_METHOD}.get_lot_cutting_plans`, { lot })
}

export function getLotFinishingPlans(lot) {
	return callRead(`${LOT_METHOD}.get_lot_finishing_plans`, { lot })
}

const TARGET_TRACKING_METHOD = "essdee_yrp.planning.reports.target_tracking"

export function getTargetTrackingPlans(params) {
	return callRead(`${TARGET_TRACKING_METHOD}.get_planned_targets`, params)
}

export function generateTargetTracking(params) {
	return callMethod(`${TARGET_TRACKING_METHOD}.generate_target_tracking`, params)
}

export function saveTargetTrackingPlans(entries) {
	return callMethod(`${TARGET_TRACKING_METHOD}.save_planned_targets`, { entries })
}

export function saveTargetTrackingReason(params) {
	return callMethod(`${TARGET_TRACKING_METHOD}.save_reason`, params)
}
