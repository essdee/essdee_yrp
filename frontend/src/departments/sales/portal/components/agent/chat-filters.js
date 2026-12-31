/** Fusion's "Agent Chat Filters": Agent, then Customer narrowed to it, then Retailer narrowed to the customer. */
export const chatFilters = [
	{ fieldname: "sales_partner", label: "Agent", type: "link", doctype: "Sales Partner", placeholder: "Search Agent" },
	{
		fieldname: "customer",
		label: "Customer",
		type: "link",
		doctype: "Customer",
		placeholder: "Search Customer",
		dependsOn: ["sales_partner"],
		linkFilters: (values) => (values.sales_partner ? { default_sales_partner: values.sales_partner } : null),
	},
	{
		fieldname: "retailer",
		label: "Retailer",
		type: "link",
		doctype: "YRP Retailer",
		placeholder: "Search Retailer",
		dependsOn: ["sales_partner", "customer"],
		linkFilters: (values) => (values.customer ? { customer: values.customer } : null),
	},
]
