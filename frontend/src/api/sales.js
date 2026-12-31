import { callMethod, callRead, downloadMethodFile } from "./frappe.js"

const METHOD = "essdee_yrp.sales.web_workspace"

export function getSalesCapabilities() {
	return callRead(`${METHOD}.get_capabilities`)
}

export function getProductionOrderWorkspace(productionOrder) {
	return callMethod(`${METHOD}.get_production_order_workspace`, { production_order: productionOrder })
}

export function getPriceUpdateContext(productionOrder) {
	return callMethod("essdee_yrp.production_order_workflow.get_price_update_context", { production_order: productionOrder })
}

export function getLotOcrDetails(productionOrder, lot) {
	return callMethod(`${METHOD}.get_lot_ocr_details`, {
		production_order: productionOrder,
		lot,
	})
}

export function getProductionOrderEditor(name = null, source = null, duplicateFrom = null) {
	return callMethod(`${METHOD}.get_production_order_editor`, { name, source, duplicate_from: duplicateFrom || undefined })
}

export function saveProductionOrder(values, options = {}) {
	return callMethod(`${METHOD}.save_production_order`, {
		values,
		name: options.name || null,
		submit: Boolean(options.submit),
		expected_modified: options.expectedModified || null,
	})
}

export function executeProductionOrderCommand(name, command, payload = {}, expectedModified = null) {
	return callMethod(`${METHOD}.execute_production_order_command`, {
		name,
		command,
		payload,
		expected_modified: expectedModified,
	})
}

export function getPpoReport(filters = {}) {
	return callMethod(`${METHOD}.get_ppo_report`, { filters })
}

export function getPpoDispatchSummary(productionOrder) {
	return callMethod(`${METHOD}.get_ppo_dispatch_summary`, { production_order: productionOrder })
}

export function getPpoDispatchSummaryBulk(productionOrders) {
	return callMethod(`${METHOD}.get_ppo_dispatch_summary_bulk`, { production_orders: productionOrders })
}

export function downloadPpoReport(filters = {}) {
	return downloadMethodFile(`${METHOD}.download_ppo_report`, filters, "PPO_Report.xlsx")
}

export function getSalesItemPriceGrid(item = null) {
	return callRead("essdee_yrp.sales.item_prices.get_item_price_grid", { item: item || null })
}

export function saveSalesItemPrices(priceType, prices) {
	return callMethod("essdee_yrp.sales.item_prices.save_item_prices", { price_type: priceType, prices })
}

export async function searchUnlinkedLots(text = "") {
	const rows = await callMethod("essdee_yrp.sales.ppo_lot_link.get_unlinked_lots", {
		doctype: "SD YRP Lot",
		txt: text,
		searchfield: "name",
		start: 0,
		page_len: 20,
		filters: {},
	})
	return (rows || []).map((row) => ({ name: row[0], label: row[0] }))
}
