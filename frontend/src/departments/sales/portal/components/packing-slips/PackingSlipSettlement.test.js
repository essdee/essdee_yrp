// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import PackingSlipSettlement from "./PackingSlipSettlement.vue"

vi.mock("@/permissions", () => ({ can: () => true }))

let app = null

async function mountSettlement(detail) {
	const pinia = createPinia()
	setActivePinia(pinia)
	useBootStore().isInternal = true
	const root = document.createElement("div")
	app = createApp({ render: () => h(PackingSlipSettlement, { detail }) })
	app.use(pinia).mount(root)
	await nextTick()
	return root
}

const findButton = (root, label) => [...root.querySelectorAll("button")].find((button) => button.textContent.includes(label))

describe("packing slip settlement", () => {
	beforeEach(() => vi.spyOn(window, "open").mockImplementation(() => null))
	afterEach(() => {
		app?.unmount()
		vi.restoreAllMocks()
	})

	it("opens the invoice in this site's desk, as Fusion opened it in ERPNext", async () => {
		const root = await mountSettlement({ name: "PS-1", status: "Delivered", invoice_no: "SINV/1", invoice_state: "Submitted" })
		findButton(root, "Open Invoice").click()
		expect(window.open.mock.calls[0][0]).toBe("/desk/sales-invoice/SINV%2F1")
	})

	it("opens the Journal Entry of a return settled only by a Journal Entry", async () => {
		const detail = { name: "PS-2", status: "Invoiced", packing_slip_type: "Return", journal_entry: "JV-1", journal_entry_status: "Draft" }
		const root = await mountSettlement(detail)
		findButton(root, "Open Invoice").click()
		expect(window.open.mock.calls[0][0]).toBe("/desk/journal-entry/JV-1")
		expect(root.querySelector("[data-journal-entry]").textContent).toContain("JV-1")
	})
})
