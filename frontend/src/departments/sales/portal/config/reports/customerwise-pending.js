/** Itemwise Pending drill-down: one item's open order lines (Fusion PendingItemDetailDialog), shown in a dialog.
 * Rows are selectable for Make Picklist and Close Selected Orders; pick listed lines start selected. */
export const customerwisePendingReport = {
	key: "customerwise-pending",
	source: "server",
	label: "Pending Order Details",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	searchPlaceholder: "Search customerwise order details",
	emptyText: "No pending order details found.",
	filters: [],
	selection: { key: (row) => row.so_details, preselect: (row) => Boolean(row.pick_listed) },
	/** Pick state must be current: never reuse an earlier run. */
	alwaysFresh: true,
}
