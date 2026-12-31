import { describe, expect, it } from "vitest"
import { validateFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import { customerPointsReport, retailerPointsReport } from "./agent-points"

describe("agent points reports", () => {
	it("sends the window, the view and the narrowing filters", () => {
		const values = { view: "balance", dates: ["2026-10-01", "2026-10-08"], sales_partner: "P-1", customer: "C-1" }
		expect(toReportFilters(customerPointsReport.filters, values)).toEqual({ view: "balance", from_date: "2026-10-01", to_date: "2026-10-08", sales_partner: "P-1", customer: "C-1" })
		expect(customerPointsReport.filters[0].default).toBe("transactions")
		expect(retailerPointsReport.filters[0].default).toBe("summary")
	})

	it("warns with Fusion's date message", () => {
		expect(validateFilters(customerPointsReport.filters, { dates: ["2026-10-08", "2026-10-01"] })).toBe("Select a valid date range.")
	})

	it("narrows customers to the agent and retailers to the customer", () => {
		const [customer, retailer] = [retailerPointsReport.filters[3], retailerPointsReport.filters[4]]
		expect(customer.linkFilters({ sales_partner: "P-1" })).toEqual({ default_sales_partner: "P-1" })
		expect(retailer.linkFilters({ customer: "C-1" })).toEqual({ customer: "C-1" })
	})

	it("follows the view for texts and row clicks", () => {
		expect(customerPointsReport.searchPlaceholder({ view: "balance" })).toBe("Search customer balance")
		expect(customerPointsReport.emptyText({ view: "transactions" })).toBe("No point transactions found")
		expect(retailerPointsReport.emptyText({ view: "summary" })).toBe("No pending or rejected requests found")
		expect([retailerPointsReport.rowClick({ view: "summary" }), retailerPointsReport.rowClick({ view: "transactions" })]).toEqual([true, false])
	})
})
