import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { navigation } from "@/config/navigation"
import { canAccessItem } from "@/permissions"
import { reports } from "@/config/reports"
import { useBootStore } from "@/stores/boot"
import { workspaces } from "."
import { getActiveTab, getVisibleTabs } from "./tabs"

const stock = workspaces.find((workspace) => workspace.key === "stock")
/** Native permissions as boot sends them: `{ doctype: [ptypes] }`. */
function setUser(policy, permissions) {
	setActivePinia(createPinia())
	const boot = useBootStore()
	boot.reports = reports.map((report) => report.key)
	boot.policy = policy
	boot.permissions = Object.fromEntries(
		Object.entries(permissions).map(([doctype, ptypes]) => [doctype, Object.fromEntries(ptypes.map((ptype) => [ptype, true]))]),
	)
}
const STOCK_USER = {
	"SD YRP FG Stock Entry": ["read", "report"],
	"YRP Bin": ["read"],
}
const labels = () => getVisibleTabs(stock).map((tab) => tab.label)

describe("Stock workspace", () => {
	beforeEach(() => setUser([], {}))

	it("shows Fusion's tabs and opens Stock Entries when the PPO Report is not allowed", () => {
		setUser(["pages.stock"], STOCK_USER)
		expect(labels()).toEqual(["Stock Entries", "Item Stock", "Datewise Inward", "Datewise Outward"])
		expect(getActiveTab(stock, undefined).key).toBe("entries")
		expect(stock.subtitle).toBe("Production projection, entries, balances and movement reports")
	})

	it("opens the PPO Report first for its roles and shows Verification to Stock Managers", () => {
		const policy = ["pages.stock", "components.stockTabs.ppoReport", "components.stockActions.verify"]
		setUser(policy, { ...STOCK_USER, "YRP Production Order": ["report"] })
		expect(labels()).toEqual(["PPO Projection", "Stock Entries", "Item Stock", "Datewise Inward", "Datewise Outward", "Verification"])
		expect(getActiveTab(stock, undefined).key).toBe("ppo-report")
		expect(getActiveTab(stock, undefined)).toMatchObject({ type: "report", report: { key: "ppo" } })
	})

	it("follows native permissions per tab", () => {
		setUser(["pages.stock"], { "SD YRP FG Stock Entry": ["read"] })
		expect(getVisibleTabs(stock).map((tab) => tab.key)).toEqual(["entries", "inward", "outward"])
		setUser(["pages.stock"], { "YRP Bin": ["read"] })
		expect(getVisibleTabs(stock).map((tab) => tab.key)).toEqual(["balance"])
	})

	it("stays closed to partners, who have no stock page policy", () => {
		setUser(["pages.orders"], STOCK_USER)
		expect(stock.access()).toBe(false)
		expect(navigation.filter(canAccessItem).map((item) => item.name)).not.toContain("stock")
	})
})
