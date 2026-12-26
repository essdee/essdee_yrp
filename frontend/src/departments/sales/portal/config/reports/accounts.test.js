import { describe, expect, it } from "vitest"
import { isShown, parseFilters, validateFilters } from "@/components/list/filters"
import { getTileText, toReportFilters, toViewColumns } from "@/components/report/view"
import { reportConfigs, validateReportConfig } from "."
import { collectionBucketLabels } from "./accounts"
import { shiftToday } from "./dates"

const sales = reportConfigs["party-wise-total-sales"]
const outstanding = reportConfigs["party-outstanding"]
const collection = reportConfigs["collection-follow-up"]

describe("Accounts reports", () => {
	it("runs Party-wise Total Sales for the last year by default and needs both dates", () => {
		expect(parseFilters(sales.filters, {})).toEqual({ posting_date: [shiftToday({ years: -1 }), shiftToday()] })
		expect(toReportFilters(sales.filters, { posting_date: ["2025-10-08", "2026-10-08"], sales_partner: "P", customer: "C" })).toEqual({
			from_date: "2025-10-08",
			to_date: "2026-10-08",
			sales_partner: "P",
			customer: "C",
		})
		expect(validateFilters(sales.filters, { posting_date: ["", "2026-10-08"] })).toBe("Select Start Date")
		expect(validateFilters(sales.filters, { posting_date: ["2026-10-08", "2025-10-08"] })).toBe("Invalid Date Filters")
	})

	it("offers Send on WhatsApp and bulk selection on Collection Follow-Up only with the send policy", () => {
		const policy = { policy: "components.accountActions.sendOutstanding" }
		expect(collection.rowActions.map((action) => [action.label, action.access])).toEqual([["Send on WhatsApp", policy], ["Download PDF", undefined]])
		expect(typeof collection.rowActions[0].dialog).toBe("function")
		expect(collection.selection.access).toEqual(policy)
		expect(collection.selection.key({ customer: "C1", customer_name: "Alpha" })).toBe("C1")
		expect(collection.selection.preselect).toBeUndefined()
	})

	it("keeps Party Outstanding idle until a customer is chosen", () => {
		expect(outstanding.runWhen({})).toBe(false)
		expect(outstanding.runWhen({ customer: "C" })).toBe(true)
		expect([outstanding.showSummary, outstanding.idleText]).toEqual([true, "No outstanding entries found"])
	})

	it("runs Collection Follow-Up on Apply with Fusion's splitup and default columns", () => {
		expect(collection.manualRun).toBe(true)
		const values = parseFilters(collection.filters, {})
		expect(values).toEqual({
			day_splitup: "30, 60, 90, 120, 150",
			columns: ["Sales Partner", "Customer", "Total Outstanding", "Last Payment Date", "Last Payment Amount", "Last Payment Age", "Avg Payment Days", "City", ...collectionBucketLabels()],
		})
		expect(toReportFilters(collection.filters, { ...values, view: "Grouped", sales_partners: ["P"] })).toEqual({ ...values, view: "Grouped", sales_partners: ["P"] })
		const customers = collection.filters.find((filter) => filter.fieldname === "customers")
		expect(customers.linkFilters({ sales_partners: ["P"] })).toEqual({ default_sales_partner: ["in", ["P"]] })
		expect(customers.linkFilters({})).toBe(null)
	})

	it("names the ageing columns from the Days Splitup", () => {
		expect(collectionBucketLabels("60, 30")).toEqual(["0-30 Days", "30-60 Days", "Above 60 Days"])
		expect(collectionBucketLabels("")).toEqual([])
	})

	it("refuses a report that does not run on the server", () => {
		expect(() => validateReportConfig({ key: "x", label: "X", access: {}, filters: [] })).toThrow(/run on the server/)
	})
})

describe("Accounts report screen helpers", () => {
	it("shows the posting status as a coloured pill", () => {
		const [status] = toViewColumns([{ fieldname: "status", label: "Status", type: "status", options: "Invoice Posting", width: 120 }])
		expect([status.colors, status.doctype]).toEqual([{ Draft: "orange", Submitted: "green" }, undefined])
	})

	it("formats the outstanding tiles as Fusion", () => {
		expect(getTileText({ type: "currency", value: 2612623.1 })).toBe("₹26,12,623.10")
		expect(getTileText({ type: "currency", value: null })).toBe("₹0.00")
		expect(getTileText({ type: "date", value: "2026-08-23" })).toBe("23-08-2026")
		expect(getTileText({ type: "date", value: null })).toBe("—")
		expect(getTileText({ type: "float", value: 46.72 })).toBe(46.72)
		expect(getTileText({ type: "float", value: null })).toBe("—")
	})
})
