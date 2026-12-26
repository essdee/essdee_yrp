import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { navigation } from "@/config/navigation"
import { useBootStore } from "@/stores/boot"
import { canAccessItem } from "@/permissions"
import { routes } from "@/router/routes"
import { getDetailRoutes, workspaces } from "."
import { auditPageRoutes } from "./audit"
import { getActiveTab, getVisibleTabs } from "./tabs"

const audit = workspaces.find((workspace) => workspace.key === "audit")
const grant = (...keys) => {
	useBootStore().policy = keys
}
/** The DocPerms of the boot map, as the server sends them. */
const grantDoc = (doctype, ...ptypes) => {
	useBootStore().permissions = { [doctype]: Object.fromEntries(ptypes.map((ptype) => [ptype, 1])) }
}
const PROCESS = { doctype: "EYP Process Audit", ptype: "read" }
const PROCESS_CREATE = { doctype: "EYP Process Audit", ptype: "create" }
const FIXED_ASSETS = { policy: "components.auditTabs.fixedAssets" }
const FIXED_ASSETS_CREATE = { policy: "components.fixedAssets.create" }
const FIXED_ASSETS_VERIFY = { policy: "components.fixedAssets.verify" }

describe("audit workspace", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("opens at /audit behind pages.audit with Dashboard, Inventory and Process, Dashboard by default", () => {
		expect([audit.path, audit.label, audit.gate]).toEqual(["audit", "Audit", { policy: "pages.audit" }])
		expect(audit.tabs.map((tab) => [tab.key, tab.label, tab.type])).toEqual([
			["dashboard", "Dashboard", "component"],
			["inventory", "Inventory", "list"],
			["process", "Process", "list"],
			["asset-summary", "Asset Summary", "component"],
			["asset-register", "Asset Register", "list"],
			["fixed-assets", "Asset Verification", "list"],
			["asset-transfers", "Asset Transfers", "list"],
		])
		expect(audit.tabs[1].list.key).toBe("inventory-audits")
		// Process: just the process audits list (the IAD dashboard is on the Dashboard tab).
		expect([audit.tabs[2].list.key, audit.tabs[2].fixedTab, Boolean(audit.tabs[2].header)]).toEqual(["process-audits", "all", false])
		expect(audit.tabs.map((tab) => tab.access)).toEqual([
			{ policy: "pages.audit" },
			[{ policy: "pages.audit" }, { policy: "components.auditTabs.inventory" }],
			[{ policy: "pages.audit" }, PROCESS],
			[{ policy: "pages.audit" }, FIXED_ASSETS],
			[{ policy: "pages.audit" }, FIXED_ASSETS],
			[{ policy: "pages.audit" }, FIXED_ASSETS],
			[{ policy: "pages.audit" }, FIXED_ASSETS],
		])
		expect([audit.tabs[4].list.key, audit.tabs[4].fixedTab]).toEqual(["fixed-assets", "all"])
		expect([audit.tabs[6].list.key, audit.tabs[6].fixedTab]).toEqual(["asset-transfers", "all"])
		grant("pages.audit", "components.auditDashboard.view", "components.auditTabs.inventory")
		expect(audit.access()).toBe(true)
		expect(getVisibleTabs(audit).map((tab) => tab.key)).toEqual(["dashboard", "inventory"])
		expect(getActiveTab(audit, undefined).key).toBe("dashboard")
		expect(getActiveTab(audit, "process").key).toBe("dashboard")
		grant()
		expect(audit.access()).toBe(false)
	})

	it("shows Sales, Purchase and Stock Managers only the Dashboard and opens everyone on the Dashboard", () => {
		// Dashboard managers: pages.audit and the dashboard policy only.
		grant("pages.audit", "components.auditDashboard.view")
		expect(audit.access()).toBe(true)
		expect(getVisibleTabs(audit).map((tab) => tab.key)).toEqual(["dashboard"])
		expect(getActiveTab(audit, "inventory").key).toBe("dashboard")
		// YRP Staff: the Dashboard (their IAD numbers) by default, then Inventory.
		grant("pages.audit", "components.auditTabs.inventory")
		expect(getVisibleTabs(audit).map((tab) => tab.key)).toEqual(["dashboard", "inventory"])
		expect(getActiveTab(audit, undefined).key).toBe("dashboard")
		expect(getActiveTab(audit, "inventory").key).toBe("inventory")
		// pages.audit alone still opens the Dashboard (e.g. Managing Director, with process audit read).
		grant("pages.audit")
		expect(audit.access()).toBe(true)
		expect(getVisibleTabs(audit).map((tab) => tab.key)).toEqual(["dashboard"])
	})

	it("shows Create on Inventory behind its create policy", () => {
		expect(audit.actions.map((action) => [action.key, action.tab, action.label, action.access, action.to.name])).toEqual([
			["create-inventory-audit", "inventory", "Create", { policy: "routePolicies.auditInventoryCreate" }, "audit-inventory-new"],
			["create-process-audit", "process", "Create", PROCESS_CREATE, "audit-process-new"],
			["create-fixed-asset", "asset-register", "New Asset", FIXED_ASSETS_CREATE, "audit-asset-register-new"],
			["upload-fixed-assets", "asset-register", "Upload FAR", FIXED_ASSETS_CREATE, "audit-fixed-assets-upload"],
			["start-asset-verification", "fixed-assets", "Start verification", FIXED_ASSETS_CREATE, "audit-fixed-assets-new"],
			["create-asset-movement", "asset-transfers", "New DC", FIXED_ASSETS_VERIFY, "audit-asset-transfers-new"],
			["audit-settings", undefined, "Settings", { policy: "components.auditActions.settings" }, "audit-settings"],
		])
		// Create opens over the Inventory tab (the Dashboard is the default tab).
		expect(audit.actions[0].to.query).toEqual({ tab: "inventory" })
		expect(audit.routes.map((route) => [route.path, route.name, route.meta.access])).toEqual([
			["inventory/new", "audit-inventory-new", { policy: "routePolicies.auditInventoryCreate" }],
			["process/new", "audit-process-new", PROCESS_CREATE],
			["asset-register/new", "audit-asset-register-new", FIXED_ASSETS_CREATE],
			["fixed-assets/upload", "audit-fixed-assets-upload", FIXED_ASSETS_CREATE],
			["fixed-assets/new", "audit-fixed-assets-new", FIXED_ASSETS_CREATE],
			["asset-transfers/new", "audit-asset-transfers-new", FIXED_ASSETS_VERIFY],
			["settings", "audit-settings", { policy: "components.auditActions.settings" }],
		])
		grant("pages.audit")
		expect(audit.actions.filter(canAccessItem)).toEqual([])
		grant("pages.audit", "routePolicies.auditInventoryCreate")
		expect(audit.actions.filter(canAccessItem).map((action) => action.key)).toEqual(["create-inventory-audit"])
		grant("pages.audit")
		grantDoc("EYP Process Audit", "read", "create")
		expect(audit.actions.filter(canAccessItem).map((action) => action.key)).toEqual(["create-process-audit"])
	})

	it("shows the Process tab to users who read EYP Process Audit, after the Dashboard", () => {
		grant("pages.audit")
		grantDoc("EYP Process Audit", "read")
		expect(audit.access()).toBe(true)
		expect(getVisibleTabs(audit).map((tab) => tab.key)).toEqual(["dashboard", "process"])
		expect(getActiveTab(audit, undefined).key).toBe("dashboard")
		expect(getActiveTab(audit, "process").key).toBe("process")
		expect(audit.actions[1].to.query).toEqual({ tab: "process" })
	})

	it("opens an inventory audit and a process audit as dialogs at /audit/inventory/:name and /audit/process/:name", () => {
		expect(getDetailRoutes(audit).map((route) => [route.path, route.name, route.meta.access])).toEqual([
			["inventory/:name", "inventory-audits-detail", { policy: "components.auditTabs.inventory" }],
			["process/:name", "process-audits-detail", PROCESS],
			["asset-register/:name", "fixed-assets-detail", FIXED_ASSETS],
			["fixed-assets/:name", "asset-verifications-detail", FIXED_ASSETS],
			["asset-transfers/:name", "asset-transfers-detail", FIXED_ASSETS],
		])
	})

	it("is the last sidebar item, shown to users with pages.audit and a visible tab", () => {
		const item = navigation.at(-1)
		expect([item.name, item.label, item.to]).toEqual(["audit", "Audit", { name: "audit" }])
		grant("pages.audit", "components.auditDashboard.view")
		expect(navigation.filter(canAccessItem).map((entry) => entry.name)).toEqual(["audit"])
		grant("pages.audit", "components.auditTabs.inventory")
		expect(navigation.filter(canAccessItem).map((entry) => entry.name)).toEqual(["audit"])
	})

	it("shows the Settings gear on every tab only with components.auditActions.settings", () => {
		const settings = audit.actions.find((action) => action.key === "audit-settings")
		expect([settings.icon, settings.variant, settings.tab]).toEqual(["settings", "outline", undefined])
		grant("pages.audit", "components.auditActions.manageInventoryAudit")
		expect(canAccessItem(settings)).toBe(false)
		grant("pages.audit", "components.auditActions.settings")
		expect(audit.actions.filter(canAccessItem).map((action) => action.key)).toEqual(["audit-settings"])
	})

	it("opens a location's checklist and its report as their own pages behind the Inventory tab's policy", () => {
		expect(auditPageRoutes.map((route) => [route.path, route.name, route.meta.access])).toEqual([
			["audit/inventory/:name/location/:supplier", "inventory-audit-location", { policy: "components.auditTabs.inventory" }],
			["audit/inventory/:name/location/:supplier/report", "inventory-audit-report", { policy: "components.auditTabs.inventory" }],
			["audit/fixed-assets/:name/location/:location", "fixed-asset-location", FIXED_ASSETS_VERIFY],
			["audit/fixed-assets/:name/report", "fixed-asset-report", FIXED_ASSETS_VERIFY],
		])
		const shell = routes.find((route) => route.path === "/")
		expect(shell.children.some((route) => route.name === "inventory-audit-location")).toBe(true)
		expect(shell.children.some((route) => route.name === "inventory-audit-report")).toBe(true)
	})

	it("shows Fixed Assets tabs and actions to Auditors and Accounts Managers by policy", () => {
		grant("pages.audit", "components.auditTabs.fixedAssets", "components.fixedAssets.verify")
		expect(getVisibleTabs(audit).map((tab) => tab.key)).toEqual([
			"dashboard",
			"asset-summary",
			"asset-register",
			"fixed-assets",
			"asset-transfers",
		])
		expect(audit.actions.filter(canAccessItem).map((action) => action.key)).toEqual(["create-asset-movement"])
		grant("pages.audit", "components.auditTabs.fixedAssets", "components.fixedAssets.create", "components.fixedAssets.verify")
		expect(audit.actions.filter(canAccessItem).map((action) => [action.key, action.to.query])).toEqual([
			["create-fixed-asset", { tab: "asset-register" }],
			["upload-fixed-assets", { tab: "asset-register" }],
			["start-asset-verification", { tab: "fixed-assets" }],
			["create-asset-movement", { tab: "asset-transfers" }],
		])
		const uploadAction = audit.actions.find((action) => action.key === "upload-fixed-assets")
		expect([uploadAction.label, uploadAction.icon, uploadAction.variant, uploadAction.to.name]).toEqual([
			"Upload FAR",
			"upload",
			"outline",
			"audit-fixed-assets-upload",
		])
		const shell = routes.find((route) => route.path === "/")
		expect(shell.children.some((route) => route.name === "fixed-asset-location")).toBe(true)
		expect(shell.children.some((route) => route.name === "fixed-asset-report")).toBe(true)
	})
})
