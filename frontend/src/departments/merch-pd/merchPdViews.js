import { storeWorkspaces } from "../fabric-store/storeWorkspaces.js"
import { merchLauncherItems } from "../merch/merchViews.js"
import { pdLauncherItems } from "../pd/pdViews.js"
import { departments } from "../registry.js"

export const WORK_ORDER_ASSIGNMENT_CARD = {
	key: "work_order_assignments",
	label: "Work Order Assignment",
	description: "Assign lot colours and dias to suppliers; track pending Work Orders.",
	icon: "pi pi-arrow-right-arrow-left",
	to: "/merch-pd/work-order-assignments",
}

export const MERCH_PD_WORKSPACE_KEYS = departments.find((department) => department.key === "merch-pd").combinedSections

/** Lot, Item Production Detail and Vendor Bill Tracking from Merch, Purchase Orders from Purchase, Lotwise Item Profit from PD, and Work Order Assignment. */
export function merchPdLauncherItems() {
	const items = [...merchLauncherItems(), ...storeWorkspaces("/purchase"), ...pdLauncherItems(), WORK_ORDER_ASSIGNMENT_CARD]
	return MERCH_PD_WORKSPACE_KEYS.map((key) => items.find((item) => item.key === key)).map((item) => item.key === "lots" ? { ...item, to: "/merch-pd/lots" } : item.key === "po_material_requests" ? { ...item, to: "/merch-pd/po-material-requests" } : item)
}
