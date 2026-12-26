import { describe, expect, it } from "vitest"
import { navigation } from "@/config/navigation"
import { formatToday, getFirstName, getGreeting, getHomeGroups } from "./home"

describe("home", () => {
	it("greets by the hour like legacy", () => {
		expect([getGreeting(0), getGreeting(11), getGreeting(12), getGreeting(16), getGreeting(17)]).toEqual([
			"Good morning", "Good morning", "Good afternoon", "Good afternoon", "Good evening",
		])
	})

	it("uses the first name, else the user id", () => {
		expect(getFirstName("Ravi Kumar", "ravi@x.in")).toBe("Ravi")
		expect(getFirstName("", "ravi@x.in")).toBe("ravi@x.in")
		expect(getFirstName(null, "")).toBe("Partner")
	})

	it("shows today as DD-MM-YYYY", () => {
		expect(formatToday(new Date(2026, 9, 6, 23, 30))).toBe("06-10-2026")
	})

	it("groups tiles like legacy: operations, relationships, insight and tools", () => {
		expect(getHomeGroups(navigation).map((group) => [group.title, group.links.map((link) => link.name)])).toEqual([
			["Daily operations", ["orders", "order-process", "packing-slips", "return-goods", "fabric-bills"]],
			["Partners and relationships", ["agent", "sales-representative", "supplier"]],
			["Control and insight", ["stock", "accounts", "scheme"]],
			["Business tools", ["masters", "merchandiser"]],
		])
	})

	it("lists the sales tiles in navigation order with descriptions, hiding ones without access", () => {
		const [group] = getHomeGroups(navigation)
		expect(group.links.map((link) => [link.label, link.description])).toEqual([
			["Orders", "Create and track orders"],
			["Process Order", "Categorise and fulfil demand"],
			["Packing Slips", "Pack, invoice and dispatch"],
			["Return Goods", "Returns and credit workflow"],
			["Fabric Bill", "Capture fabric bills"],
		])
		expect(group.links.every((link) => link.description)).toBe(true)
		expect(getHomeGroups(navigation.filter((item) => item.name === "masters"))[0].links.map((link) => link.name)).toEqual(["masters"])
		expect(getHomeGroups([])).toEqual([])
	})
})
