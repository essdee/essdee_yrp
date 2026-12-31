import { MERCH_ROUTES } from "../merch/merchRoutes.js"

export const FABRIC_BILL_DOCTYPE = "SD YRP Fabric Bill"
export const FABRIC_BILL_STATUSES = ["Unclosed", "Closed"]
export const FABRIC_BILL_SEGMENT = "fabric-bills"

/** Launcher card of the Fabric Bills workspace under `basePath`. */
export function fabricBillWorkspace(basePath) {
	return { key: "fabric_bills", label: "Fabric Bills", description: "Bills photographed by the fabric team; create or link the Work Order that closes each.", icon: "pi pi-images", to: `${basePath}/${FABRIC_BILL_SEGMENT}` }
}

/** Route names and paths the shared Fabric Bill pages use in department `key`; Purchase owns Work Order pages under its bills. */
export function fabricBillRoutes(key, department, departmentPath, workOrder = {}) {
	const listPath = `${departmentPath}/${FABRIC_BILL_SEGMENT}`
	return {
		key, department, departmentPath, listPath,
		list: `${key}-fabric-bills`,
		view: `${key}-fabric-bill`,
		workOrderNew: workOrder.new || `${key}-fabric-bill-work-order-new`,
		workOrderView: workOrder.view || `${key}-fabric-bill-work-order`,
		workOrderEdit: workOrder.edit || `${key}-fabric-bill-work-order-edit`,
		ownsWorkOrders: !workOrder.new,
	}
}

export const MERCH_FABRIC_BILL_ROUTES = fabricBillRoutes("merch", "Merch", "/merch", { new: MERCH_ROUTES.workOrderNew, view: MERCH_ROUTES.workOrder, edit: MERCH_ROUTES.workOrderEdit })
export const FABRIC_STORE_FABRIC_BILL_ROUTES = fabricBillRoutes("fabric-store", "Fabric Store", "/fabric-store", { new: "fabric-work-order-new", view: "fabric-work-order", edit: "fabric-work-order-edit" })
export const PURCHASE_FABRIC_BILL_ROUTES = fabricBillRoutes("purchase", "Purchase", "/purchase")
export const FABRIC_BILL_DEPARTMENT_ROUTES = [MERCH_FABRIC_BILL_ROUTES, PURCHASE_FABRIC_BILL_ROUTES, FABRIC_STORE_FABRIC_BILL_ROUTES]

/** Route config of department `key`, as router/index.js fabricBillPages names its pages. */
export function fabricBillRoutesFor(key) {
	return FABRIC_BILL_DEPARTMENT_ROUTES.find((routes) => routes.key === key) || MERCH_FABRIC_BILL_ROUTES
}

export function isUnclosed(bill = {}) {
	return (bill.status || "Unclosed") === "Unclosed"
}

export function lotsSummary(lots = [], shown = 3) {
	if (!lots?.length) return "—"
	const head = lots.slice(0, shown).join(", ")
	return lots.length > shown ? `${head} +${lots.length - shown}` : head
}

/** Supplier name of a bill or list row, else its ID. */
export function supplierLabel(bill = {}) {
	return bill.supplier_name || bill.supplier || "—"
}

export function imageCountLabel(count) {
	const number = Number(count) || 0
	if (!number) return "No images"
	return number === 1 ? "1 image" : `${number} images`
}

/** Whether the read-only bill page offers Create and Link Work Order: an Unclosed bill the user may link. */
export function canActOnWorkOrder(bill = {}) {
	return Boolean(bill.name) && isUnclosed(bill) && Boolean(bill.can_link_work_order)
}

/** Staged values for the new Work Order a bill prefills. */
export function workOrderDefaults(defaults = {}) {
	return Object.fromEntries(["lot", "process_name", "supplier"].filter((key) => defaults[key]).map((key) => [key, defaults[key]]))
}

/** Whether the saved bill has the lots and supplier a linked Work Order must match. */
export function canLinkWorkOrder(bill = {}) {
	return Boolean(bill.lots?.length && bill.supplier)
}

/** Picker option of a `[name, lot, process_name, status]` Work Order search row. */
export function workOrderOption(row = []) {
	const [name, lot, processName, status] = Array.isArray(row) ? row : [row.name, row.lot, row.process_name, row.status]
	return { name, label: name, description: [lot, processName, status].filter(Boolean).join(" · ") }
}
