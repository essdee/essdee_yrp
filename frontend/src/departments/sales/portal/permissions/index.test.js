import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { navigation } from "@/config/navigation"
import { useBootStore } from "@/stores/boot"
import policyFile from "../../../essdee_yrp_partner/permissions/policy.json"
import { can, canAccess, canAccessItem, canRunReport, hasPermission } from "."

const sources = import.meta.glob(["/src/**/*.{js,vue}", "!/src/**/*.test.js"], { query: "?raw", import: "default", eager: true })

describe("permissions", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("reads native read permission from boot", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true }, "Sales Invoice": { read: false } }
		expect(hasPermission({ doctype: "YRP Sales Order", ptype: "read" })).toBe(true)
		expect(hasPermission({ doctype: "Sales Invoice" })).toBe(false)
		expect(hasPermission({ doctype: "YRP Packing Slip" })).toBe(false)
	})

	it("checks every matched route record", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true } }
		const route = (access) => ({ matched: [{ meta: {} }, { meta: { access } }] })
		expect(canAccess(route({ doctype: "YRP Sales Order", ptype: "read" }))).toBe(true)
		expect(canAccess(route({ doctype: "YRP Delivery Note", ptype: "read" }))).toBe(false)
	})

	it("hides nav items without read", () => {
		useBootStore().permissions = { "YRP Sales Order": { read: true } }
		useBootStore().policy = ["pages.orders", "navigation.orders", "components.orderTabs.operations"]
		expect(navigation.filter(canAccessItem).map((item) => item.name)).toEqual(["orders"])
		useBootStore().permissions = {}
		expect(navigation.filter(canAccessItem)).toEqual([])
	})

	it("reads policy keys the server allowed from boot", () => {
		useBootStore().policy = ["pages.orders"]
		expect(can("pages.orders")).toBe(true)
		expect(can("pages.orderProcess")).toBe(false)
	})

	it("accepts { policy } access and arrays that must all pass", () => {
		const boot = useBootStore()
		boot.policy = ["pages.packingSlips"]
		boot.permissions = { "YRP Packing Slip": { read: true } }
		const native = { doctype: "YRP Packing Slip", ptype: "read" }
		expect(canAccessItem({ access: { policy: "pages.packingSlips" } })).toBe(true)
		expect(canAccessItem({ access: [{ policy: "pages.packingSlips" }, native] })).toBe(true)
		boot.policy = []
		expect(canAccessItem({ access: [{ policy: "pages.packingSlips" }, native] })).toBe(false)
		expect(canAccessItem({ access: [] })).toBe(true)
	})

	it("accepts { report } access for the reports the server runs for the user", () => {
		useBootStore().reports = ["itemwise-pending"]
		expect(canRunReport("itemwise-pending")).toBe(true)
		expect(canAccessItem({ access: { report: "itemwise-pending" } })).toBe(true)
		expect(canAccessItem({ access: { report: "order-survey" } })).toBe(false)
	})

	it("uses only Fusion keys that exist in the server policy file", () => {
		const pattern = /(?:policy: |\bcan\()["']([\w.]+)["']/g
		const used = new Set(Object.values(sources).flatMap((text) => [...text.matchAll(pattern)].map((match) => match[1])))
		expect(used.size).toBeGreaterThan(15)
		expect([...used].filter((key) => !(key in policyFile.policies))).toEqual([])
	})
})
