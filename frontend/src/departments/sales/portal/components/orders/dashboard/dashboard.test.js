import { describe, expect, it } from "vitest"
import { toReportFilters } from "@/components/report/view"
import { reportConfigs } from "@/config/reports"
import { CATEGORY_GROUPS, DASHBOARD_CARDS, getCategorisation, getFlowSegments, getTotals, toRows } from "./dashboard"

describe("Orders Dashboard", () => {
	it("reads the report summary into the six tiles in order", () => {
		const totals = getTotals([
			{ key: "ordered", value: 60 },
			{ key: "invoiced", value: 20 },
			{ key: "in_packing", value: 3 },
			{ key: "packed", value: 1 },
			{ key: "pending", value: 6 },
			{ key: "cancelled", value: 5 },
		])
		expect(DASHBOARD_CARDS.map((card) => [card.label, totals[card.key]])).toEqual([
			["Ordered", 60],
			["Invoiced", 20],
			["In Packing", 3],
			["Packed", 1],
			["Pending", 6],
			["Cancelled", 5],
		])
		expect(getTotals()).toEqual({ ordered: 0, invoiced: 0, in_packing: 0, packed: 0, pending: 0, cancelled: 0 })
	})

	it("splits the flow bar into every tile after Ordered, as shares of the ordered boxes", () => {
		const totals = { ordered: 60, invoiced: 24, in_packing: 9, packed: 6, pending: 15, cancelled: 6 }
		const segments = getFlowSegments(totals)
		expect(segments.map((segment) => [segment.label, segment.value, Math.round(segment.percentage * 10) / 10])).toEqual([
			["Invoiced", 24, 40],
			["In Packing", 9, 15],
			["Packed", 6, 10],
			["Pending", 15, 25],
			["Cancelled", 6, 10],
		])
		expect(getFlowSegments(getTotals()).map((segment) => segment.percentage)).toEqual([0, 0, 0, 0, 0])
	})

	it("sends the drawer's dates, partner, customer and scheme flag", () => {
		const { filters } = reportConfigs["order-dashboard"]
		const values = { dates: ["2026-10-01", "2026-10-08"], include_scheme_items: "1", customer: "C1" }
		expect(toReportFilters(filters, values)).toEqual({ from_date: "2026-10-01", to_date: "2026-10-08", include_scheme_items: 1, customer: "C1" })
		expect(filters.find((filter) => filter.fieldname === "dates").default()).toHaveLength(2)
	})

	it("reads Order Categorisation chunks into the comparison bars and six lists", () => {
		const chunk = {
			n: 3,
			c: {
				section: { i: [0, 1, 1], d: ["comparison", "late_payment"] },
				name: ["Late Payment", "C2", "C1"],
				label: ["Late Payment", "Two", "One"],
				all_boxes: [30, null, null],
				boxes: [12, 8, 4],
			},
		}
		const rows = toRows(chunk)
		expect(rows[1]).toEqual({ section: "late_payment", name: "C2", label: "Two", all_boxes: null, boxes: 8 })
		const result = getCategorisation(rows)
		expect(result.comparison).toEqual([{ label: "Late Payment", all: 30, selected: 12 }])
		expect(result.max).toBe(30)
		expect(result.groups.map((group) => group.label)).toEqual(CATEGORY_GROUPS.map((group) => group.label))
		expect(result.groups[2].rows).toEqual([
			{ name: "C2", label: "Two", quantity: 8 },
			{ name: "C1", label: "One", quantity: 4 },
		])
	})
})

