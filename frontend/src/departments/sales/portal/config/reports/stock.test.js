import { describe, expect, it } from "vitest"
import { validateFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import { reportConfigs } from "."
import { shiftToday } from "./dates"
import { ppoReport, stockBalanceReport } from "./stock"

describe("Stock Balance report", () => {
	it("sends the YRP Stock Balance filters under the report's own names", () => {
		const values = { period: ["2026-09-08", "2026-10-08"], warehouse: ["Finished Goods - EKMPL"], parent_item: "ZZ Vest", remove_zero_balance_item: "1" }
		expect(toReportFilters(stockBalanceReport.filters, values)).toEqual({
			from_date: "2026-09-08",
			to_date: "2026-10-08",
			warehouse: ["Finished Goods - EKMPL"],
			parent_item: "ZZ Vest",
			remove_zero_balance_item: 1,
		})
	})

	it("defaults to the report's one month back to today and needs both dates in order", () => {
		const period = stockBalanceReport.filters.find((filter) => filter.fieldname === "period")
		expect(period.default()).toEqual([shiftToday({ months: -1 }), shiftToday()])
		expect(validateFilters(stockBalanceReport.filters, { period: ["", "2026-10-08"] })).toBe("Both start date and end date are required")
		expect(validateFilters(stockBalanceReport.filters, { period: ["2026-10-09", "2026-10-08"] })).toBe("Start date cannot be after end date")
	})

	it("runs only for staff the server lets run it, with report access on the stock ledger", () => {
		const access = reportConfigs["stock-balance"].access
		expect(access).toContainEqual({ report: "stock-balance" })
		expect(access[0]).toEqual([{ policy: "pages.stock" }, { doctype: "YRP Stock Ledger Entry", ptype: "report" }])
		expect(stockBalanceReport.drilldown).toBeUndefined()
	})
})

describe("PPO report", () => {
	const values = {
		item: "ZZ Vest",
		order_period: ["2026-09-01", "2026-09-30"],
		dispatch_period: ["2026-09-02", "2026-09-29"],
		inward_period: ["2026-09-03", "2026-09-28"],
		include_scheme_items: "1",
	}

	it("sends Fusion's item, three activity periods and scheme flag under the report's own names", () => {
		expect(toReportFilters(ppoReport.filters, values)).toEqual({
			item: "ZZ Vest",
			order_start_date: "2026-09-01",
			order_end_date: "2026-09-30",
			dispatch_start_date: "2026-09-02",
			dispatch_end_date: "2026-09-29",
			inward_start_date: "2026-09-03",
			inward_end_date: "2026-09-28",
			include_scheme_items: 1,
		})
	})

	it("needs the item and every period in order before Run Report", () => {
		expect(validateFilters(ppoReport.filters, { ...values, item: "" })).toBe("Select Item")
		expect(validateFilters(ppoReport.filters, { ...values, inward_period: ["", ""] })).toBe("Select the FG Stock Entry start date.")
		expect(validateFilters(ppoReport.filters, { ...values, dispatch_period: ["2026-10-09", "2026-10-08"] })).toBe("Dispatch start date cannot be after the end date.")
		expect(validateFilters(ppoReport.filters, values)).toBe("")
		expect([ppoReport.manualRun, ppoReport.idleText]).toEqual([true, "Select the report filters"])
		expect(ppoReport.emptyText({ item: "ZZ Vest" })).toBe("No open or pending submitted PPO was found for ZZ Vest.")
	})

	it("runs on the shared server report pipeline for its policy and report access", () => {
		const access = reportConfigs.ppo.access
		expect(access).toContainEqual({ report: "ppo" })
		expect(access[0]).toEqual([{ policy: "components.stockTabs.ppoReport" }, { doctype: "YRP Production Order", ptype: "report" }])
	})
})
