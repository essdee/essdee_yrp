import { describe, expect, it } from "vitest"
import viewSource from "@/pages/order-process/OrderProcessView.vue?raw"
import tableSource from "../OrderProcessItemsTable.vue?raw"
import componentSource from "./OrderProcessCategorisation.vue?raw"
import { REASONS, getCategorisationWarning, isGroupSelected, setGroupSelection, toCategorisationLines } from "./categorisation"

const form = (values) => ({ reason: "", scheduledDate: "", comments: "", ...values })

describe("Pending Order Categorisation (Fusion OrderProcessCategorization)", () => {
	it("offers Fusion's reasons in order", () => {
		expect(REASONS).toEqual(["Stock Not Available", "Late Payment", "Scheduled", "Hold By Agent", "Hold By Party", "Others"])
	})

	it("checks reason, schedule date and comments in Fusion's order", () => {
		expect(getCategorisationWarning(form())).toEqual(["Reason required"])
		expect(getCategorisationWarning(form({ reason: "Scheduled" }))).toEqual(["Scheduled date required"])
		expect(getCategorisationWarning(form({ reason: "Others", comments: "  " }))).toEqual(["Comments required", "Provide comments for the selected reason."])
		expect(getCategorisationWarning(form({ reason: "Hold By Party" }))[0]).toBe("Comments required")
		expect(getCategorisationWarning(form({ reason: "Scheduled", scheduledDate: "2026-10-10" }))).toBeNull()
		expect(getCategorisationWarning(form({ reason: "Late Payment" }))).toBeNull()
	})

	it("sends every row of each selected line with its order", () => {
		const items = [{ key: "a", order: "SO-1", rows: { S: "r1", M: "r2" } }]
		expect(toCategorisationLines(items)).toEqual([{ order: "SO-1", rows: ["r1", "r2"] }])
	})

	it("ticks and unticks a whole customer", () => {
		const group = { items: [{ key: "a" }, { key: "b" }] }
		const selected = setGroupSelection(["z"], group, true)
		expect(selected).toEqual(["z", "a", "b"])
		expect(isGroupSelected(selected, group)).toBe(true)
		expect(setGroupSelection(selected, group, false)).toEqual(["z"])
	})

	it("keeps Fusion's words and loads categorisation before packing", () => {
		for (const text of [
			'"Select items", "Select at least one pending item to categorise."',
			'"Pending order categorisation completed"',
			'"Categorisation failed", error?.message || "Unable to categorise the selected items."',
			'title="Order Categorisation"',
			"Saving categorisation…",
			"item rows selected",
		])
			expect(componentSource).toContain(text)
		expect(viewSource).toContain('"Unable to load the order process."')
		expect(viewSource).toContain('aria-label="Loading order process"')
		expect(tableSource).toContain("'Clear all rows in this section' : 'Select all rows in this section'")
	})
})
