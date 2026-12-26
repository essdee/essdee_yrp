import { categoryFilter } from "@/components/list/category-filter"
import { ORDER_CANCELLATION_REASONS } from "@/components/orders/cancellation"
import { customerwiseCancelledReport } from "./customerwise-cancelled"
import { shiftToday } from "./dates"
import { itemFilter } from "./itemwise-pending"

/** Orders > Itemwise Orders Cancelled: the Itemwise Cancelled report run on the server (Fusion OrderItemwiseReport, cancelled mode). */
export const itemwiseCancelledReport = {
	key: "itemwise-cancelled",
	source: "server",
	label: "Itemwise Orders Cancelled",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	searchPlaceholder: "Search loaded items",
	filterTitle: "Itemwise Orders Cancelled Filters",
	/** Fusion lists the biggest Total Boxes first, the header showing that sort. */
	defaultSort: { fieldname: "total", order: "desc" },
	emptyText: "No cancelled items found.",
	/** A click on an item opens its order lines. */
	drilldown: {
		report: customerwiseCancelledReport,
		rowFilter: "item",
		keepFilters: ["from_date", "to_date", "sales_partner", "customer", "order_type", "cancel_reason"],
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
			messages: { from: "Select both start and end dates.", to: "Select both start and end dates." },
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
		{ fieldname: "cancel_reason", label: "Cancel Reason", type: "select", placeholder: "All reasons", options: [...ORDER_CANCELLATION_REASONS] },
		itemFilter,
		{
			fieldname: "item_columns",
			label: "Item Columns",
			type: "multi-link",
			doctype: "YRP Item Category",
			placeholder: "Select columns",
			queryKey: "category",
		},
		categoryFilter,
	],
}
