import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { navigation } from "@/config/navigation"
import { canAccessItem } from "@/permissions"
import { useBootStore } from "@/stores/boot"
import { addImageFiles, getBillCard, getSaveValues, getSupplierLabel, isBillEditable } from "@/components/fabric-bills/fabric-bills"
import policyFile from "../../../../essdee_yrp_partner/permissions/policy.json"
import { workspaces } from "."
import { getActiveTab, getVisibleTabs } from "./tabs"

const fabric = workspaces.find((workspace) => workspace.key === "fabric-bills")
const grant = (...keys) => {
	useBootStore().policy = keys
}
const visibleNavigation = () => navigation.filter((item) => canAccessItem(item)).map((item) => item.name)

describe("fabric bills workspace", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("has Unclosed Bill (default) and Closed Bill tabs, a Create action and create/detail routes", () => {
		expect(fabric.path).toBe("fabric-bills")
		expect(fabric.tabs.map((tab) => [tab.key, tab.label, tab.type])).toEqual([
			["unclosed", "Unclosed Bill", "component"],
			["closed", "Closed Bill", "component"],
		])
		grant("pages.fabricBills")
		expect(getActiveTab(fabric, undefined).key).toBe("unclosed")
		expect(fabric.actions.map((action) => action.to.name)).toEqual(["fabric-bill-create"])
		expect(fabric.routes.map((route) => [route.path, route.name])).toEqual([
			["create", "fabric-bill-create"],
			[":name/edit", "fabric-bill-edit"],
			[":name", "fabric-bill-detail"],
		])
	})

	it("opens only with the pages.fabricBills policy", () => {
		grant()
		expect(fabric.access()).toBe(false)
		expect(getVisibleTabs(fabric)).toEqual([])
		grant("pages.orders", "pages.stock")
		expect(fabric.access()).toBe(false)
		grant("pages.fabricBills")
		expect(fabric.access()).toBe(true)
	})

	it("shows a Fabric User only the Fabric Bill navigation entry", () => {
		grant("pages.fabricBills", "routePolicies.notFound")
		expect(visibleNavigation()).toEqual(["fabric-bills"])
	})

	it("keeps other users' navigation unchanged", () => {
		grant("pages.orders", "navigation.orders", "pages.stock")
		expect(visibleNavigation()).not.toContain("fabric-bills")
	})

	it("is a Fabric User policy without bypass and lands Fabric Users on /fabric-bills", () => {
		const policy = policyFile.policies["pages.fabricBills"]
		expect(policy.roles).toEqual(["Fabric User"])
		expect(policy.bypass).toBe(false)
		expect(policy.native).toEqual({ doctype: "SD YRP Fabric Bill", ptype: "read" })
		expect(policyFile.landing.at(-1)).toEqual({ policy: "pages.fabricBills", route: "/fabric-bills" })
		for (const [key, rule] of Object.entries(policyFile.policies)) {
			if (key !== "pages.fabricBills") expect(rule.roles).not.toContain("Fabric User")
		}
	})
})

describe("fabric bill helpers", () => {
	it("formats a card with lots, process name, image count and a DD-MM-YYYY date", () => {
		const card = getBillCard({ name: "FB-1", lots: ["L1", "L2"], process_name: "Dyeing", supplier: "S", status: "Unclosed", image_count: 2, thumbnail: "/x.png", creation: "2026-12-03 10:00:00" })
		expect(card).toMatchObject({ lots: "L1, L2", process: "Dyeing", supplier: "S", images: "2 images", date: "03-12-2026", thumbnail: "/x.png" })
		expect(getBillCard({ name: "FB-2", image_count: 1 }).images).toBe("1 image")
		expect(getBillCard({ name: "FB-2", work_order: null }).workOrder).toBe("")
		expect(getBillCard({ name: "FB-3", supplier: "S-0070", supplier_name: "Essdee Store" }).supplier).toBe("Essdee Store")
	})

	it("labels a supplier by its name, else its ID", () => {
		expect(getSupplierLabel({ supplier: "S-1", supplier_name: "Knit Co" })).toBe("Knit Co")
		expect(getSupplierLabel({ supplier: "S-1" })).toBe("S-1")
		expect(getSupplierLabel(null)).toBe("")
	})

	it("edits new and Unclosed writable bills only", () => {
		expect(isBillEditable(null)).toBe(true)
		expect(isBillEditable({ name: "FB-1", status: "Unclosed", can_write: true })).toBe(true)
		expect(isBillEditable({ name: "FB-1", status: "Closed", can_write: true })).toBe(false)
		expect(isBillEditable({ name: "FB-1", status: "Unclosed", can_write: false })).toBe(false)
	})

	it("sends every value on save, since save replaces the bill's values", () => {
		const bill = { name: "FB-1", lots: ["L1"], process_name: "Cutting", supplier: "S", images: ["/a.png"], comments: "c" }
		expect(getSaveValues(bill, { comments: "new" })).toEqual({ name: "FB-1", lots: ["L1"], processName: "Cutting", supplier: "S", images: ["/a.png"], comments: "new" })
		expect(getSaveValues({ name: "FB-2" })).toEqual({ name: "FB-2", lots: [], processName: "", supplier: "", images: [], comments: "" })
	})

	it("adds several picked images and skips repeats and non-images", () => {
		const photo = { name: "a.jpg", size: 1, lastModified: 1, type: "image/jpeg" }
		const other = { name: "b.png", size: 2, lastModified: 1, type: "image/png" }
		const pdf = { name: "c.pdf", size: 3, lastModified: 1, type: "application/pdf" }
		expect(addImageFiles([photo], [photo, other, pdf])).toEqual([photo, other])
	})
})
