import { describe, expect, it } from "vitest"
import { validateFilters } from "@/components/list/filters"
import { getCellTone, getSignedText, toReportFilters } from "@/components/report/view"
import { accountsSurveyReport, getFinancialYears, salesComparisonReport } from "./agent"

describe("Agent reports", () => {
	it("lists ten financial years from the current April-start year (Fusion)", () => {
		expect(getFinancialYears(new Date(2026, 9, 8)).slice(0, 2)).toEqual(["2026-2027", "2025-2026"])
		expect(getFinancialYears(new Date(2026, 2, 31))[0]).toBe("2025-2026")
		expect(getFinancialYears()).toHaveLength(10)
	})

	it("sends both periods, the lists and Group By only for the item-wise view", () => {
		const values = {
			period_1: ["2025-10-08", "2026-10-08"],
			period_2: ["2024-10-08", "2025-10-08"],
			group_by: "Customer",
			customer: ["C-1"],
		}
		expect(toReportFilters(salesComparisonReport.filters, values)).toEqual({
			period_1_start: "2025-10-08",
			period_1_end: "2026-10-08",
			period_2_start: "2024-10-08",
			period_2_end: "2025-10-08",
			customer: ["C-1"],
		})
		expect(toReportFilters(salesComparisonReport.filters, { ...values, itemwise: "1" })).toMatchObject({ itemwise: 1, group_by: "Customer" })
		expect(toReportFilters(salesComparisonReport.filters, { ...values, group_by: undefined, itemwise: "1" })).not.toHaveProperty("group_by")
	})

	it("needs valid dates for both periods and a financial year (Fusion messages)", () => {
		const period = (from, to) => ({ period_1: ["2025-10-08", "2026-10-08"], period_2: [from, to] })
		expect(validateFilters(salesComparisonReport.filters, period("2025-10-08", "2024-10-08"))).toBe("Select valid dates for both periods.")
		expect(validateFilters(salesComparisonReport.filters, period("", "2024-10-08"))).toBe("Select valid dates for both periods.")
		expect(validateFilters(accountsSurveyReport.filters, {})).toBe("Select Financial Year")
		expect(validateFilters(accountsSurveyReport.filters, { financial_year: "2025-2026" })).toBe("")
	})

	it("tints value columns and signs differences as Fusion", () => {
		const signed = { signed: true }
		expect([getCellTone(signed, -1), getCellTone(signed, 0), getCellTone(signed, 2)]).toEqual(["text-ink-red-4", undefined, "text-ink-green-3"])
		expect(getCellTone({ tone: "blue" }, -5)).toBe("text-ink-blue-3")
		expect([getSignedText(signed, 2, "2"), getSignedText(signed, -2, "-2"), getSignedText({}, 2, "2")]).toEqual(["+2", "-2", "2"])
	})
})
