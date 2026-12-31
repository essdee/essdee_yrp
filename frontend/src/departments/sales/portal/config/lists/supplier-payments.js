import { supplierPaymentsApi } from "@/api/supplier"
import { statusColors } from "@/config/status"

/** Supplier > Supplier Payment List: Fusion SupplierPaymentsTab, every supplier line of the bulk payments,
 * newest first, 200 a page with Load More. Supplier narrows to the chosen Supplier Group. */
export const supplierPaymentsList = {
	key: "supplier-payments",
	serverSearch: true,
	doctype: "Essdee Bulk Payment Entry",
	label: "Supplier Payments",
	singular: "Supplier Payment",
	access: [{ policy: "pages.supplier" }, { doctype: "Essdee Bulk Payment", ptype: "read" }],
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...supplierPaymentsApi }],
	pageLengths: [200],
	filterDrawer: true,
	filterTitle: "Supplier Payment Filters",
	tableOnMobile: true,
	emptyText: "No supplier payments found",
	columns: [
		{ fieldname: "report_date", label: "Report Date", type: "date", width: 150 },
		{ fieldname: "party", label: "Supplier", type: "data", width: 260, sortable: true },
		{ fieldname: "parent", label: "Payment No", type: "data", width: 200, sortable: true },
		{ fieldname: "final_amount", label: "Final Amount", type: "currency", width: 170, align: "right", sortable: true },
		{ fieldname: "status", label: "Status", type: "status", width: 170, colors: statusColors["Essdee Bulk Payment Entry"] },
	],
	filters: [
		{ fieldname: "supplier_group", label: "Supplier Group", type: "link", doctype: "Supplier Group", placeholder: "All supplier groups" },
		{
			fieldname: "supplier",
			label: "Supplier",
			column: "party",
			type: "link",
			doctype: "Supplier",
			placeholder: "All suppliers",
			linkFilters: (values) => (values.supplier_group ? { supplier_group: values.supplier_group } : null),
		},
	],
}
