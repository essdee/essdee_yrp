import { describe, expect, it } from "vitest"
import { parseFilters, validateFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import { listConfigs } from "@/config/lists"
import { reportConfigs } from "."
import { financialYearStart, shiftToday } from "./dates"

const ledger = reportConfigs["supplier-ledger"]
const outstanding = reportConfigs["supplier-outstanding"]
const payments = listConfigs["supplier-payments"]

describe("Supplier reports", () => {
	it("starts the financial year on 1 April", () => {
		expect(financialYearStart(new Date(2026, 3, 1))).toBe("2026-04-01")
		expect(financialYearStart(new Date(2026, 2, 31))).toBe("2025-04-01")
	})

	it("defaults the ledger to this financial year and sends Fusion's fields", () => {
		expect(parseFilters(ledger.filters, {})).toEqual({ posting_date: [financialYearStart(), shiftToday()] })
		expect(toReportFilters(ledger.filters, { supplier: "S-1", posting_date: ["2026-04-01", "2026-10-09"] })).toEqual({
			supplier: "S-1",
			from_date: "2026-04-01",
			to_date: "2026-10-09",
		})
		expect(validateFilters(ledger.filters, { supplier: "S-1", posting_date: ["2026-10-09", "2026-04-01"] })).toBe("From Date cannot be later than End Date")
	})

	it("stays idle until a supplier is chosen (Fusion)", () => {
		for (const report of [ledger, outstanding]) {
			expect(report.runWhen({})).toBe(false)
			expect(report.runWhen({ supplier: "S-1" })).toBe(true)
		}
		expect([ledger.idleText, outstanding.idleText]).toEqual(["No ledger entries found", "No supplier outstanding found"])
		expect([ledger.searchPlaceholder, outstanding.searchPlaceholder]).toEqual(["Search ledger entries", "Search outstanding entries"])
		expect(outstanding.showSummary).toBe(true)
	})

	it("lists payments 200 a page and narrows Supplier to the chosen group", () => {
		expect(payments.pageLengths).toEqual([200])
		expect(payments.columns.map((column) => column.label)).toEqual(["Report Date", "Supplier", "Payment No", "Final Amount", "Status"])
		const supplier = payments.filters.find((filter) => filter.fieldname === "supplier")
		expect(supplier.linkFilters({ supplier_group: "Yarn" })).toEqual({ supplier_group: "Yarn" })
		expect(supplier.linkFilters({})).toBe(null)
		expect(payments.columns.at(-1).colors.Verified).toBe("green")
	})
})
