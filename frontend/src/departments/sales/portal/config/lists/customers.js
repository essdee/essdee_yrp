import { customersApi } from "@/api/masters"

const dash = (value) => value || "-"

/** Enabled or disabled customers, the select the Masters filters share; "Enabled" is the default as in legacy. */
export const statusFilter = {
	fieldname: "disabled",
	label: "Status",
	type: "select",
	options: ["Enabled", "Disabled"],
	default: "Enabled",
	toFilters: (value) => [["disabled", "=", value === "Disabled" ? 1 : 0]],
}

/** Masters > Customers: Fusion CustomerMasterTab columns, read through the masters list API and its count twin. */
export const customersList = {
	key: "customers",
	// Fusion's CustomerMasterTab keeps filters in component memory, including across Apply.
	localState: true,
	searchFields: ["customer_name", "name", "default_sales_partner", "city"],
	footerLoadedCount: true,
	doctype: "Customer",
	label: "Customers",
	singular: "Customer",
	sort: { fieldname: "creation", order: "asc" },
	tabs: [{ key: "all", label: "All", ...customersApi }],
	pageLengths: [50],
	pageRowNumbers: true,
	/** Fusion's pager and footer show the exact customer count, e.g. "1-50 of 2090" and "50 of 2090". */
	countUpperBound: 0,
	totals: [],
	footerCount: "customer_name",
	searchPlaceholder: "Search loaded customers",
	filterBar: true,
	emptyText: "No customers found",
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", align: "center", width: 70 },
		{ fieldname: "customer_name", label: "Customer Name", type: "customer", customerField: "name", width: 340 },
		{ fieldname: "default_sales_partner", label: "Sales Partner", type: "data", width: 240, align: "right", format: dash },
		{ fieldname: "city", label: "City", type: "data", width: 180, format: dash },
	],
	card: {
		title: "customer_name",
		lines: [
			{ label: "Sales Partner", fields: ["default_sales_partner"] },
			{ label: "City", fields: ["city"] },
		],
	},
	filters: [
		{ fieldname: "name", label: "ID", type: "link", doctype: "Customer", placeholder: "Filter customer" },
		{ fieldname: "customer_name", label: "Customer Name", type: "data" },
		{ fieldname: "city", label: "City", type: "data" },
		{ fieldname: "customer_group", label: "Customer Group", type: "link", doctype: "Customer Group" },
		{ fieldname: "default_sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner", placeholder: "Filter sales partner" },
		statusFilter,
	],
	detail: { component: () => import("@/components/masters/customers/CustomerDetailDialog.vue") },
}
