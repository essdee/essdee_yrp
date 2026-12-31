import { describe, expect, it } from "vitest"
import { getCategoryRows, getDonutSegments, getMapUrl, getTileValue, getStackedBars, parseGroups, toggleGroup } from "./sales-rep"

describe("group by chips", () => {
	it("keeps the chosen order and stores none when the default grouping is cleared", () => {
		expect(parseGroups("sales_partner,customer")).toEqual(["sales_partner", "customer"])
		expect(parseGroups("none")).toEqual([])
		expect(parseGroups("")).toEqual([])
		expect(toggleGroup("sales_partner,customer", "retailer")).toBe("sales_partner,customer,retailer")
		expect(toggleGroup("sales_partner,customer", "sales_partner")).toBe("customer")
		expect(toggleGroup("customer", "customer")).toBe("none")
		expect(toggleGroup("item", "item", "")).toBe("")
	})
})

describe("summary helpers", () => {
	it("reads tiles by key", () => {
		expect(getTileValue([{ key: "boxes", value: 12 }], "boxes")).toBe(12)
		expect(getTileValue([], "boxes")).toBe(0)
	})

	it("stacks visits per day against whole-visit ticks", () => {
		const series = [
			{ key: "with", values: [0, 3] },
			{ key: "without", values: [1, 2] },
		]
		const { bars, ticks } = getStackedBars(["2026-09-23", "2026-09-24"], series)
		expect(ticks).toEqual([5, 4, 3, 2, 1, 0])
		expect(bars[1].segments.map((segment) => [segment.value, segment.height])).toEqual([[3, 60], [2, 40]])
		expect(getStackedBars(["2026-09-23"], [{ values: [0] }]).ticks).toEqual([1, 0])
		expect(getStackedBars(["2026-09-23"], [{ values: [31] }]).ticks).toEqual([35, 30, 25, 20, 15, 10, 5, 0])
	})

	it("sorts categories by boxes with bars against the largest and shares of the total", () => {
		const { rows, total } = getCategoryRows([
			{ label: "Vest", boxes: 1 },
			{ label: "Brief", boxes: 3 },
			{ label: "None", boxes: 0 },
		])
		expect(total).toBe(4)
		expect(rows.map((row) => [row.label, Math.round(row.width), row.percentage])).toEqual([
			["Brief", 100, 75],
			["Vest", 33, 25],
		])
	})

	it("splits the donut into with and without order", () => {
		expect(getDonutSegments(1, 3).map((segment) => [segment.label, segment.start, segment.share])).toEqual([
			["With Order", 0, 0.25],
			["Without Order", 0.25, 0.75],
		])
		expect(getDonutSegments(0, 0)).toEqual([])
	})

	it("links a visit point to Google Maps", () => {
		expect(getMapUrl({ latitude: 13.1, longitude: 73.125 })).toBe("https://www.google.com/maps?q=13.1,73.125")
		expect(getMapUrl(null)).toBe("")
	})
})
