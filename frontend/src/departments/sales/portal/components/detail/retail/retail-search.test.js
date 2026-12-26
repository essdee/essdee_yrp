import { describe, expect, it } from "vitest"
import { filterRetailRows } from "./retail"

describe("Fusion loaded retail search", () => {
	const rows = [{ name: "R-ORD-02146", state: "Summary Submitted", notes: "Trolley bag" }, { name: "R-ORD-00805", state: "Not Processed", notes: "" }]
	it("does not find an order outside the loaded page and clear restores that page", () => {
		expect(filterRetailRows(rows, "R-ORD-06628", 200)).toEqual([])
		expect(filterRetailRows(rows, "", 200)).toBe(rows)
	})
	it("matches a single raw value without fuzzy cross-cell matching", () => {
		expect(filterRetailRows(rows, " trolley BAG ")).toEqual([rows[0]])
		expect(filterRetailRows(rows, "Summary trolley")).toEqual([])
		expect(filterRetailRows(rows, "201", 200)).toEqual([rows[0]])
	})
	it("searches displayed order and summary statuses", () => {
		expect(filterRetailRows(rows, "Summary Submitted")).toEqual([rows[0]])
		const summaries = [{ name: "ROS-1", docstatus: 1 }, { name: "ROS-2", docstatus: 0 }]
		expect(filterRetailRows(summaries, "submitted")).toEqual([summaries[0]])
	})
})

it("keeps reversed retail dates as entered, matching the legacy empty range", async () => {
	const { retailOrdersList } = await import("@/config/lists/retail-orders")
	const { retailSummariesList } = await import("@/config/lists/retail-summaries")
	const { validateFilters, toFrappeFilters } = await import("@/components/list/filters")
	for (const config of [retailOrdersList, retailSummariesList]) {
		const values = { creation: ["2026-10-15", "2026-10-01"] }
		expect(validateFilters(config.filters, values)).toBe("")
		expect(toFrappeFilters(config, values)).toEqual([["creation", "between", values.creation]])
	}
})
