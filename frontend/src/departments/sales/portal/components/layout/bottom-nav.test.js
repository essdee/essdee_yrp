import { describe, expect, it } from "vitest"
import { isNavPathActive, splitBottomNavigation } from "./bottom-nav"

const items = (count) => Array.from({ length: count }, (_, index) => ({ name: `item-${index}` }))

describe("bottom navigation", () => {
	it("shows every item when they fit", () => {
		expect(splitBottomNavigation(items(4))).toEqual({ tabs: items(4), overflow: [] })
	})

	it("moves the rest into More after four tabs", () => {
		const { tabs, overflow } = splitBottomNavigation(items(6))
		expect(tabs.map((item) => item.name)).toEqual(["item-0", "item-1", "item-2", "item-3"])
		expect(overflow.map((item) => item.name)).toEqual(["item-4", "item-5"])
	})

	it("is active on the item's path and pages under it only", () => {
		expect(isNavPathActive("/audit", "/audit")).toBe(true)
		expect(isNavPathActive("/audit/inventory/A/location/S", "/audit")).toBe(true)
		expect(isNavPathActive("/orders/SO-1/edit", "/orders")).toBe(true)
		expect(isNavPathActive("/order-process", "/orders")).toBe(false)
		expect(isNavPathActive("/distributor-stock", "/stock")).toBe(false)
	})
})
