import { inventoryAuditsApi } from "@/api/audit"
import { statusColors } from "@/config/status"

const STATUS_COLORS = statusColors["EYP Inventory Audit"]

/** Audit > Inventory: one inventory audit a month, newest first; a row opens its locations and staff. */
export const inventoryAuditsList = {
	key: "inventory-audits",
	doctype: "EYP Inventory Audit",
	label: "Inventory Audits",
	singular: "Inventory Audit",
	access: { policy: "components.auditTabs.inventory" },
	sort: { fieldname: "start_date", order: "desc" },
	tabs: [{ key: "all", label: "All", ...inventoryAuditsApi }],
	pageLengths: [20],
	refresh: true,
	live: true,
	tableOnMobile: false,
	mobileFields: true,
	filterDrawer: true,
	filterTitle: "Filters",
	emptyText: "No inventory audits found",
	columns: [
		{ fieldname: "period", label: "Period", type: "data", link: true, width: 180 },
		{ fieldname: "status", label: "Status", type: "status", width: 140, colors: STATUS_COLORS },
		{ fieldname: "location_count", label: "Locations", type: "data", width: 110, align: "right", format: (value, row) => `${row.assigned_location_count ?? 0}/${value ?? 0}` },
		{ fieldname: "creation", label: "Created On", type: "datetime", width: 170 },
	],
	filters: [
		{ fieldname: "start_date", label: "Month", type: "date-range", rangeLabels: ["From", "To"] },
		{ fieldname: "status", label: "Status", type: "select", placeholder: "Select…", options: Object.keys(STATUS_COLORS) },
	],
	detail: { component: () => import("@/components/audit/InventoryAuditDetailDialog.vue") },
}
