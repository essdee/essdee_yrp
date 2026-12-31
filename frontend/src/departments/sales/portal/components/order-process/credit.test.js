import { describe, expect, it } from "vitest"
import processSource from "@/pages/order-process/OrderProcessPage.vue?raw"
import editorSource from "@/pages/packing-slips/PackingSlipEditorPage.vue?raw"
import dialogSource from "./CreditWarningDialog.vue?raw"
import { getCreditConfirmLabel, getCreditDialogMessage, getCreditStep } from "./credit"

describe("packing slip credit gate (Fusion Customer Credit Warning)", () => {
	it("picks the step from the server permission", () => {
		expect(getCreditStep({ pending_request: "SUL-1", requires_request: true })).toBe("pending")
		expect(getCreditStep({ pending_request: "SUL-1", requires_confirmation: true })).toBe("dialog")
		expect(getCreditStep({ requires_request: true })).toBe("dialog")
		expect(getCreditStep({ allowed: false })).toBe("blocked")
		expect(getCreditStep({ allowed: true })).toBe("allowed")
	})

	it("uses the server message and Fusion's button labels", () => {
		expect(getCreditDialogMessage({ message: "Server says" }, "C")).toBe("Server says")
		expect(getCreditDialogMessage(null, "C")).toBe("C is blocked for Packing Slip creation by its current credit status.")
		expect(getCreditConfirmLabel({ requires_request: true })).toBe("Raise Approval Request")
		expect(getCreditConfirmLabel({ requires_confirmation: true })).toBe("Approve Once")
		expect(dialogSource).toContain('title="Customer Credit Warning"')
	})

	it("checks credit after naming on Finish, with Fusion's toasts", () => {
		expect(processSource).toContain('toast.warn("Approval request pending", permission.message)')
		expect(processSource).toContain('"Customer credit status blocks this packing slip", `${form.customer} is not currently permitted to create a Packing Slip.`')
		expect(processSource).toContain('"Approval request raised", permission?.message || `A one-time Packing Slip approval was requested for ${form.customer}.`')
		expect(processSource).toContain("throw new Error(`${form.customer} is still blocked for Packing Slip creation.`)")
		expect(processSource).toContain('toast.error("Credit override failed", error?.message || "Unable to continue this Packing Slip.")')
		const finish = processSource.slice(processSource.indexOf("async function continueAfterNaming"))
		expect(finish.indexOf("getPackingSlipCreditPermission")).toBeLessThan(finish.indexOf("openDiscountFinalization()"))
	})

	it("checks credit before the slip editor saves, with Fusion's toasts", () => {
		expect(editorSource).toContain('toast.warn("Customer credit status blocks this packing slip", permission?.message)')
		expect(editorSource).toContain("`${header.customer} remains blocked for Packing Slip creation.`")
		expect(editorSource).toContain('toast.error("Credit approval failed", requestError?.message || "Unable to continue this Packing Slip.")')
		const persist = editorSource.slice(editorSource.indexOf("async function persist()"))
		expect(persist.indexOf("getPackingSlipCreditPermission")).toBeLessThan(persist.indexOf("persistAllowedEdit()"))
	})
})
