import { afterEach, expect, it, vi } from "vitest"
import { validateFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import { DASHBOARD_CARDS } from "@/components/orders/dashboard/dashboard"
import { normalizeDashboardFilters, orderDashboardReport } from "./order-dashboard"

afterEach(() => vi.useRealTimers())
it("sends reversed dashboard dates unchanged to return the legacy empty period", () => {
	const values = { dates: ["2026-10-15", "2026-10-01"] }
	expect(validateFilters(orderDashboardReport.filters, values)).toBe("")
	expect(toReportFilters(orderDashboardReport.filters, normalizeDashboardFilters(values))).toEqual({ from_date: "2026-10-15", to_date: "2026-10-01" })
})
it.each([["", "2024-04-30"], ["2024-04-01", ""], ["", ""]])("restores both dates when an endpoint is cleared: %s / %s", (from, to) => {
	vi.useFakeTimers().setSystemTime(new Date(2026, 9, 20, 12))
	const values = { dates: [from, to], customer: "GAYATRI HOSIERY", include_scheme_items: "1" }
	expect(validateFilters(orderDashboardReport.filters, values)).toBe("")
	expect(normalizeDashboardFilters(values)).toEqual({ ...values, dates: ["2026-10-13", "2026-10-20"] })
})
it("keeps a complete historical range and the party scope", () => {
	const values = { dates: ["2024-04-01", "2024-04-30"], sales_partner: "ATAL MARKETING (UP EAST)" }
	expect(normalizeDashboardFilters(values)).toEqual(values)
})
it("shows the six approved tiles in order", () => {
	expect(DASHBOARD_CARDS.map((card) => card.key)).toEqual(["ordered", "invoiced", "in_packing", "packed", "pending", "cancelled"])
})
it("says scheme boxes stay out of the tiles", () => {
	const scheme = orderDashboardReport.filters.find((filter) => filter.fieldname === "include_scheme_items")
	expect(scheme.description).toBe("Scheme boxes are not ordered boxes, so no tile counts them.")
})
