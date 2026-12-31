import { categoryFilter } from "@/components/list/category-filter"
import { customerwiseReceivedReport } from "./customerwise-received"
import { shiftToday } from "./dates"
import { itemFilter } from "./itemwise-pending"

/** Orders > Itemwise Orders Received: the Itemwise Received report run on the server (Fusion OrderItemwiseReport, received mode). */
export const itemwiseReceivedReport = {
	key: "itemwise-received",
	source: "server",
	label: "Itemwise Orders Received",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	searchPlaceholder: "Search loaded items",
	filterTitle: "Itemwise Orders Received Filters",
	/** Fusion lists the biggest Total Boxes first, the header showing that sort. */
	defaultSort: { fieldname: "total", order: "desc" },
	emptyText: "No received items found.",
	/** A click on an item opens its order lines. */
	drilldown: {
		report: customerwiseReceivedReport,
		rowFilter: "item",
		keepFilters: ["from_date", "to_date", "sales_partner", "customer", "order_type"],
		title: (row) => `${row.item_name || row.item} Order Details`,
	},
	filters: [
		{
			fieldname: "order_date",
			label: "Date",
			type: "date-range",
			rangeLabels: ["Start Date", "End Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [shiftToday({ months: -1 }), shiftToday()],
			messages: { from: "Select both start and end dates.", to: "Select both start and end dates.", order: "Start date cannot be after end date." },
		},
		{ fieldname: "sales_partner", label: "Sales Partner", chipLabel: "Partner", type: "link", doctype: "Sales Partner" },
		{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer" },
		{
			fieldname: "order_type",
			label: "Order Type",
			type: "select",
			placeholder: "All",
			options: [
				{ label: "Primary (Wholesale)", value: "Primary" },
				{ label: "Secondary (Retail)", value: "Secondary" },
			],
		},
		itemFilter,
		{
			fieldname: "item_columns",
			label: "Item Columns",
			type: "multi-link",
			doctype: "YRP Item Category",
			placeholder: "Select columns",
			queryKey: "category",
		},
		// Fusion's received report accepts several values for every category.
		{ ...categoryFilter, multiple: true },
	],
}
