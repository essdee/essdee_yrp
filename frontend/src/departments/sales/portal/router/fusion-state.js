/** Translate Fusion bookmarks without losing filter state or document identity. */
const token = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")
const aliases = {
	orders: { pendingitemreport: "pending_item_report", ordersurvey: "order_survey", pendingorders: "pending", allorders: "all", itemwisependingreport: "pending_item_report", itemwiseordersreceived: "received_report", itemwiseorderscancelled: "cancelled_report" },
	"packing-slips": { allpackingslip: "all", pickupmanifest: "manifested" },
	"sales-representative": { visits: "visit_details" },
}

export function translateFusionState(to) {
	// Also accepts /partner/web/... pasted into an already-mounted portal.
	if (/^\/web(?:\/|$)/.test(to.path)) return { path: to.path.slice(4) || "/", query: to.query, hash: to.hash, replace: true }
	const workspace = to.meta.workspace
	if (!workspace) return null
	const query = { ...to.query }
	const raw = query.tab
	if (workspace.key === "masters" && raw === "schemes") return { name: "scheme-masters", query: { ...query, tab: undefined }, replace: true }
	const key = aliases[workspace.key]?.[token(raw)]
	const tab = workspace.tabs.find((tab) => tab.key === key || token(tab.key) === token(raw) || token(tab.label) === token(raw))
	if (tab && raw !== tab.key) query.tab = tab.key
	if (typeof query.document === "string" && query.document && !to.params.name) {
		const active = tab ?? workspace.tabs.find((tab) => tab.list?.detailRoute)
		let detail = !query.panel || ["invoice", "stock-entry"].includes(query.panel) ? active?.list?.detailRoute : null
		if (query.panel === "pickup-manifest") detail = "pickup-manifests-detail"
		if (detail) {
			const name = query.document
			delete query.document
			return { name: detail, params: { name }, query, replace: true }
		}
	}
	return JSON.stringify(query) !== JSON.stringify(to.query) ? { path: to.path, query, hash: to.hash, replace: true } : null
}

/** Old report dialogs own their own query state; their document is an Item, not an order/slip. */
export function getReportPanel(key) {
	const panel = {
		"itemwise-pending": "pending-item",
		"itemwise-received": "order-item-received",
		"itemwise-cancelled": "order-item-cancelled",
		"datewise-item-packed": "packed-item",
	}[key]
	if (!panel) return null
	return { panel, documentKey: key === "datewise-item-packed" ? "packed_item" : "document", panelKey: key === "datewise-item-packed" ? "report_panel" : "panel" }
}
