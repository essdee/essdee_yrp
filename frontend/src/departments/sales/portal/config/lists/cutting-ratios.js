import { cuttingRatiosApi } from "@/api/merchandiser"
import { CUTTING_RATIO_LIST_STATUS, statusColors } from "@/config/status"

// Fusion's list_crc omits is_final_ratio, so its list always shows a neutral Draft.
// Keep the actual flag in the API and detail/editor; this is list presentation only.
const FINAL_LABELS = { 1: "Draft", 0: "Draft" }

/** Merchandiser: Fusion MerchandiserListTable, newest first, 20 a page, on the list API and its count twin. */
export const cuttingRatiosList = {
	key: "cutting-ratios",
	doctype: "EYP Cutting Ratio Calculation",
	label: "Cutting Ratios",
	singular: "Cutting Ratio",
	access: [{ policy: "pages.merchandiser" }, { doctype: "EYP Cutting Ratio Calculation", ptype: "read" }],
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...cuttingRatiosApi }],
	pageLengths: [20],
	refresh: true,
	keepRowsOnError: true,
	/** Fusion shows Filters and Refresh in the page header. */
	headerActions: true,
	tableOnMobile: true,
	filterDrawer: true,
	filterTitle: "Filters",
	emptyText: "No cutting ratios found",
	columns: [
		{ fieldname: "name", label: "CRC", type: "data", link: true, width: 130 },
		{ fieldname: "item", label: "Item", type: "data", width: 260, struck: (row) => Boolean(row.is_deprecated) },
		{ fieldname: "lot", label: "Lot", type: "data", width: 220, format: (value) => value || "—" },
		{ fieldname: "start_date", label: "From", type: "date", width: 110, align: "center" },
		{ fieldname: "end_date", label: "To", type: "date", width: 110, align: "center" },
		{ fieldname: "program_planned_qty", label: "Plan Qty", type: "int", width: 100, align: "right", strong: true },
		{ fieldname: "is_final_ratio", label: "Final", type: "status", width: 90, align: "center", labels: FINAL_LABELS, colors: statusColors[CUTTING_RATIO_LIST_STATUS] },
	],
	filters: [
		{ fieldname: "item", label: "Item", type: "data", placeholder: "Item…" },
		{ fieldname: "lot", label: "Lot", type: "data", placeholder: "Lot…" },
		// Legacy applies LIKE even for the basis select: Order includes Order Received.
		{ fieldname: "calculation_based_on", label: "Calculation Based On", type: "select", placeholder: "Select…", options: ["Sales", "Order", "Order Received"], toFilters: (value) => [["calculation_based_on", "like", `%${value}%`]] },
		// Legacy compares timestamps directly to midnight, including reversed/empty ranges.
		{ fieldname: "creation", label: "Date", type: "date-range", rangeLabels: ["From", "To"], allowReversedRange: true, toFilters: ([from, to]) => [
			...(from ? [["creation", ">=", from]] : []),
			...(to ? [["creation", "<=", to]] : []),
		] },
	],
	detail: { component: () => import("@/components/merchandiser/CrcDetailDialog.vue") },
}
