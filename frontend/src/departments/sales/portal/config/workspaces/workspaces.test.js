import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { navigation } from "@/config/navigation"
import policyFile from "../../../../essdee_yrp_partner/permissions/policy.json"
import { useBootStore } from "@/stores/boot"
import { canAccessItem } from "@/permissions"
import { reports } from "@/config/reports"
import { getDetailRoutes, validateWorkspace, workspaces } from "."
import { getActiveTab, getTabCount, getVisibleTabs, isListRoute } from "./tabs"

const byKey = Object.fromEntries(workspaces.map((workspace) => [workspace.key, workspace]))
const allow = (...doctypes) => {
	useBootStore().permissions = Object.fromEntries(doctypes.map((doctype) => [doctype, { read: true }]))
}
/** Report permission on top of read, as the Accounts report tabs need. */
const allowReports = (...doctypes) => {
	for (const doctype of doctypes) useBootStore().permissions[doctype] = { read: true, report: true }
}
/** Fresh stores where the server runs every report, so tab gates show their own rules. */
const reset = () => {
	setActivePinia(createPinia())
	useBootStore().reports = reports.map((report) => report.key)
}
const grant = (...keys) => {
	useBootStore().policy = keys
}
const ALL_POLICIES = [
	"pages.orders",
	"navigation.orders",
	"components.orderTabs.operations",
	"components.orderTabs.pendingItemReport",
	"routePolicies.orderDetail",
	"pages.agent",
	"components.agentTabs.retailOrder",
	"components.agentTabs.retailSummary",
	"pages.accounts",
	"components.accountTabs.standard",
	"components.accountTabs.lrEntry",
	"pages.masters",
	"components.masterTabs.customers",
	"components.masterTabs.items",
	"pages.packingSlips",
	"pages.salesRepresentative",
]

describe("workspaces", () => {
	beforeEach(reset)

	it("keeps the orders urls: list tabs share one dialog route at /orders/:name", () => {
		const orders = byKey.orders
		expect(orders.tabs.map((tab) => [tab.key, tab.fixedTab])).toEqual([
			["dashboard", undefined],
			["draft", "draft"],
			["pending", "pending"],
			["all", "all"],
			["pending_item_report", undefined],
			["received_report", undefined],
			["cancelled_report", undefined],
			["order_survey", undefined],
			["payment_commitment", undefined],
		])
		expect(getDetailRoutes(orders).map((route) => [route.path, route.name])).toEqual([[":name", "orders-detail"]])
	})

	it("puts other dialogs under /<workspace>/<tab>/:name", () => {
		const paths = (key) => getDetailRoutes(byKey[key]).map((route) => [route.path, route.name])
		expect(paths("masters")).toEqual([
			["customers/:name", "customers-detail"],
			["items/:name", "products-detail"],
			["sales-partners/:name", "sales-partners-detail"],
		])
		expect(paths("accounts")).toEqual([])
		expect(paths("agent")).toEqual([["retail_order/:name", "retail-orders-detail"], ["retail_summary/:name", "retail-summaries-detail"]])
	})

	it("shows only permitted tabs and falls back to the default, then the first (tab gates)", () => {
		grant(...ALL_POLICIES)
		allow("Customer", "Item")
		expect(getVisibleTabs(byKey.masters).map((tab) => tab.key)).toEqual(["customers", "items"])
		expect(getActiveTab(byKey.masters, "bogus").key).toBe("customers")
		allow("Item")
		expect(getActiveTab(byKey.masters, "customers").key).toBe("items")
		expect(byKey.masters.access()).toBe(true)
		allow()
		expect(byKey.masters.access()).toBe(false)
	})

	it("gates Accounts on Sales Invoice read and Agent on any retail tab", () => {
		grant(...ALL_POLICIES)
		allow("YRP Retail Order Summary")
		expect(byKey.agent.access()).toBe(true)
		expect(getActiveTab(byKey.agent).key).toBe("retail_summary")
		expect(byKey.accounts.access()).toBe(false)
		allow("Sales Invoice")
		expect(byKey.accounts.access()).toBe(false)
		allowReports("Sales Invoice")
		expect(getVisibleTabs(byKey.accounts).map((tab) => tab.key)).toEqual(["sales", "lr"])
		expect(getActiveTab(byKey.accounts).key).toBe("sales")
		allow("GL Entry")
		allowReports("Sales Invoice")
		expect(getVisibleTabs(byKey.accounts).map((tab) => tab.key)).toEqual(["sales", "outstanding", "lr"])
		grant(...ALL_POLICIES, "components.accountTabs.collectionFollowUp")
		expect(getVisibleTabs(byKey.accounts).map((tab) => tab.key)).toEqual(["sales", "outstanding", "lr", "collection"])
	})

	it("shows Sales Comparison and Accounts Survey Report after the retail tabs (Fusion order and policies)", () => {
		grant(...ALL_POLICIES, "components.agentTabs.comparison", "components.agentTabs.survey")
		allow("YRP Retail Order", "YRP Delivery Note")
		allowReports("Sales Invoice", "GL Entry")
		expect(getVisibleTabs(byKey.agent).map((tab) => [tab.key, tab.label])).toEqual([
			["retail_order", "Retail Order"],
			["comparison", "Sales Comparison"],
			["survey", "Accounts Survey Report"],
		])
		allow("YRP Retail Order")
		allowReports("Sales Invoice", "GL Entry")
		expect(getVisibleTabs(byKey.agent).map((tab) => tab.key)).toEqual(["retail_order", "survey"])
		useBootStore().reports = []
		expect(getVisibleTabs(byKey.agent).map((tab) => tab.key)).toEqual(["retail_order"])
	})

	it("shows Commission last on its policy, and Calculate Commission only to those who may create a statement", () => {
		const calculate = byKey.agent.actions.find((action) => action.key === "calculate-commission")
		grant(...ALL_POLICIES, "components.agentTabs.commission")
		allow("YRP Retail Order")
		expect(getVisibleTabs(byKey.agent).map((tab) => [tab.key, tab.label])).toEqual([
			["retail_order", "Retail Order"],
			["commission", "Commission"],
		])
		expect([calculate.tab, canAccessItem(calculate)]).toEqual(["commission", false])
		useBootStore().permissions["EYP Commission Statement"] = { read: true, create: true }
		expect(canAccessItem(calculate)).toBe(true)
	})

	it("shows Customer, Retailer and Chat first, each on its policy and reads (Fusion order)", () => {
		grant(...ALL_POLICIES, "components.agentTabs.customer", "components.agentTabs.retailer", "components.agentTabs.chat")
		allow("YRP Retail Order", "YRP Retailer", "EYP Customer Retailer Chat")
		allowReports("EYP Points Entry")
		expect(getVisibleTabs(byKey.agent).map((tab) => [tab.key, tab.label])).toEqual([
			["customer_points", "Customer"],
			["retailer_points", "Retailer"],
			["chat", "Chat"],
			["retail_order", "Retail Order"],
		])
		expect(getActiveTab(byKey.agent).key).toBe("retail_order")
		allow("YRP Retail Order")
		allowReports("EYP Points Entry")
		expect(getVisibleTabs(byKey.agent).map((tab) => tab.key)).toEqual(["customer_points", "retail_order"])
		grant(...ALL_POLICIES)
		expect(getVisibleTabs(byKey.agent).map((tab) => tab.key)).toEqual(["retail_order"])
	})

	it("shows the Sales Representative tabs in Fusion order, each behind its own gate", () => {
		grant("pages.salesRepresentative")
		allowReports("YRP Visit")
		const workspace = byKey["sales-representative"]
		expect(getVisibleTabs(workspace).map((tab) => [tab.key, tab.label, tab.filterGroup])).toEqual([
			["summary", "Summary", "sales-rep"],
			["visit_details", "Visit Details", "sales-rep"],
			["sales_person", "Sales Person", "sales-rep"],
		])
		expect(getActiveTab(workspace, undefined).key).toBe("summary")
		expect(workspace.access()).toBe(true)
		grant("pages.salesRepresentative", "components.attendanceReport.view", "components.dailyWorkingSummary.view")
		useBootStore().permissions = { "YRP Visit": { read: true, report: true }, "Sales Person": { read: true }, "EYP Salesman Product": { read: true } }
		expect(getVisibleTabs(workspace).map((tab) => tab.key)).toEqual(["summary", "attendance", "attendance_report", "daily_summary", "visit_details", "sales_person", "salesman_products"])
		grant()
		expect(workspace.access()).toBe(false)
	})

	it("loads a list only on its own route or as the active tab", () => {
		grant(...ALL_POLICIES)
		allow("YRP Sales Order", "Customer", "Item")
		const at = (meta, tab) => ({ meta, query: tab ? { tab } : {} })
		expect(isListRoute(at({ workspace: byKey.masters }, "items"), "products")).toBe(true)
		expect(isListRoute(at({ workspace: byKey.masters }, "items"), "customers")).toBe(false)
		expect(isListRoute(at({ workspace: byKey.orders, list: { key: "orders" } }, "all"), "orders")).toBe(true)
		expect(isListRoute(at({ list: { key: "packing-slips" } }), "packing-slips")).toBe(true)
	})

	it("counts list tabs from their pinned list tab", () => {
		const counts = { orders: { draft: 3, pending: 9, all: 0 }, products: { all: 45 } }
		expect(byKey.orders.tabs.map((tab) => getTabCount(tab, counts))).toEqual([undefined, 3, 9, undefined, undefined, undefined, undefined, undefined, undefined])
		expect(byKey.masters.tabs.map((tab) => getTabCount(tab, counts))).toEqual([undefined, 45, undefined, undefined])
	})

	it("shows the Supplier tabs in Fusion order, each only where the site lets the user read its data", () => {
		const supplier = byKey.supplier
		expect(supplier.tabs.map((tab) => [tab.key, tab.label])).toEqual([
			["ledger", "Supplier Ledger"],
			["outstanding", "Supplier Outstanding"],
			["payments", "Supplier Payment List"],
		])
		grant("pages.supplier")
		expect(supplier.access()).toBe(false)
		allow("Essdee Bulk Payment")
		expect(getVisibleTabs(supplier).map((tab) => tab.key)).toEqual(["payments"])
		allowReports("GL Entry")
		expect(getVisibleTabs(supplier).map((tab) => tab.key)).toEqual(["ledger", "outstanding", "payments"])
		expect(getActiveTab(supplier).key).toBe("ledger")
		useBootStore().reports = []
		expect(getVisibleTabs(supplier).map((tab) => tab.key)).toEqual(["payments"])
		grant()
		expect(supplier.access()).toBe(false)
	})

	it("rejects malformed workspaces", () => {
		expect(() => validateWorkspace({ key: "x", tabs: [{ key: "a", type: "list" }] })).toThrow(/needs "list"/)
		expect(() => validateWorkspace({ key: "x", tabs: [{ key: "a", type: "component", component: {} }, { key: "a", type: "component", component: {} }] })).toThrow(/duplicate/)
	})
})

describe("Fusion policy gates", () => {
	beforeEach(reset)

	it("needs the page policy as well as native read for each workspace", () => {
		allow("YRP Sales Order", "Customer", "Item", "YRP Retail Order", "YRP Retail Order Summary")
		allowReports("Sales Invoice")
		grant(...ALL_POLICIES.filter((key) => !key.startsWith("pages.")))
		expect(workspaces.filter((workspace) => workspace.access()).map((workspace) => workspace.key)).toEqual([])
		grant(...ALL_POLICIES)
		expect(workspaces.filter((workspace) => workspace.access()).map((workspace) => workspace.key)).toEqual(["orders", "agent", "accounts", "masters"])
	})

	it("hides Orders list tabs without the operations policy, as for a Report User", () => {
		allow("YRP Sales Order")
		grant("pages.orders", "navigation.orders")
		expect(getVisibleTabs(byKey.orders)).toEqual([])
		expect(byKey.orders.access()).toBe(false)
		grant("pages.orders", "navigation.orders", "components.orderTabs.operations")
		expect(getVisibleTabs(byKey.orders).map((tab) => tab.key)).toEqual(["draft", "pending", "all"])
	})

	it("shows Itemwise Pending Report after All Orders with its Fusion policy and report permission", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true, report: true } }
		grant("pages.orders", "components.orderTabs.operations")
		expect(getVisibleTabs(byKey.orders).map((tab) => tab.key)).toEqual(["dashboard", "draft", "pending", "all"])
		grant("pages.orders", "components.orderTabs.pendingItemReport")
		expect(getVisibleTabs(byKey.orders).map((tab) => [tab.key, tab.label])).toEqual([["pending_item_report", "Itemwise Pending Report"]])
		expect(getActiveTab(byKey.orders).key).toBe("pending_item_report")
		allow("YRP Sales Order")
		expect(byKey.orders.access()).toBe(false)
	})

	it("shows Itemwise Orders Received and Cancelled after the pending report with their Fusion policy and report permission", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true, report: true } }
		grant("pages.orders", "components.orderTabs.pendingItemReport", "components.orderTabs.itemwiseReports")
		expect(getVisibleTabs(byKey.orders).map((tab) => [tab.key, tab.label])).toEqual([
			["pending_item_report", "Itemwise Pending Report"],
			["received_report", "Itemwise Orders Received"],
			["cancelled_report", "Itemwise Orders Cancelled"],
		])
		allow("YRP Sales Order")
		grant("pages.orders", "components.orderTabs.itemwiseReports")
		expect(getVisibleTabs(byKey.orders)).toEqual([])
	})

	it("shows the Dashboard first and the Order Survey Report last, each with its Fusion policy", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true, report: true } }
		grant("pages.orders", "components.orderTabs.orderSurvey")
		expect(getVisibleTabs(byKey.orders).map((tab) => [tab.key, tab.label])).toEqual([["order_survey", "Order Survey Report"]])
		grant("pages.orders", "components.orderTabs.operations", "components.orderTabs.itemwiseReports", "components.orderTabs.orderSurvey")
		expect(getVisibleTabs(byKey.orders).map((tab) => tab.key)).toEqual(["dashboard", "draft", "pending", "all", "received_report", "cancelled_report", "order_survey"])
		allow("YRP Sales Order")
		expect(getVisibleTabs(byKey.orders).map((tab) => tab.key)).toEqual(["draft", "pending", "all"])
	})

	it("hides report tabs the server will not run for the user, so nobody lands on a refused tab", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true, report: true }, "Sales Invoice": { read: true, report: true } }
		grant(
			"pages.orders",
			"components.orderTabs.operations",
			"components.orderTabs.pendingItemReport",
			"components.orderTabs.itemwiseReports",
			"components.orderTabs.orderSurvey",
			"pages.accounts",
			"components.accountTabs.standard",
			"components.accountTabs.lrEntry",
		)
		useBootStore().reports = ["itemwise-pending", "itemwise-received", "lr-entries"]
		expect(getVisibleTabs(byKey.orders).map((tab) => tab.key)).toEqual(["draft", "pending", "all", "pending_item_report", "received_report"])
		expect(getActiveTab(byKey.orders, "order_survey").key).toBe("draft")
		expect(getActiveTab(byKey.accounts).key).toBe("lr")
		useBootStore().reports = []
		expect(byKey.accounts.access()).toBe(true)
		useBootStore().permissions = { "YRP Sales Order": { read: true, report: true }, "Sales Invoice": { read: true } }
		expect(byKey.accounts.access()).toBe(false)
	})

	it("lands internal users on Pending Orders and partners on the Dashboard (Fusion landing tab)", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true, report: true } }
		grant("pages.orders", "components.orderTabs.operations")
		expect(getActiveTab(byKey.orders).key).toBe("dashboard")
		useBootStore().isInternal = true
		expect(getActiveTab(byKey.orders).key).toBe("pending")
		expect(getActiveTab(byKey.orders, "dashboard").key).toBe("dashboard")
	})

	it("gates the order dialog route on routePolicies.orderDetail", () => {
		const [route] = getDetailRoutes(byKey.orders)
		allow("YRP Sales Order")
		grant("components.orderTabs.operations")
		expect(canAccessItem(route.meta)).toBe(false)
		grant("routePolicies.orderDetail")
		expect(canAccessItem(route.meta)).toBe(true)
	})

	it("gates tabs with Fusion tab keys: Merchandiser sees Items but not Customers", () => {
		allow("Customer", "Item")
		grant("pages.masters", "components.masterTabs.items")
		expect(getVisibleTabs(byKey.masters).map((tab) => tab.key)).toEqual(["items"])
	})

	it("keeps Masters at Customers and Items even for scheme managers", () => {
		allow("Item")
		grant("pages.masters", "components.masterTabs.items")
		expect(getVisibleTabs(byKey.masters).map((tab) => tab.key)).toEqual(["items"])
		grant("pages.masters", "components.masterTabs.items", "components.masterTabs.schemes")
		expect(getVisibleTabs(byKey.masters).map((tab) => [tab.key, tab.type])).toEqual([
			["items", "list"],
		])
	})

	it("shows Prices and Sales Partners only to their tab policies, with one New action per tab", () => {
		allow("Customer", "Item", "Sales Partner")
		grant("pages.masters", "components.masterTabs.customers", "components.masterTabs.items")
		expect(getVisibleTabs(byKey.masters).map((tab) => tab.key)).toEqual(["customers", "items"])
		grant("pages.masters", "components.masterTabs.prices", "components.masterTabs.salesPartners")
		expect(getVisibleTabs(byKey.masters).map((tab) => tab.key)).toEqual(["prices", "sales_partners"])
		expect(byKey.masters.actions.map((action) => [action.tab, action.to.name, action.access.policy])).toEqual([
			["customers", "customer-new", "components.masterActions.createCustomer"],
			["items", "template-new", "components.masterActions.createItem"],
			["prices", "masters", "components.masterActions.createPriceList"],
			["sales_partners", "sales-partner-new", "components.masterActions.createSalesPartner"],
		])
	})

	it("offers Create on Salesman Products and New Sales Person on Sales Person, with their dialogs as routes", () => {
		const workspace = byKey["sales-representative"]
		expect(workspace.actions).toEqual([
			expect.objectContaining({ tab: "salesman_products", to: { name: "salesman-product-new", query: { tab: "salesman_products" } }, access: { policy: "components.salesmanProductActions.create" } }),
			expect.objectContaining({ tab: "sales_person", to: { name: "sales-person-new" }, access: { policy: "components.salesPersonActions.create" } }),
		])
		expect(workspace.routes.map((route) => [route.path, route.name, route.meta.access.policy])).toEqual([
			["salesman_products/new", "salesman-product-new", "components.salesmanProductActions.create"],
			["sales-person/new", "sales-person-new", "components.salesPersonActions.create"],
			["sales-person/:name/edit", "sales-person-edit", "components.salesPersonActions.manage"],
		])
		expect(workspace.tabs.map((tab) => tab.key)).toEqual(["summary", "attendance", "attendance_report", "daily_summary", "visit_details", "sales_person", "salesman_products"])
	})

	it("needs navigation.orders for the Orders nav item", () => {
		allow("YRP Sales Order")
		grant(...ALL_POLICIES.filter((key) => key !== "navigation.orders"))
		expect(navigation.filter(canAccessItem).map((item) => item.name)).not.toContain("orders")
		expect(byKey.orders.access()).toBe(true)
	})

	it("uses only keys that exist in the server policy file", () => {
		const keys = new Set(Object.keys(policyFile.policies))
		expect(ALL_POLICIES.filter((key) => !keys.has(key))).toEqual([])
	})
})

describe("navigation", () => {
	beforeEach(reset)

	it("lists the workspaces in Fusion's sidebar order", () => {
		expect(navigation.map((item) => item.name)).toEqual([
			"orders",
			"order-process",
			"packing-slips",
			"stock",
			"scheme",
			"accounts",
			"supplier",
			"agent",
			"return-goods",
			"sales-representative",
			"distributor-stock",
			"masters",
			"merchandiser",
			"fabric-bills",
			"audit",
		])
		expect(byKey.agent.path).toBe("agents")
		expect(navigation.find((item) => item.name === "accounts").label).toBe("Accounts")
		expect(byKey.accounts.title).toBe("Accounting")
	})

	it("shows a workspace only to users who can open it", () => {
		grant(...ALL_POLICIES)
		allow("Customer")
		allowReports("Sales Invoice")
		expect(navigation.filter(canAccessItem).map((item) => item.name)).toEqual(["accounts", "masters"])
	})
})
