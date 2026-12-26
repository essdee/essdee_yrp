import { describe, expect, it } from "vitest"
import { INDICATOR_COLORS } from "@/components/list/format"
import { lists } from "@/config/lists"
import { BILL_STATUS, getBillStatus, getStatusColor, statusColors } from "./status"

describe("status colours", () => {
	it("colours the order's Essdee Status as the legacy Fusion order badge", () => {
		const order = (status) => getStatusColor("YRP Sales Order", status)
		expect([order("Draft"), order("Fresh"), order("Partial")]).toEqual(["orange", "green", "blue"])
		expect([order("Closed"), order("Close"), order("Cancelled")]).toEqual(["red", "red", "gray"])
		expect(order("To Deliver")).toBe("gray")
	})

	it("maps every submitted invoice status to green and the rest by legacy", () => {
		const invoice = (status) => getStatusColor("Sales Invoice", status)
		for (const status of ["Paid", "Unpaid", "Overdue", "Partly Paid and Discounted"]) expect(invoice(status)).toBe("green")
		expect([invoice("Draft"), invoice("Cancelled"), invoice("Return")]).toEqual(["orange", "red", "gray"])
	})

	it("maps Delivery Note billing to the legacy bill status badge", () => {
		expect([0, null, 0.5, 99.9, 100, 120].map(getBillStatus)).toEqual([
			"Not Invoiced", "Not Invoiced", "Partly", "Partly", "Invoiced", "Invoiced",
		])
		expect(["Not Invoiced", "Partly", "Invoiced"].map((label) => getStatusColor(BILL_STATUS, label))).toEqual(["gray", "orange", "green"])
		expect(getStatusColor("YRP Delivery Note", "Partially Delivered")).toBe("orange")
	})

	it("falls back to gray for an unknown status or doctype", () => {
		expect(getStatusColor("YRP Packing Slip", "Lost")).toBe("gray")
		expect(getStatusColor("Unknown", "Draft")).toBe("gray")
	})

	it("uses only IndicatorPill colours", () => {
		const used = Object.values(statusColors).flatMap((map) => Object.values(map))
		expect(used.every((color) => INDICATOR_COLORS.includes(color))).toBe(true)
	})

	it("is the one source for every list status column", () => {
		const maps = Object.values(statusColors)
		for (const list of lists) {
			const status = list.columns.find((item) => item.fieldname === "status")
			if (status) expect(status.colors).toBe(statusColors[list.doctype])
			for (const column of list.columns.filter((item) => item.type === "status")) expect(maps).toContain(column.colors)
		}
	})

	it("colours the inventory audit location states, Not Audited muted", () => {
		const location = (status) => getStatusColor("EYP Inventory Audit Location", status)
		expect([location("Open"), location("Closed"), location("Not Audited")]).toEqual(["orange", "green", "gray"])
		expect(statusColors["EYP Inventory Audit Location"]).toHaveProperty("Not Audited")
	})

	it("keeps the process audit risk and finding pills apart (orange, amber and yellow share one token)", () => {
		const risk = (value) => getStatusColor("EYP Audit Finding Risk", value)
		const finding = (value) => getStatusColor("EYP Audit Finding", value)
		expect([risk("Minor"), risk("Major"), risk("Critical")]).toEqual(["gray", "orange", "red"])
		expect([finding("Open"), finding("In Progress"), finding("Closed")]).toEqual(["blue", "gray", "green"])
		expect(new Set([risk("Major"), finding("Open"), finding("In Progress")]).size).toBe(3)
	})

	it("maps the LR posting state and the retail states", () => {
		expect([getStatusColor("Invoice Posting", "Draft"), getStatusColor("Invoice Posting", "Submitted")]).toEqual(["orange", "green"])
		expect(getStatusColor("YRP Retail Order", "Summary Submitted")).toBe("green")
	})
})
