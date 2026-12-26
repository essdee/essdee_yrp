import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import { useSessionStore } from "@/stores/session"
import CustomerCard from "./CustomerCard.vue"
import {
	clearCustomerSummaries,
	fetchCustomerSummary,
	getContrastColor,
	getCreditContextRows,
	getInitial,
	getRangeSegments,
	getStatusChips,
	getWidestText,
	prefetchCustomerSummary,
	toCustomerView,
} from "./summary"

const RANGES = [
	{ range_type: "range1", label: "0-30", color: "#29CD42", amount: 300000, percent: 75 },
	{ range_type: "range2", label: "30-60", color: "#4F9DD9", amount: 0, percent: 0 },
	{ range_type: "range3", label: "60-90", color: "#ECAD4B", amount: 100000, percent: 25 },
	{ range_type: "range4", label: "90-120", color: "#ff1919", amount: 0, percent: 0 },
	{ range_type: "range5", label: "120-Above", color: "#ff1919", amount: 0, percent: 0 },
]

const summary = {
	customer: "CUST-1",
	customer_name: "Ravi Traders",
	city: "Tiruppur",
	sales_partner: "SP-1",
	sales_partner_name: "North Team",
	currency: "INR",
	credit_limit: 0,
	credit: {
		total_outstanding: 120000,
		previous_outstanding: 90000,
		avg_outstanding_days: 34,
		prev_avg_outstanding_days: 0,
		current_turnover: 900000,
		previous_turnover: 750000,
		paid_total_amt: 0,
		previous_total_paid_amt: 0,
		avg_paid_days: 44.5,
		previous_avg_paid_days: 38,
	},
	status: {
		credit: { key: "sd-warning", label: "Warning", color: "#ECAD4B" },
		payment: { key: "solid-info", label: "Not Set", color: null },
	},
	ranges: RANGES,
	last_updated: "2026-10-08 13:05:09.123456",
	standing_instruction: "Call before dispatch",
	contact: { first_name: "Ravi", last_name: "", mobile_no: "9876543210", phone: null, email_id: null },
	address: { address_line1: "12 Main Road", address_line2: "", city: "Tiruppur", state: "Tamil Nadu", pincode: "641601", phone: "" },
}

describe("customer view mapping", () => {
	it("maps the summary to the Fusion card sections", () => {
		const view = toCustomerView(summary)
		expect(view).toMatchObject({ name: "Ravi Traders", initial: "R", salesPartner: "North Team", city: "Tiruppur" })
		expect(view.status.credit).toMatchObject({ glyph: "flag", color: "#ECAD4B" })
		expect(view.status.payment).toMatchObject({ glyph: "circleInfo", color: "#9e9e9e" })
		expect(view.credit).toEqual([
			{ key: "credit_limit", label: "Credit Limit", value: "₹0.00" },
			{ key: "outstanding", label: "Current Outstanding", value: "₹1,20,000.00", isDanger: true },
			{ key: "avg_outstanding_days", label: "Avg Outstanding Days", value: 34 },
		])
		expect(view.comparison.map((row) => [row.label, row.current, row.previous])).toEqual([
			["Outstanding", "₹1,20,000.00", "₹90,000.00"],
			["Avg Outstanding Days", 34, "N/A"],
			["Turnover", "₹9,00,000.00", "₹7,50,000.00"],
			["Total Paid", "₹0.00", "₹0.00"],
			["Avg Paid Days", 44.5, 38],
		])
		expect([view.lastUpdated, view.standingInstruction]).toEqual(["08-10-2026 01:05:09 PM", "Call before dispatch"])
		expect(view.contact).toEqual({ name: "Ravi", mobile: "9876543210", phone: null, email: null })
		expect(view.address).toEqual({ lines: ["12 Main Road", "Tiruppur, Tamil Nadu - 641601"], phone: "" })
	})

	it("shows N/A for missing figures", () => {
		const view = toCustomerView({ customer: "CUST-2", ranges: [] })
		expect(view.name).toBe("CUST-2")
		expect(view.credit[1]).toMatchObject({ value: "₹0.00", isDanger: false })
		expect(view.credit[2].value).toBe("N/A")
		expect([view.lastUpdated, view.status, view.contact, view.address]).toEqual(["N/A", null, null, null])
	})

	it("colours and labels range segments from the Credit Settings ranges", () => {
		const segments = getRangeSegments(RANGES, "INR")
		expect(segments.map((segment) => segment.color)).toEqual(["#29CD42", "#4F9DD9", "#ECAD4B", "#ff1919", "#ff1919"])
		expect(segments.map((segment) => segment.showLabel)).toEqual([true, false, true, false, false])
		expect(segments[0]).toMatchObject({ label: "0-30", amount: "₹3,00,000.00", textColor: "#000000" })
		expect(getContrastColor("#ff1919")).toBe("#ffffff")
		expect(getContrastColor(null)).toBe("#000000")
	})

	it("shows status chips only for statuses with a range", () => {
		expect(getStatusChips(summary)).toEqual([{ key: "credit", text: "Credit: Warning", color: "#ECAD4B" }])
		expect(getStatusChips({})).toEqual([])
	})

	it("builds the 12-month credit context rows", () => {
		expect(getCreditContextRows(summary)).toEqual([
			{ label: "Outstanding", current: "₹1,20,000.00", previous: "₹90,000.00" },
			{ label: "Avg. outstanding days", current: 34, previous: 0 },
			{ label: "Turnover", current: "₹9,00,000.00", previous: "₹7,50,000.00" },
			{ label: "Paid amount", current: "₹0.00", previous: "₹0.00" },
			{ label: "Avg. payment days", current: 44.5, previous: 38 },
		])
	})

	it("measures the widest legend text", () => {
		expect(getWidestText(["₹1.00", "₹12,34,56,789.00", null])).toBe(16)
		expect(getWidestText([])).toBe(0)
	})

	it("uses a fallback initial", () => {
		expect(getInitial(" ravi")).toBe("R")
		expect(getInitial("")).toBe("C")
	})
})

describe("CustomerCard", () => {
	it("renders the range bar, comparison and last updated footer", async () => {
		const html = await renderToString(createSSRApp(CustomerCard, { summary }))
		expect(html).toContain("Credit Range Distribution")
		expect(html.match(/data-range-segment/g)).toHaveLength(5)
		expect(html).toContain("width:75%;background-color:#29CD42;")
		expect(html).toContain("Avg Paid Days")
		expect(html).toContain("Credit details last updated: 08-10-2026 01:05:09 PM")
		expect(html).toContain("Call before dispatch")
		expect(html).toContain('aria-label="Credit: Warning"')
	})
})

describe("customer summary cache", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		clearCustomerSummaries()
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ message: summary }) })),
		)
	})

	it("fetches once per user and customer", async () => {
		await fetchCustomerSummary("CUST-1", "a@example.invalid")
		await fetchCustomerSummary("CUST-1", "a@example.invalid")
		await fetchCustomerSummary("CUST-1", "b@example.invalid")
		expect(fetch).toHaveBeenCalledTimes(2)
		expect(fetch.mock.calls[0][0]).toBe(
			"/api/method/essdee_yrp_partner.api.customer.get_customer_summary?customer=CUST-1",
		)
	})

	it("prefetches the signed-in user's summary for the card to reuse, and skips a row without a customer", async () => {
		useSessionStore().user = "a@example.invalid"
		prefetchCustomerSummary("CUST-1")
		prefetchCustomerSummary("")
		await fetchCustomerSummary("CUST-1", "a@example.invalid")
		expect(fetch).toHaveBeenCalledOnce()
	})

	it("retries after a failed fetch", async () => {
		fetch.mockResolvedValueOnce({ ok: false, status: 403, headers: new Headers(), json: async () => ({ exc_type: "PermissionError" }) })
		await expect(fetchCustomerSummary("CUST-9", "a@example.invalid")).rejects.toMatchObject({ isPermission: true })
		await expect(fetchCustomerSummary("CUST-9", "a@example.invalid")).resolves.toMatchObject({ customer: "CUST-1" })
	})
})
