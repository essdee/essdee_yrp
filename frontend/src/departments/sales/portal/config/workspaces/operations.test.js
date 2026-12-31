import { beforeEach, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import { salesRepWorkspace } from "./sales-rep"
import { workspaces } from "."
import { getVisibleTabs } from "./tabs"
import { navigation } from "@/config/navigation"

beforeEach(() => setActivePinia(createPinia()))
it("requires Sales Person read and the attendance report policy for their respective tabs", () => {
	const boot = useBootStore()
	boot.policy = ["pages.salesRepresentative"]
	boot.permissions = { "Sales Person": { read: true } }
	expect(getVisibleTabs(salesRepWorkspace).map((tab) => tab.key)).toEqual(["attendance"])
	boot.policy.push("components.attendanceReport.view")
	expect(getVisibleTabs(salesRepWorkspace).map((tab) => tab.key)).toEqual(["attendance", "attendance_report"])
	boot.permissions = {}
	expect(getVisibleTabs(salesRepWorkspace)).toEqual([])
})
it("adds Distributor Stock to navigation with its own server policy", () => {
	const workspace = workspaces.find((entry) => entry.key === "distributor-stock")
	expect(workspace.access()).toBe(false)
	useBootStore().policy = ["pages.distributorStock"]
	expect(workspace.access()).toBe(true)
	expect(navigation.find((entry) => entry.name === workspace.key).to).toEqual({ name: "distributor-stock" })
})
