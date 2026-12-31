// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import OrderItemDialog from "./OrderItemDialog.vue"

vi.mock("@/components/ui/Dialog.vue", () => ({ default: { setup: (_, { slots }) => () => h("section", [slots.default?.(), slots.footer?.()]) } }))

let app
let root
afterEach(() => { app?.unmount(); root?.remove(); vi.unstubAllGlobals() })

it.each([false, true])("hides Stage when adding/editing (%s) while saving the matching variant attributes", async (editing) => {
	vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
	const onSave = vi.fn()
	const product = {
		product: "ZZ Vest", product_name: "ZZ Vest", size_type: null,
		primary_attribute: "Size", primary_attribute_values: ["S"], size_types: {},
		attribute_values: { Stage: ["Pack"], Colour: ["Red"] },
		variants: [{ item_code: "ZZ Vest-Red-S-Pack", label: "S", attributes: { Stage: "Pack", Colour: "Red" } }],
	}
	root = document.createElement("div")
	document.body.append(root)
	app = createApp(OrderItemDialog, {
		open: true,
		initialItem: editing ? { product: "ZZ Vest", product_name: "ZZ Vest", attributes: { Stage: "Pack", Colour: "Red" }, qty: { S: 7 } } : null,
		allowedItems: [{ value: "ZZ Vest", label: "ZZ Vest" }],
		getProduct: vi.fn().mockResolvedValue(product), onSave,
	})
	app.use(createPinia()).mount(root)
	if (!editing) {
		const select = root.querySelector("select")
		select.value = "ZZ Vest"
		select.dispatchEvent(new Event("change"))
	}
	await nextTick()
	await nextTick()
	await nextTick()
	expect(root.textContent).not.toMatch(/Stage|Pack/)
	expect(root.textContent).toContain("Colour")
	const quantity = root.querySelector('[data-field="quantity-S"]')
	expect(quantity).not.toBeNull()
	quantity.value = "7"
	quantity.dispatchEvent(new Event("input"))
	await nextTick()
	const save = [...root.querySelectorAll("button")].find((button) => /^(Add|Update) Item$/.test(button.textContent.trim()))
	save.click()
	expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ attributes: { Stage: "Pack", Colour: "Red" }, qty: { S: 7 } }))
})
