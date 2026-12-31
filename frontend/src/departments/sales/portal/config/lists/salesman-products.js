import { salesmanProductsApi, searchSalesPersons } from "@/api/sales-rep"
import { statusColors } from "@/config/status"

const STATUS_COLORS = statusColors["EYP Salesman Product"]

/** Sales Representative > Salesman Products: Fusion SalesmanProductTab, latest posting date first, 200 a page, footer
 * "N of M" with the Pieces and Distributor Value totals. Distributor Value is the only price the portal shows. */
export const salesmanProductsList = {
	key: "salesman-products",
	doctype: "EYP Salesman Product",
	label: "Salesman Products",
	singular: "Salesman Product",
	access: [{ policy: "pages.salesRepresentative" }, { doctype: "EYP Salesman Product", ptype: "read" }],
	sort: { fieldname: "posting_date", order: "desc" },
	tabs: [{ key: "all", label: "All", ...salesmanProductsApi }],
	pageLengths: [200],
	refresh: true,
	tableOnMobile: false,
	mobileFields: true,
	searchPlaceholder: "Search loaded salesman products",
	emptyText: "No salesman products found",
	totals: [
		{ fieldname: "total_pieces", label: "", labelColumn: "name", colon: false },
		{ fieldname: "total_distributor_value", label: "", labelColumn: "name", colon: false, type: "currency" },
	],
	footerCount: "name",
	footerLoadedCount: true,
	totalsLoadedRows: true,
	columns: [
		{ fieldname: "name", label: "ID", type: "data", link: true, width: 140, sortable: true },
		{ fieldname: "posting_date", label: "Date", type: "date", width: 110, sortable: true },
		{ fieldname: "target_type", label: "Target Type", type: "data", width: 120 },
		{ fieldname: "target_name", label: "Recipient", type: "data", width: 190 },
		{ fieldname: "product_type", label: "Type", type: "status", width: 110, colors: statusColors["Salesman Product Type"] },
		{ fieldname: "status", label: "Status", type: "status", width: 140, colors: STATUS_COLORS, labels: { Dispatched: "Pending" } },
		{ fieldname: "total_pieces", label: "Pieces", type: "int", width: 80, sortable: true },
		{ fieldname: "total_distributor_value", label: "Distributor Value", type: "currency", width: 130, align: "right", sortable: true },
		{ fieldname: "courier_number", label: "Courier / AWB", type: "data", width: 170, format: (value, row) => (value ? `${row.courier_provider || ""} ${value}`.trim() : "-") },
	],
	filters: [
		{ fieldname: "name", label: "ID", type: "link", doctype: "EYP Salesman Product" },
		{ fieldname: "posting_date", label: "Date", type: "date-range", allowReversedRange: true, rangeLabels: ["From Date", "To Date"] },
		{ fieldname: "target_type", label: "Target Type", type: "select", options: ["Sales Person", "Customer", "Sales Partner"] },
		{ fieldname: "product_type", label: "Type", type: "select", options: ["Sample", "Gift", "Non-returnable"] },
		{ fieldname: "status", label: "Status", type: "select", options: Object.keys(STATUS_COLORS) },
		{ fieldname: "sales_person", label: "Sales Person", type: "link", doctype: "Sales Person", column: "target_name", search: searchSalesPersons },
	],
	detail: { component: () => import("@/components/sales-rep/SalesmanProductDialog.vue") },
}
