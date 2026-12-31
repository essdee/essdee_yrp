import { describe, expect, it } from "vitest"
import { validateFilters } from "@/components/list/filters"
import { getDrilldownFilters, toReportFilters } from "@/components/report/view"
import { datewiseItemPackedReport, getDefaultPeriod, validatePeriod } from "./datewise-item-packed"

const report = datewiseItemPackedReport
const now = new Date(2026, 9, 8, 14, 30)

describe("Datewise Item Packed", () => {
	it("defaults to the last year up to now, as datetime-local values", () => {
		expect(getDefaultPeriod(now)).toEqual(["2025-10-08T14:30", "2026-10-08T14:30"])
	})

	it("checks the period with Fusion's messages", () => {
		const filters = report.filters
		expect(validateFilters(filters, { period: ["", ""] })).toBe("Select a start and end date")
		expect(validateFilters(filters, { period: ["2026-10-08T10:00", "2026-10-01T10:00"] })).toBe("Start date must be before end date")
		expect(validatePeriod(["2026-10-01T10:00", "2026-10-08T15:00"], now)).toBe("End date and time cannot be in the future")
		expect(validatePeriod(["2026-10-01T10:00", "2026-10-08T14:00"], now)).toBe("")
	})

	it("sends the slips' filters, and the drill-down keeps them with the clicked item", () => {
		const values = { period: ["2026-10-01T10:00", "2026-10-08T14:00"], ps_status: ["Dispatched"], include_scheme_items: "1", customer: "C1" }
		const filters = toReportFilters(report.filters, values)
		expect(filters).toEqual({ from_date: "2026-10-01T10:00", to_date: "2026-10-08T14:00", ps_status: ["Dispatched"], include_scheme_items: 1, customer: "C1" })
		expect(getDrilldownFilters(report.drilldown, { item: "VEST" }, filters)).toEqual({ ...filters, item: "VEST" })
		expect(report.drilldown.modes.map((mode) => mode.label)).toEqual(["Customer Wise Packed", "Packing Slip Wise Packed"])
	})

	it("offers only the Fusion packing slip statuses", async () => {
		const status = report.filters.find((filter) => filter.fieldname === "ps_status")
		expect((await status.search("packing")).map((option) => option.value)).toEqual(["Packing Initiated", "Packing Completed"])
	})
})
