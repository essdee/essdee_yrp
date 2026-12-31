import {
	allSlipsApi,
	deliveredSlipsApi,
	dispatchedSlipsApi,
	draftSlipsApi,
	invoicedSlipsApi,
	packingCompletedSlipsApi,
	packingInitiatedSlipsApi,
	searchFilterTransports,
	searchFilterWarehouses,
} from "@/api/packing-slips"
import { INVOICE_STATUS_COLORS, PACKING_SLIP_STATUS_COLORS } from "@/components/packing-slips/status"
import { useBootStore } from "@/stores/boot"

/** Fusion PackingSlipListView stage tabs; each reads its own backend list API and count twin. */
const tabs = [
	{ key: "draft", label: "Draft", default: true, ...draftSlipsApi },
	{ key: "packing_initiated", label: "Packing Initiated", ...packingInitiatedSlipsApi },
	{ key: "packing_completed", label: "Packing Completed", ...packingCompletedSlipsApi },
	{ key: "invoiced", label: "Invoiced", ...invoicedSlipsApi },
	{ key: "dispatched", label: "Dispatched", ...dispatchedSlipsApi },
	{ key: "delivered", label: "Delivered", ...deliveredSlipsApi },
	{ key: "all", label: "All Packing Slip", ...allSlipsApi },
]

const EXPORT_TAB_NAMES = {
	draft: "Draft",
	packing_initiated: "PackingInitiated",
	packing_completed: "PackingCompleted",
	invoiced: "Invoiced",
	dispatched: "Dispatched",
	delivered: "Delivered",
	all: "All",
}
// Fusion exports raw timestamp strings, including microseconds.
const timestamp = (fieldname, label) => ({ fieldname, label, type: "data" })
/** Fusion CopyableText fallback for empty cells. */
const orDash = (value) => value || "-"
/** Fusion handleXlsxDownload columns, including preserved invoice lifecycle timestamps. */
const EXPORT_COLUMNS = [
	{ fieldname: "name", label: "Packing Slip", type: "data" },
	timestamp("ps_date", "Date & Time"),
	{ fieldname: "customer_name", label: "Customer", type: "data" },
	{ fieldname: "sales_partner", label: "Sales Partner", type: "data" },
	{ fieldname: "city", label: "City", type: "data" },
	{ fieldname: "set_warehouse", label: "Dispatched From", type: "link", doctype: "Warehouse" },
	{ fieldname: "no_of_cartons", label: "No. of Cartons", type: "int" },
	{ fieldname: "invoice_no", label: "Bill Details", type: "data" },
	{ fieldname: "bill_status", label: "Bill Status", type: "data" },
	{ fieldname: "ps_status", label: "Status", type: "data" },
	{ fieldname: "transport", label: "Transport", type: "data" },
	timestamp("packing_initiated_at", "Packing Initiated At"),
	timestamp("packing_completed_at", "Packing Completed At"),
	timestamp("invoice_created_at", "Invoice Created At"),
	timestamp("invoice_submitted_at", "Invoice Submitted At"),
	timestamp("invoice_cancelled_at", "Invoice Cancelled At"),
	timestamp("manifested_at", "Manifested At"),
	timestamp("dispatched_at", "Dispatched At"),
	timestamp("delivered_at", "Delivered At"),
]

const selectableTabs = ["packing_initiated", "packing_completed", "invoiced"]
/** Fusion packing-slip-row--ordinary / --return / --exchange accents. */
export const TYPE_ACCENTS = { Ordinary: "#64748b", Return: "var(--ink-amber-3)", Exchange: "var(--ink-blue-3)" }

export const packingSlipsList = {
	key: "packing-slips",
	path: "packing-slips",
	doctype: "YRP Delivery Note",
	label: "Packing Slips",
	singular: "Packing Slip",
	description: "Prepare, invoice, manifest and dispatch customer consignments",
	tileDescription: "Pack, invoice and dispatch",
	icon: "package",
	access: [{ policy: "pages.packingSlips" }, { doctype: "YRP Delivery Note", ptype: "read" }],
	export: {
		access: { policy: "components.packingSlipActions.xlsxDownload" },
		title: (tab, date) => `Packing_Slips_${EXPORT_TAB_NAMES[tab]}_${date}`,
		columns: EXPORT_COLUMNS,
		sheetTitle: "Packing Slips",
	},
	pageLengths: [200],
	searchPlaceholder: "Search loaded packing slips",
	filterDrawer: true,
	filterTitle: "Filters",
	refresh: true,
	tableOnMobile: false,
	mobileFields: true,
	mobileSelectionTable: true,
	rowAccent: (row) => TYPE_ACCENTS[row.packing_slip_type] ?? TYPE_ACCENTS.Ordinary,
	emptyText: "No packing slips found",
	sort: { fieldname: "creation", order: "desc" },
	/** Fusion count_limit 500 reads `500+`; the footer reads `shown of total` and Total Cartons. */
	countUpperBound: 501,
	// Fusion recalculates its capped count on every page request, even after an exact count.
	recountOnLoad: true,
	paginationCountBounded: true,
	totals: [{ fieldname: "no_of_cartons", label: "Total Cartons", labelColumn: "set_warehouse" }],
	totalsLoadedRows: true,
	footerCount: "name",
	footerLoadedCount: true,
	tabs,
	selectable: (tab) =>
		(selectableTabs.includes(tab) && useBootStore().policy.includes("components.packingSlipActions.bulkActions")) ||
		(tab === "packing_completed" && useBootStore().policy.includes("components.packingSlipCommercialActions.bulkInvoice")),
	columns: [
		{ fieldname: "name", label: "Packing Slip", type: "data", link: true, width: 150 },
		{ fieldname: "ps_date", label: "Date", type: "datetime", width: 196, tabs: ["draft", "all"] },
		{ fieldname: "packing_initiated_at", label: "Packing Initiated", type: "datetime", width: 196, tabs: ["packing_initiated"] },
		{ fieldname: "packing_completed_at", label: "Packing Completed", type: "datetime", width: 196, tabs: ["packing_completed"] },
		{ fieldname: "invoice_created_at", label: "Invoice Created", type: "datetime", width: 196, tabs: ["invoiced"] },
		{ fieldname: "dispatched_at", label: "Dispatched At", type: "datetime", width: 196, tabs: ["dispatched"] },
		{ fieldname: "delivered_at", label: "Delivered At", type: "datetime", width: 196, tabs: ["delivered"] },
		{ fieldname: "customer_name", label: "Customer", type: "customer", customerField: "customer", width: 350, tabWidths: { invoiced: 280 } },
		{ fieldname: "selling_price_list", label: "Price List", type: "data", width: 240, align: "right" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "data", width: 300, tabWidths: { invoiced: 220 }, align: "right", format: orDash },
		{ fieldname: "city", label: "City", type: "data", width: 200, tabWidths: { invoiced: 130 }, format: orDash },
		{ fieldname: "set_warehouse", label: "Warehouse", type: "link", doctype: "Warehouse", width: 200, tabWidths: { invoiced: 190 } },
		{ fieldname: "no_of_cartons", label: "Ctns", type: "int", width: 60, tabWidths: { invoiced: 52 } },
		{ fieldname: "invoice_no", label: "Bill No", type: "data", width: 150, tabWidths: { invoiced: 120 }, align: "right", tabs: ["all", "invoiced", "dispatched", "delivered"], format: orDash },
		{
			fieldname: "bill_status",
			label: "Bill Status",
			type: "status",
			width: 112,
			colors: INVOICE_STATUS_COLORS,
			tabs: ["invoiced"],
		},
		{
			fieldname: "ps_status",
			label: "Status",
			type: "status",
			width: 160,
			colors: PACKING_SLIP_STATUS_COLORS,
			tabs: ["all"],
		},
		{ fieldname: "transport", label: "Transport", type: "data", width: 350, tabWidths: { invoiced: 150 }, format: orDash },
	],
	filters: [
		{ fieldname: "sales_partner", label: "Sales Partner", type: "multi-link", doctype: "Sales Partner" },
		{ fieldname: "name", label: "Packing Slip", type: "link", doctype: "YRP Delivery Note" },
		{ fieldname: "customer", label: "Customer", type: "multi-link", doctype: "Customer" },
		{ fieldname: "packing_slip_comments", label: "Comments", type: "data" },
		{ fieldname: "transport", label: "Transport", type: "link", doctype: "SD Transport", search: searchFilterTransports },
		{ fieldname: "deliver_to", label: "Deliver To", type: "data" },
		{ fieldname: "packing_team", label: "Packing Team", type: "link", doctype: "EYP Packing Team" },
		{ fieldname: "invoice_no", label: "Bill No", type: "data" },
		{ fieldname: "dispatch_from", label: "Warehouse", type: "link", doctype: "Warehouse", search: searchFilterWarehouses },
		{
			fieldname: "creation", column: "ps_date", label: "Date", type: "date-range", rangeLabels: ["From Date", "To Date"], allowReversedRange: true,
			// Fusion compares creation to midnight, without expanding the final day.
			toFilters: ([from, to]) => [from && ["creation", ">=", from], to && ["creation", "<=", to]].filter(Boolean),
		},
		{ fieldname: "internal_comment", label: "Internal Comment", type: "data", access: () => useBootStore().isInternal },
	],
	detail: { component: () => import("@/components/packing-slips/PackingSlipDetailDialog.vue") },
}
