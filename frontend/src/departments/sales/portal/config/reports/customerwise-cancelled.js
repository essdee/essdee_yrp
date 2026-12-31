/** Itemwise Cancelled drill-down: one item's cancelled order lines with their reasons (Fusion OrderItemDrilldownDialog, cancelled). */
export const customerwiseCancelledReport = {
	key: "customerwise-cancelled",
	source: "server",
	label: "Order Details",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	searchPlaceholder: "Search order details",
	emptyText: "No order details found.",
	filters: [],
}
