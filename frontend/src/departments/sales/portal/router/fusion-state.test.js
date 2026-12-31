import { describe, expect, it } from "vitest"
import { getReportPanel, translateFusionState } from "./fusion-state"

const list = { detailRoute: "orders-detail" }
const workspace = { key: "orders", tabs: [{ key: "dashboard", label: "Dashboard" }, { key: "pending", label: "Pending Orders", list }] }
const route = (query) => ({ path: "/orders", meta: { workspace }, query, params: {} })

describe("Fusion URL state", () => {
	it("translates old tabs and document keys, keeping filters", () => {
		expect(translateFusionState(route({ tab: "Pending", document: "SO/1", customer: "C-1" }))).toEqual({ name: "orders-detail", params: { name: "SO/1" }, query: { tab: "pending", customer: "C-1" }, replace: true })
	})
	it("does not redirect normalized routes in a loop", () => {
		expect(translateFusionState(route({ tab: "pending" }))).toBeNull()
	})
	it("accepts a pasted web path without dropping its state", () => {
		expect(translateFusionState({ path: "/web/orders", query: { tab: "Draft" }, hash: "" })).toEqual({ path: "/orders", query: { tab: "Draft" }, hash: "", replace: true })
	})
	it("maps the pickup manifest panel instead of treating it as a packing slip", () => {
		const to = route({ document: "MAN-1", panel: "pickup-manifest" })
		to.meta = { workspace: { key: "packing-slips", tabs: [{ key: "draft", default: true, list: { detailRoute: "packing-slips-detail" } }] } }
		expect(translateFusionState(to).name).toBe("pickup-manifests-detail")
	})
})

it("keeps report and commitment document identities separate from order routes", () => {
	for (const panel of ["pending-item", "order-item-received", "payment-commitment"]) {
		expect(translateFusionState(route({ tab: "pending", panel, document: "LOCAL ITEM" }))).toBeNull()
	}
	expect(getReportPanel("datewise-item-packed")).toEqual({ panel: "packed-item", documentKey: "packed_item", panelKey: "report_panel" })
})
it("translates Fusion report key spellings", () => {
	const to = route({ tab: "PendingItemReport", panel: "pending-item", document: "LOCAL ITEM" })
	to.meta = { workspace: { key: "orders", tabs: [{ key: "pending_item_report", label: "Itemwise Pending Report" }] } }
	expect(translateFusionState(to).query).toEqual({ tab: "pending_item_report", panel: "pending-item", document: "LOCAL ITEM" })
})
