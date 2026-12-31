import { lrEntriesApi } from "@/api/accounts"
import { invoiceFilters } from "@/config/reports/accounts"
import { statusColors } from "@/config/status"
import { formatDate } from "@/components/list/format"

/** Accounts > LR Entry Report: Fusion LrEntryReportTab, every draft and submitted invoice, newest first, 200 a
 * page from the server, with Fusion's search over the loaded page and XLSX of the loaded rows. */
export const lrEntriesList = {
	key: "lr-entries",
	doctype: "Sales Invoice",
	label: "LR Entry Report",
	singular: "LR Entry",
	access: [{ policy: "components.accountTabs.lrEntry" }, { doctype: "Sales Invoice", ptype: "report" }],
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...lrEntriesApi }],
	pageLengths: [200],
	countUpperBound: 0,
	searchPlaceholder: "Search loaded LR entries",
	searchMode: "report",
	preserveIndex: true,
	// Fusion uses a lazy table without a sort handler: only the header indicator changes.
	sortIndicatorOnly: true,
	filterDrawer: true,
	filterTitle: "LR Entry Filters",
	tableOnMobile: true,
	emptyText: "No LR entries found",
	export: { formats: ["xlsx", "pdf"], searched: true, sheetTitle: "LR Entry Report", access: { doctype: "Sales Invoice", ptype: "export" }, title: (_tab, date) => `LR_Entry_Report_${date}` },
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", width: 75, align: "center" },
		{ fieldname: "name", label: "ID", type: "data", width: 190 },
		{ fieldname: "posting_date", label: "Date", type: "date", width: 120 },
		{ fieldname: "customer_name", label: "Customer", type: "customer", customerField: "customer", width: 220 },
		{ fieldname: "grand_total", label: "Grand Total", type: "currency", currencyField: "currency", width: 150 },
		{ fieldname: "number_of_cartons", label: "No Of Cartons", type: "int", width: 130 },
		{ fieldname: "transporter", label: "Transporter", type: "data", width: 180 },
		{ fieldname: "posting_status", label: "Status", type: "status", width: 120, colors: statusColors["Invoice Posting"] },
		{ fieldname: "lr_number", label: "LR Number", type: "data", width: 150 },
		{ fieldname: "lr_date", label: "Transporter Receipt Date", type: "date", width: 190 },
		{ fieldname: "packing_slip_number", label: "Packing Slip Number", type: "data", width: 190 },
		{ fieldname: "shipping_address_title", label: "Shipping Address Title", type: "data", width: 220 },
		{ fieldname: "net_total", label: "Net Total", type: "currency", currencyField: "currency", width: 150 },
		{ fieldname: "destination", label: "Destination", type: "data", width: 180 },
	],
	filters: [{ fieldname: "posting_date", label: "Date", type: "date-range", rangeLabels: ["Start Date", "End Date"], messages: { order: "Invalid Date Filters" } }, ...invoiceFilters],
}

for (const column of lrEntriesList.columns) {
	column.sortable = !["index", "posting_status"].includes(column.fieldname)
}

// Fusion exports customer IDs and preserves the serial from the loaded page, even after search.
lrEntriesList.export.columns = lrEntriesList.columns.map((column) => {
	// Fusion leaves numeric cells in General format, retaining their stored precision.
	const exported = ["index", "currency", "int"].includes(column.type) ? { ...column, exportType: "number" } : column
	if (column.type === "index") return { ...exported, label: "S No" }
	if (column.fieldname === "number_of_cartons") return { ...exported, label: "No of Cartons" }
	if (column.fieldname === "customer_name") return { ...exported, fieldname: "customer" }
	return exported
})

lrEntriesList.export.pdfColumns = lrEntriesList.export.columns.map((column) =>
	column.type === "currency" ? { ...column, exportType: "currency" } : column,
)
lrEntriesList.export.details = (filters, page) => {
	const [from, to] = filters.posting_date ?? []
	return [
		...(from && to ? [["Date", `${formatDate(from)} to ${formatDate(to)}`]] : []),
		...(filters.sales_partner ? [["Sales Partner", filters.sales_partner]] : []),
		...(filters.customer ? [["Customer", filters.customer]] : []),
		["Page", String(page)],
	]
}
