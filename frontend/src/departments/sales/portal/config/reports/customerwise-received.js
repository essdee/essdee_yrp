/** Itemwise Orders Received drill-down: one item's order lines (Fusion OrderItemDrilldownDialog, received), shown in a dialog. */
export const customerwiseReceivedReport = {
	key: "customerwise-received",
	source: "server",
	label: "Order Details",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	searchPlaceholder: "Search order details",
	emptyText: "No order details found.",
	filters: [],
}
