import { assetMovementsApi } from "@/api/audit"
import { ASSET_MOVEMENT_PURPOSES } from "@/components/audit/fixed-assets"
import { matchesFuzzy } from "@/components/list/fuzzy"
import { statusColors } from "@/config/status"

const STATUS_COLORS = statusColors["EYP Asset Movement"]
const SEARCH_FIELDS = ["name", "grn_no", "source_location", "target_location", "receiver_name", "reason"]

/** Audit > Asset Transfers: multi-item Transfer DC / GRN and Outward Disposal DCs. */
export const assetMovementsList = {
	key: "asset-transfers",
	doctype: "EYP Asset Movement",
	label: "Asset Transfers",
	singular: "Asset DC",
	access: { policy: "components.auditTabs.fixedAssets" },
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...assetMovementsApi }],
	pageLengths: [20, 50],
	refresh: true,
	live: true,
	tableOnMobile: false,
	mobileFields: 5,
	filterDrawer: true,
	filterTitle: "Filters",
	searchPlaceholder: "Search DC no, GRN, location or reason",
	searchRows: (rows, query) => rows.filter((row) => matchesFuzzy(SEARCH_FIELDS.map((field) => row[field]), query)),
	emptyText: "No asset transfers found",
	columns: [
		{ fieldname: "name", label: "DC No", type: "data", link: true, width: 165 },
		{ fieldname: "status", label: "Status", type: "status", sortable: true, width: 145, colors: STATUS_COLORS },
		{ fieldname: "purpose", label: "Purpose", type: "data", width: 145 },
		{ fieldname: "transaction_date", label: "Date", type: "date", sortable: true, width: 120 },
		{ fieldname: "source_location", label: "From Location", type: "data", width: 170 },
		{ fieldname: "target_location", label: "To Location", type: "data", width: 170 },
		{ fieldname: "grn_no", label: "GRN No", type: "data", width: 150 },
		{ fieldname: "receiver_name", label: "Receiver / Party", type: "data", width: 150 },
		{ fieldname: "reason", label: "Reason", type: "data", width: 200 },
	],
	filters: [
		{ fieldname: "status", label: "Status", type: "select", placeholder: "Select…", options: Object.keys(STATUS_COLORS) },
		{ fieldname: "purpose", label: "Purpose", type: "select", placeholder: "Select…", options: ASSET_MOVEMENT_PURPOSES },
		{ fieldname: "source_location", label: "From Location", type: "link", doctype: "Location", queryKey: "asset_location" },
		{ fieldname: "target_location", label: "To Location", type: "link", doctype: "Location", queryKey: "asset_location" },
		{ fieldname: "transaction_date", label: "Date", type: "date-range", rangeLabels: ["From", "To"] },
	],
	detail: { component: () => import("@/components/audit/AssetMovementDetailDialog.vue") },
}
