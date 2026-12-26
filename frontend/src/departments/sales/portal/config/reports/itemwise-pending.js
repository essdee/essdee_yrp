import { warehouseFilter } from "./warehouse"
import { categoryFilter } from "@/components/list/category-filter"
import { customerwisePendingReport } from "./customerwise-pending"

/** Cut sizes show only to YRP Bin readers, who see stock boxes; others see the status only. */
const stockAccess = { doctype: "YRP Bin", ptype: "read" }
/** Fusion `isInternalUser`: Sort By and Sort Direction. Empty is the server default (Order, Highest first), so no
 * chip shows; a Stock sort needs stock boxes, else the server sorts by Order. */
const internalAccess = { policy: "components.orderActions.viewInternalPendingFields" }
/** The itemwise order reports run on the server for one item (a template's sizes, or the item itself). */
export const itemFilter = { fieldname: "item", label: "Item", type: "link", doctype: "Item", placeholder: "All items", queryKey: "not_variant" }

/** Orders > Itemwise Pending Report: the Itemwise Pending report run on the server (Fusion ItemwisePendingReport). */
export const itemwisePendingReport = {
	key: "itemwise-pending",
	source: "server",
	label: "Itemwise Pending Report",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	searchPlaceholder: "Search loaded items",
	filterTitle: "Pending Report Filters",
	emptyText: "No pending items found.",
	/** Pending, or the recommendation queue for Pending Recommendation managers (Fusion's mode switch). */
	view: () => import("@/components/orders/recommendations/ItemwisePendingView.vue"),
	/** A click on an item opens its order lines. */
	drilldown: {
		report: customerwisePendingReport,
		rowFilter: "item",
		keepFilters: ["sales_partner", "customer", "order_type", "pending_order_categorization", "combo", "show_combo_items", "warehouse"],
		title: (row) => `${row.item_name || row.item} Pending Order Details`,
		dialog: () => import("@/components/orders/pending-item/PendingItemDetailDialog.vue"),
	},
	filters: [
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
		{
			fieldname: "pending_order_categorization",
			label: "Order Categorisation",
			chipLabel: "Category",
			type: "select",
			placeholder: "All",
			options: ["Stock Not Available", "Late Payment", "Scheduled", "Hold By Agent", "Hold By Party", "Others"],
		},
		{ fieldname: "combo", label: "Order Combo", chipLabel: "Combo", type: "link", doctype: "EYP Order Combo" },
		{ fieldname: "sort_by", label: "Sort By", type: "select", placeholder: "Order", options: ["Stock"], access: internalAccess },
		{
			fieldname: "sort_direction",
			label: "Sort Direction",
			type: "select",
			placeholder: "Highest first",
			options: ["Lowest first"],
			access: internalAccess,
		},
		warehouseFilter,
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
		{ fieldname: "show_combo_items", label: "Show combo items", chipLabel: "Showing combo items", type: "check" },
		{ fieldname: "show_cut_sizes_only", label: "Show cut sizes only", chipLabel: "Cut sizes only", type: "check", access: stockAccess },
	],
}
