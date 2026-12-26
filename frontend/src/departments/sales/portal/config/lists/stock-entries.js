import { stockEntriesApi } from "@/api/stock"
import { STOCK_PROCESS, statusColors } from "@/config/status"

const dash = (value) => value || "-"

/** Fusion's StockEntriesTab XLSX columns: what the table shows, dates as dd-mm-yyyy. */
const EXPORT_COLUMNS = [
	{ fieldname: "posting_date", label: "Stock Entry Date", type: "date" },
	{ fieldname: "name", label: "Stock Entry Name", type: "data" },
	{ fieldname: "process", label: "Process", type: "data" },
	{ fieldname: "dc_number", label: "D.C No", type: "data" },
	{ fieldname: "supplier", label: "Supplier", type: "data" },
	{ fieldname: "customer_name", label: "Customer", type: "data" },
	{ fieldname: "warehouse", label: "Warehouse", type: "link", doctype: "Warehouse" },
	{ fieldname: "received_by", label: "Received By", type: "data" },
	{ fieldname: "comments", label: "Comments", type: "data" },
]

/** Stock > Stock Entries: Fusion StockEntriesTab on SD YRP FG Stock Entry, newest first, 50 a page, optionally
 * received in a date range; a row opens the entry. */
export const stockEntriesList = {
	key: "stock-entries",
	doctype: "SD YRP FG Stock Entry",
	label: "Stock Entries",
	singular: "Stock Entry",
	access: [{ policy: "pages.stock" }, { doctype: "SD YRP FG Stock Entry", ptype: "read" }],
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...stockEntriesApi }],
	pageLengths: [50],
	countUpperBound: 0,
	refresh: true,
	keepRowsOnError: true,
	tableOnMobile: true,
	export: { title: (_tab, date) => `Stock_Entries_${date}`, columns: EXPORT_COLUMNS, searched: true },
	emptyText: "No stock entries found",
	columns: [
		{ fieldname: "posting_date", label: "Stock Entry Date", type: "date", width: 140 },
		{
			fieldname: "name",
			label: "Stock Entry Name",
			type: "data",
			link: true,
			struck: (row) => Number(row.docstatus) === 2,
			width: 200,
		},
		{ fieldname: "process", label: "Process", type: "status", width: 100, colors: statusColors[STOCK_PROCESS] },
		{ fieldname: "dc_number", label: "D.C No", type: "data", width: 130, format: dash },
		{ fieldname: "supplier", label: "Supplier", type: "data", width: 190, format: dash },
		{ fieldname: "customer_name", label: "Customer", type: "customer", customerField: "customer", width: 260 },
		{ fieldname: "warehouse", label: "Warehouse", type: "link", doctype: "Warehouse", width: 180 },
		{ fieldname: "received_by", label: "Received By", type: "data", width: 150, format: dash },
		{ fieldname: "comments", label: "Comments", type: "data", width: 220, format: dash },
	],
	filters: [{ fieldname: "posting_date", label: "Date", type: "date-range", rangeLabels: ["From Date", "To Date"] }],
	detail: { component: () => import("@/components/stock/StockEntryDetailDialog.vue") },
}
