import { describe, expect, it } from "vitest"
import dialogSource from "./OrderCommitmentDialog.vue?raw"
import editorSource from "@/pages/orders/OrderEditorPage.vue?raw"
import { getCommitmentData, getRangeLabel, getStatusColor } from "./commitment"

const TODAY = "2026-10-08"
const form = (values) => ({ commitment_date: TODAY, commitment_amount: 500, remarks: "ZZ", ...values })

describe("commitment dialog (Fusion OrderCommitmentDialog)", () => {
	it("links the active commitment without asking for a new one", () => {
		expect(getCommitmentData({ activeCommitment: { name: "APC-1" }, form: form({ commitment_date: "" }), today: TODAY })).toEqual({
			data: { existing_commitment: "APC-1" },
		})
	})

	it("warns with Fusion's toasts in order", () => {
		const warning = (values) => getCommitmentData({ activeCommitment: null, form: form(values), today: TODAY }).warning
		expect(warning({ commitment_date: "" })).toEqual(["Commitment date required"])
		expect(warning({ commitment_date: "2026-10-07" })).toEqual(["Invalid commitment date", "Commitment date cannot be in the past."])
		expect(warning({ commitment_amount: 0 })).toEqual(["Invalid commitment amount", "Commitment amount must be greater than zero."])
		expect(warning({ commitment_amount: "x" })).toEqual(["Invalid commitment amount", "Commitment amount must be greater than zero."])
	})

	it("emits the new commitment with a numeric amount", () => {
		expect(getCommitmentData({ activeCommitment: null, form: form({ commitment_amount: "750.5" }), today: TODAY }).data).toEqual({
			commitment_date: TODAY,
			commitment_amount: 750.5,
			remarks: "ZZ",
		})
	})

	it("labels the aging range and colours statuses as Fusion", () => {
		expect(getRangeLabel(120.001, 365)).toBe("120.001–365 days")
		expect(getRangeLabel(null, 365)).toBe("-")
		expect(["Pending", "Partial", "Fulfilled", "Failed", "Other"].map(getStatusColor)).toEqual(["orange", "blue", "green", "red", "gray"])
	})

	it("keeps Fusion's titles, sections and buttons", () => {
		for (const text of [
			"'Active Payment Commitment' : 'Payment Commitment Required'",
			"Commitment Level",
			"Aging Range",
			"Matched Outstanding",
			"This order will be linked to the active commitment.",
			"Previous Commitments",
			"New Commitment",
			'"Proceed Order" : "Submit & Create Order"',
		]) {
			expect(dialogSource).toContain(text)
		}
	})

	it("runs the pre-check after Confirm Order and creates with the commitment data", () => {
		expect(editorSource).toContain('if (action === "save") await checkCommitmentAndCreate()')
		expect(editorSource).toContain('"Order pre-check failed", "Unable to validate the order."')
		expect(editorSource).toContain("commitment_data: commitmentData")
		expect(editorSource).toMatch(/<OrderCommitmentDialog[^>]*@confirm="persistCreate"/)
		expect(editorSource).toContain("Commitment level {{ form.commitment_level_label }}")
	})
})
