/** Datewise Item Packed drill-down: one item's packed boxes per customer or per packing slip (Fusion Packed Details). */
export const packedItemDetailReport = {
	key: "packed-item-detail",
	source: "server",
	label: "Packed Details",
	access: [{ policy: "pages.packingSlips" }, { doctype: "YRP Delivery Note", ptype: "report" }],
	searchPlaceholder: "Search packed details",
	emptyText: "No packed items found for the selected filters.",
	filters: [],
}

/** Fusion "Packing Slip Wise Packed": nothing loads until a customer is chosen or all customers are asked
 * for; a slip opens its detail over the report. */
export const packedSlipDetailReport = {
	...packedItemDetailReport,
	filters: [
		{ fieldname: "customer", label: "Select Customer", type: "link", doctype: "Customer", toolbar: true, toolbarClass: "w-60" },
		{ fieldname: "all_customers", label: "Fetch all customer details", type: "check", toolbar: true, local: true },
	],
	runWhen: (values) => Boolean(values.customer || values.all_customers),
	idleText: "Select a customer or enable all customer details.",
	links: {
		packing_slip: {
			route: (name) => ({ name: "packing-slips-detail", params: { name } }),
			label: (name) => `Open packing slip ${name}`,
		},
	},
}
