import { defineAsyncComponent } from "vue"
import { shiftToday } from "./dates"

const SegmentedFilter = defineAsyncComponent(() => import("@/components/report/SegmentedFilter.vue"))

const invoiceReport = { doctype: "Sales Invoice", ptype: "report" }

/** Fusion AccountReportFilters: Customer shows once a Sales Partner is chosen, narrowed to its customers. */
export const invoiceFilters = [
	{
		fieldname: "sales_partner",
		label: "Sales Partner",
		type: "link",
		doctype: "Sales Partner",
		placeholder: "All sales partners",
		access: { doctype: "Sales Partner", ptype: "read" },
	},
	{
		fieldname: "customer",
		label: "Customer",
		type: "link",
		doctype: "Customer",
		placeholder: "All customers",
		dependsOn: ["sales_partner"],
		showWhen: (values) => Boolean(values.sales_partner),
		linkFilters: (values) => (values.sales_partner ? { default_sales_partner: values.sales_partner } : null),
	},
]

/** Accounts > Party-wise Total Sales: the Party-wise Total Sales report run on the server (Fusion PartywiseTotalSalesTab). */
export const partyWiseTotalSalesReport = {
	key: "party-wise-total-sales",
	source: "server",
	layout: "workspace",
	label: "Total sales",
	access: invoiceReport,
	searchPlaceholder: "Search total sales",
	filterTitle: "Party-wise Sales Filters",
	emptyText: "No party-wise sales found",
	totalLabel: "Grand Total",
	filters: [
		{
			fieldname: "posting_date",
			label: "Date",
			type: "date-range",
			rangeLabels: ["Start Date", "End Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [shiftToday({ years: -1 }), shiftToday()],
			messages: { from: "Select Start Date", to: "Select End Date", order: "Invalid Date Filters" },
		},
		...invoiceFilters,
	],
}

/** Accounts > Party Outstanding: one customer's receivables with Fusion's five tiles and Ledger PDF.
 * Nothing runs until a customer is chosen (Fusion). */
export const partyOutstandingReport = {
	key: "party-outstanding",
	source: "server",
	layout: "workspace",
	label: "Outstanding",
	access: invoiceReport,
	searchPlaceholder: "Search outstanding entries",
	filterTitle: "Party Outstanding Filters",
	emptyText: "No outstanding entries found",
	idleText: "No outstanding entries found",
	idleColumns: [
		{ fieldname: "idx", label: "S.No", type: "int", width: 80, align: "center" },
		{ fieldname: "posting_date", label: "Date", type: "date", width: 130 },
		{ fieldname: "voucher_no", label: "Voucher No", type: "text", width: 200 },
		{ fieldname: "voucher_type", label: "Voucher Type", type: "text", width: 160 },
		{ fieldname: "outstanding", label: "Outstanding Amount", type: "currency", width: 190 },
		{ fieldname: "age", label: "Age", type: "int", width: 110 },
	],
	runWhen: (values) => Boolean(values.customer),
	showSummary: true,
	actions: () => import("@/components/accounts/LedgerPdfButton.vue"),
	filters: [{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer", placeholder: "Select customer" }],
}

export const PICKABLE_COLUMNS = ["Sales Partner", "Customer", "Total Outstanding", "Last Payment Date", "Last Payment Amount", "Last Payment Age", "Avg Payment Days", "City"]
export function collectionBucketLabels(value = "30, 60, 90, 120, 150") {
	const days = String(value).split(",").map((part) => Number.parseInt(part.trim(), 10)).filter(Number.isFinite).sort((a, b) => a - b)
	if (!days.length) return []
	return [...days.map((day, index) => `${index ? days[index - 1] : 0}-${day} Days`), `Above ${days.at(-1)} Days`]
}
const sendOutstanding = { policy: "components.accountActions.sendOutstanding" }
const CollectionColumnsFilter = defineAsyncComponent(() => import("@/components/accounts/CollectionColumnsFilter.vue"))

/** Accounts > Collection Follow-Up: per customer ageing, last payment and average payment days
 * (Fusion CollectionFollowUpReport): "Report Data" with its last-fetched age, the List / Grouped toggle, Pick
 * Columns in the filters and a Download PDF per customer; with the send policy, Send on WhatsApp per customer and
 * row selection for a bulk send. Nothing runs until Apply or Reload; the toggle
 * re-runs a loaded report. */
export const collectionFollowUpReport = {
	key: "collection-follow-up",
	source: "server",
	label: "Collection Follow-Up",
	access: invoiceReport,
	manualRun: true,
	preserveSortOnRun: true,
	heading: "Report Data",
	refreshLabel: "Reload",
	appliedFilters: false,
	rowActions: [
		{ key: "send", icon: "whatsapp", label: "Send on WhatsApp", access: sendOutstanding, dialog: () => import("@/components/accounts/OutstandingSendSheet.vue") },
		{
			key: "pdf",
			icon: "download",
			label: "Download PDF",
			run: (row) => import("@/components/accounts/outstanding-pdf").then(({ downloadOutstandingPdf }) => downloadOutstandingPdf(row.customer)),
		},
	],
	selection: { key: (row) => row.customer, access: sendOutstanding, bar: () => import("@/components/accounts/OutstandingSendBar.vue") },
	idleText: "Choose filters and click Reload or Apply Filters.",
	searchPlaceholder: "Search collection data",
	filterTitle: "Collection Follow-Up Filters",
	emptyText: "No collection data found",
	totalLabel: "Grand Total",
	filters: [
		{
			fieldname: "customers",
			label: "Customers",
			type: "multi-link",
			doctype: "Customer",
			placeholder: "Select Customers",
			linkFilters: (values) => (values.sales_partners?.length ? { default_sales_partner: ["in", values.sales_partners] } : null),
		},
		{ fieldname: "sales_partners", label: "Sales Partners", type: "multi-link", doctype: "Sales Partner", placeholder: "Select Sales Partners" },
		{ fieldname: "day_splitup", label: "Days Splitup", type: "data", placeholder: "e.g. 30, 60, 90", default: "30, 60, 90, 120, 150" },
		{
			fieldname: "view",
			label: "View",
			type: "select",
			options: ["Grouped"],
			component: SegmentedFilter,
			segments: [
				{ value: "", label: "List", icon: "list" },
				{ value: "Grouped", label: "Grouped", icon: "folderTree" },
			],
			toolbar: true,
			toolbarEnd: true,
		},
		{
			fieldname: "columns",
			label: "Pick Columns",
			type: "multi-link",
			doctype: "Column",
			placeholder: "Select Columns",
			component: CollectionColumnsFilter,
			keepEmpty: true,
			default: () => [...PICKABLE_COLUMNS, ...collectionBucketLabels()],
		},
	],
}
