// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import * as api from "@/api/return-goods"
import InvoiceScanDialog from "./InvoiceScanDialog.vue"

vi.mock("@/api/return-goods", async (importOriginal) => ({
	...(await importOriginal()),
	getScanPages: vi.fn(),
	getInvoiceVerification: vi.fn(),
	recomputeInvoiceVerification: vi.fn(),
	saveInvoiceVerification: vi.fn(),
}))

const LINE = { description: "AISH 75", item_variant: "AISH-75", qty: 3, rate: 100, uom: "Boxes", sys_item_variant: "AISH-75", sys_qty: 3, sys_rate: 100 }
const ITEM = { item_variant: "AISH-75", our_boxes: 4, billed_boxes: 3, our_rate: 100, billed_rate: 100, amount_diff: 100, status_flags: ["excess"], comment: "" }
const VERIFIED = { status: "Verified", invoice_uom: "Boxes", lines: [LINE], items: [ITEM] }
let app = null

async function settle() {
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

async function mount() {
	const open = ref(false)
	app = createApp({ render: () => h(InvoiceScanDialog, { name: "RG-1", open: open.value }) }).use(createPinia())
	app.mount(document.createElement("div"))
	open.value = true
	await settle()
}

function button(label) {
	return [...document.body.querySelectorAll("button")].find((node) => node.textContent.trim() === label)
}

describe("customer invoice verification dialog", () => {
	beforeEach(() => {
		vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
		api.getScanPages.mockResolvedValue({ pages: [] })
		api.getInvoiceVerification.mockResolvedValue(structuredClone(VERIFIED))
	})
	afterEach(() => {
		app?.unmount()
		vi.clearAllMocks()
	})

	it("shows the received and billed quantities of each item", async () => {
		await mount()
		const cells = [...document.body.querySelectorAll("tbody")[1].querySelectorAll("td")].map((cell) => cell.textContent.trim())
		expect(cells.slice(1, 3)).toEqual(["4", "3"])
	})

	it("keeps the lines, comments and Save after a recompute", async () => {
		api.recomputeInvoiceVerification.mockResolvedValue({ status: "Done", lines: [{ ...LINE, qty: 4 }], items: [{ ...ITEM, billed_boxes: 4, comment: undefined }] })
		api.saveInvoiceVerification.mockResolvedValue(structuredClone(VERIFIED))
		await mount()
		document.body.querySelector("textarea").value = "Short box"
		document.body.querySelector("textarea").dispatchEvent(new Event("input"))
		button("Recompute").click()
		await settle()
		expect(button("Save Verification")).toBeTruthy()
		button("Save Verification").click()
		await settle()
		const [, lines, items] = api.saveInvoiceVerification.mock.calls[0]
		expect(lines).toEqual([{ ...LINE, qty: 4 }])
		expect(items[0]).toMatchObject({ billed_boxes: 4, comment: "Short box" })
	})
})
