import { monthStart, shiftToday } from "./dates"

/** Sales Representative > Retail Demand: the YRP Retail Demand report run on the server. */
export const retailDemandReport = {
	key: "retail-demand",
	source: "server",
	label: "Retail Demand",
	access: { doctype: "YRP Retail Order", ptype: "report" },
	searchPlaceholder: "Search retail demand",
	filterTitle: "Retail Demand Filters",
	emptyText: "No retail demand found",
	filters: [
		{
			fieldname: "order_date",
			label: "Date",
			type: "date-range",
			rangeLabels: ["From Date", "To Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [monthStart(), shiftToday()],
			messages: { from: "From Date is mandatory", to: "To Date is mandatory" },
		},
		{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer", placeholder: "All customers" },
		{
			fieldname: "item_code",
			label: "Item",
			type: "link",
			doctype: "Item",
			placeholder: "All items",
			access: { doctype: "Item", ptype: "read" },
		},
		{ fieldname: "uom", label: "UOM", type: "link", doctype: "UOM", placeholder: "All UOMs" },
		{
			fieldname: "sales_person",
			label: "Sales Person",
			type: "link",
			doctype: "Sales Person",
			placeholder: "All sales persons",
			access: { doctype: "Sales Person", ptype: "read" },
		},
	],
}
