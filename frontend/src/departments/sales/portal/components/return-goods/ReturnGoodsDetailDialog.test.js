// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import { getSizeMetadata } from "@/api/items"
import { getReturnGoods, getReturnGoodsGrid, updateReceiptType } from "@/api/return-goods"
import { canAccessItem } from "@/permissions"
import ReturnGoodsDetailDialog from "./ReturnGoodsDetailDialog.vue"

vi.mock("@/api/items", () => ({ getSizeMetadata: vi.fn() }))
vi.mock("@/api/return-goods", async (importOriginal) => ({ ...(await importOriginal()), getReturnGoods: vi.fn(), getReturnGoodsGrid: vi.fn(), updateReceiptType: vi.fn() }))
vi.mock("@/permissions", async (importOriginal) => ({ ...(await importOriginal()), canAccessItem: vi.fn(() => true) }))

const DETAIL = { name: "RG-1", status: "Verified", credit_note: "CN/1", line_items: [], deductions: [], grid: { sizes: [], groups: [] }, actions: {} }
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })

let app = null
let router = null

async function mountDialog(detail, query = "") {
	getReturnGoods.mockResolvedValue(detail)
	getSizeMetadata.mockResolvedValue({ size_types: detail.grid?.size_types ?? {}, size_ranges: {} })
	getReturnGoodsGrid.mockResolvedValue(detail.grid ?? { size_types: {}, groups: [] })
	router = createRouter({
		history: createMemoryHistory(),
		routes: [{ path: "/return-goods/:name", name: "return-goods-detail", component: ReturnGoodsDetailDialog, meta: { list: { key: "return-goods" } } }],
	})
	await router.push("/return-goods/RG-1" + query)
	app = createApp({ render: () => h(RouterView) }).use(router).use(createPinia())
	app.mount(document.createElement("div"))
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

const findButton = (label) => [...document.body.querySelectorAll("button")].find((button) => button.textContent.includes(label))

describe("return goods detail dialog", () => {
	beforeEach(() => { vi.clearAllMocks(); vi.spyOn(window, "open").mockImplementation(() => null) })
	afterEach(() => {
		app?.unmount()
		vi.restoreAllMocks()
	})

	it("opens the Credit Note as a partner PDF, not in desk", async () => {
		await mountDialog(DETAIL)
		findButton("Open CN").click()
		const url = new URL(window.open.mock.calls[0][0], "http://portal")
		expect(url.pathname).toBe("/api/method/essdee_yrp_partner.api.invoices.download_invoice")
		expect(url.searchParams.get("name")).toBe("CN/1")
	})

	it("offers no Open CN before a Credit Note exists", async () => {
		await mountDialog({ ...DETAIL, status: "Draft", credit_note: null })
		expect(document.body.querySelector("[data-return-goods-actions]")).not.toBeNull()
		expect(findButton("Open CN")).toBeUndefined()
	})

	it("edits receipt type beside its header and reloads the return after saving", async () => {
		await mountDialog({ ...DETAIL, credit_note: null, customer_receipt_type: "Customer Receipt", actions: { edit_receipt_type: true } })
		const edit = document.querySelector('[aria-label="Edit Customer Receipt Type"]')
		expect(edit.closest("[data-field-grid]")).not.toBeNull()
		edit.click()
		await nextTick()
		const input = document.querySelector("[data-receipt-type-dialog] select")
		expect(input.value).toBe("Customer Receipt")
		input.value = "Taxed Invoice"
		input.dispatchEvent(new Event("change", { bubbles: true }))
		await nextTick()
		findButton("Save").click()
		for (let step = 0; step < 6; step++) await nextTick()
		expect(updateReceiptType).toHaveBeenCalledExactlyOnceWith("RG-1", "Taxed Invoice")
		expect(getReturnGoods).toHaveBeenCalledTimes(2)
	})

	it("hides receipt type editing when the server denies the action", async () => {
		await mountDialog({ ...DETAIL, customer_receipt_type: "Taxed Invoice", actions: { edit_receipt_type: false } })
		expect(document.querySelector('[aria-label="Edit Customer Receipt Type"]')).toBeNull()
	})
})

it("opens a historical CN route without a generated return packing slip, over its status tab", async () => {
	await mountDialog(DETAIL, "?action=credit-note")
	expect(document.querySelector('iframe[title="Credit Note"]')?.getAttribute("src")).toContain("name=CN%2F1")
	expect(router.currentRoute.value.query).toEqual({ tab: "verified" })
	app?.unmount()
})

it("keeps the Credit Note route closed without the credit note policy", async () => {
	canAccessItem.mockReturnValueOnce(false)
	await mountDialog(DETAIL, "?action=credit-note")
	expect(document.querySelector('iframe[title="Credit Note"]')).toBeNull()
	expect(router.currentRoute.value.query).toEqual({ tab: "verified" })
	app?.unmount()
})

it("offers Fusion's scanner buttons in the footer: Upload, then Review, and Verify Invoice on Verified", async () => {
	await mountDialog({ ...DETAIL, can_scan: true, has_scanned_document: false })
	expect([findButton("Upload Document"), findButton("Verify Invoice")].every(Boolean)).toBe(true)
	app.unmount()
	await mountDialog({ ...DETAIL, status: "Processed", can_scan: true, has_scanned_document: true })
	expect([Boolean(findButton("Review Document")), findButton("Verify Invoice")]).toEqual([true, undefined])
	app.unmount()
	await mountDialog({ ...DETAIL, can_scan: false })
	expect(findButton("Upload Document")).toBeUndefined()
	app?.unmount()
})


it("keeps the return header visible while size metadata fails, and retries the grid", async () => {
	getReturnGoodsGrid.mockRejectedValueOnce(new Error("Size metadata unavailable")).mockResolvedValueOnce({ size_types: {}, groups: [] })
	await mountDialog({ ...DETAIL, grid: undefined })
	expect(document.querySelector("[data-return-goods-detail]")).not.toBeNull()
	expect(document.querySelector("[data-size-error]").textContent).toContain("Size metadata unavailable")
	findButton("Retry loading sizes").click()
	for (let step = 0; step < 6; step++) await nextTick()
	expect(getReturnGoodsGrid).toHaveBeenCalledTimes(2)
	expect(document.querySelector("[data-size-error]")).toBeNull()
	app?.unmount()
})

it("totals a read-only entry's deductions from its rows when the stored total is empty", async () => {
	const deductions = [{ deduction_type: "Freight", amount: 280 }, { deduction_type: "Extra Discount", amount: 727 }]
	await mountDialog({ ...DETAIL, credit_note: null, deductions, total_deductions: 0 })
	const total = [...document.querySelectorAll("[data-deductions] li")].at(-1).textContent
	expect(total).toContain("Total Deductions")
	expect(total).toContain("1,007.00")
	app?.unmount()
})


it("renders a disabled size type from the shared catalogue and hides Stage", async () => {
	const grid = { size_types: { Kids: [{ slot: "size1", label: "45 cm", show: false }] }, groups: [{ key: "kids", product: "Flame", product_name: "Flame Thermal Kids Set", size_type: "Kids", uom: "Box", qty: { "45 cm": 8 }, attributes: { Stage: "Pack" } }] }
	await mountDialog({ ...DETAIL, grid })
	expect(document.querySelector("[data-grid-section] thead").textContent).toContain("45 cm")
	expect(document.querySelector("[data-grid-section]").textContent).not.toContain("Stage")
	expect(getSizeMetadata).toHaveBeenCalledTimes(1)
	app?.unmount()
})
