// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import { getSizeMetadata } from "@/api/items"
import { getFormOptions, getProduct, getReturnGoodsForm } from "@/api/return-goods"
import ReturnGoodsFormDialog from "./ReturnGoodsFormDialog.vue"

vi.mock("@/api/items", () => ({ getSizeMetadata: vi.fn() }))
vi.mock("@/api/return-goods", async (importOriginal) => ({
	...(await importOriginal()),
	getFormOptions: vi.fn(),
	getProduct: vi.fn(),
	getReturnGoodsForm: vi.fn(),
}))

const OPTIONS = { types: ["Return"], receipt_types: ["Taxed Invoice"], uoms: ["Box", "Pieces"], deduction_types: [] }
const SIZES = { "S - L": [{ slot: "size1", label: "S", show: true }, { slot: "size2", label: "L", show: true }] }
const PRODUCT = {
	product: "Vest",
	product_name: "Vest",
	size_type: "S - L",
	primary_attribute: "Size",
	primary_attribute_values: ["S", "L"],
	attribute_values: {},
	variants: [{ item_code: "Vest-S", label: "S", attributes: {} }, { item_code: "Vest-L", label: "L", attributes: {} }],
	size_types: SIZES,
}
let app = null

async function settle() {
	for (let step = 0; step < 6; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

async function mountForm(path) {
	getFormOptions.mockResolvedValue(OPTIONS)
	getSizeMetadata.mockResolvedValue({ size_types: SIZES, size_ranges: {} })
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: "/return-goods", name: "return-goods", component: { render: () => null } },
			{ path: "/return-goods/create", name: "return-goods-create", component: ReturnGoodsFormDialog },
			{ path: "/return-goods/edit/:name", name: "return-goods-edit", component: ReturnGoodsFormDialog },
		],
	})
	await router.push(path)
	app = createApp({ render: () => h(RouterView) }).use(router).use(createPinia())
	app.mount(document.createElement("div"))
	await settle()
	return app._instance.subTree.component.subTree.component.setupState
}

describe("return goods form dialog", () => {
	beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }))
	afterEach(() => {
		app?.unmount()
		vi.clearAllMocks()
		vi.unstubAllGlobals()
	})

	it("opens a saved Draft from its form data, without loading each item", async () => {
		getReturnGoodsForm.mockResolvedValue({
			type: "Return",
			deductions: [],
			products: { Vest: PRODUCT },
			items: [{ key: "1", product: "Vest", product_name: "Vest", attributes: {}, uom: "Box", carton_no: 1, comment: "", qty: { S: 2 } }],
		})
		await mountForm("/return-goods/edit/RG-1")
		expect(getProduct).not.toHaveBeenCalled()
		expect(document.body.querySelector("[data-return-goods-form]").textContent).toContain("1 item")
	})

	it("adds the searched item inline with a zero per size, as Fusion's Add Item", async () => {
		getProduct.mockResolvedValue(PRODUCT)
		const state = await mountForm("/return-goods/create")
		state.newItem = "Vest"
		await state.addItem()
		await settle()
		expect(getProduct).toHaveBeenCalledWith("Vest")
		expect(state.form.items).toHaveLength(1)
		expect(state.form.items[0]).toMatchObject({ product: "Vest", uom: "Box", qty: { S: 0, L: 0 } })
		expect(state.newItem).toBe("")
	})

	it("accepts transport text without requiring master search permission, as Fusion", async () => {
		const state = await mountForm("/return-goods/create")
		const input = document.body.querySelector('input[placeholder="Enter transport..."]')
		input.value = "Local transport"
		input.dispatchEvent(new Event("input", { bubbles: true }))
		await settle()
		expect(state.form.transport).toBe("Local transport")
		expect(input.getAttribute("role")).not.toBe("combobox")
	})
})
