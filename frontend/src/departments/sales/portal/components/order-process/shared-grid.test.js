// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import RecommendationGrid from "@/components/orders/recommendations/RecommendationGrid.vue"
import OrderProcessItemsTable from "./OrderProcessItemsTable.vue"
import PackingItemsEditor from "./PackingItemsEditor.vue"
import PackingSlipPreview from "./PackingSlipPreview.vue"

const sizeTypes = { Kids: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }], Adults: [{ slot: "size1", label: "38" }] }
const line = (key, extra) => ({ key, item_name: `Tee ${key}`, size_type: "Kids", attributes: {}, qty: { S: 2, M: 3 }, multiplier: 1, order: `SO-${key}`, order_date: "2026-10-01", ...extra })
let app = null
let host = null

function mount(component, props) {
	host = document.createElement("div")
	app = createApp({ render: () => h(component, props()) })
	app.mount(host)
	return host
}

describe("screens on the shared size grid", () => {
	beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }))
	afterEach(() => app?.unmount())

	it("order process rows show the order context, every size type in the header and toggle selection", async () => {
		const selected = ref([])
		mount(OrderProcessItemsTable, () => ({ items: [line("a"), line("b")], sizeTypes, showOrderContext: true, selectable: true, selectedKeys: selected.value, "onUpdate:selectedKeys": (value) => (selected.value = value) }))
		expect(host.querySelector("thead").textContent).toContain("Order Date")
		expect(host.querySelector("[data-slot-header='1']").textContent).toContain("38")
		const [first] = host.querySelectorAll("[data-grid-row]")
		expect(first.textContent).toContain("SO-a")
		first.click()
		await nextTick()
		expect(selected.value).toEqual(["a"])
		host.querySelector("thead button").click()
		await nextTick()
		expect(selected.value).toEqual(["a", "b"])
	})

	it("recommendations show an Order and a Stock row per item with the stock tone", () => {
		const item = line("a", { stock: { S: { value: 4, indicator: "avail" }, M: { value: null, indicator: "not_avail" } } })
		mount(RecommendationGrid, () => ({ items: [item], sizeTypes }))
		const stockRow = host.querySelector("[data-row-set='stock']")
		expect(stockRow.textContent).toContain("Stock")
		expect(stockRow.querySelector(".bg-surface-green-1").textContent.trim()).toBe("4")
		expect(stockRow.querySelector("[title='Stock: Unavailable']")).not.toBeNull()
	})

	it("the packing editor shows ordered quantities above packed inputs and emits edits", async () => {
		const onQuantityChange = vi.fn()
		const onRemove = vi.fn()
		const item = line("a", { qty: { S: 1, M: 0 } })
		mount(PackingItemsEditor, () => ({ items: [item], sizeTypes, originalQuantities: { a: { S: 2, M: 3 } }, onQuantityChange, onRemove }))
		expect(host.querySelector("[data-row-set='ordered']").textContent).toContain("5")
		const input = host.querySelector("[data-packed-qty]")
		input.value = "2"
		input.dispatchEvent(new Event("input"))
		expect(onQuantityChange).toHaveBeenCalledWith({ item, key: "S", value: 2 })
		host.querySelector("[aria-label='Remove item']").click()
		expect(onRemove).toHaveBeenCalledWith(item)
	})

	it("enables a product size with no pending quantity and leaves nonexistent sizes unavailable", () => {
		const item = line("a", { qty: { S: 2 }, items: { S: "sku-s", M: "sku-m" } })
		const types = { Kids: [...sizeTypes.Kids, { slot: "size3", label: "L" }] }
		const onQuantityChange = vi.fn()
		mount(PackingItemsEditor, () => ({ items: [item], sizeTypes: types, originalQuantities: { a: { S: 2 } }, onQuantityChange }))
		const inputs = host.querySelectorAll("[data-packed-qty]")
		expect(inputs).toHaveLength(2)
		expect(inputs[1].getAttribute("aria-label")).toBe("Tee a M packed")
		expect(inputs[1].value).toBe("0")
		expect([...host.querySelectorAll("[data-row-set='ordered'] .packing-requested")].map((cell) => cell.textContent.trim()).slice(0, 3)).toEqual(["2", "—", "—"])
		expect(host.querySelectorAll("[aria-label='Size not available for this item']")).toHaveLength(1)
		inputs[1].value = "3"
		inputs[1].dispatchEvent(new Event("input"))
		expect(onQuantityChange).toHaveBeenCalledWith({ item, key: "M", value: 3 })
	})

	it("keeps raw stock above pending quantities and packed inputs, including loading and unavailable stock", async () => {
		const item = line("a")
		const loading = ref(false)
		const stockProvider = (item, size) => size === "S" ? { value: 11804, indicator: "avail" } : { value: null, indicator: "not_avail" }
		mount(PackingItemsEditor, () => ({ items: [item], sizeTypes, stockProvider, stockLoading: loading.value }))
		const [stock, unavailable] = host.querySelectorAll("[data-stock]")
		expect(stock.textContent.trim()).toBe("11804")
		expect(stock.nextElementSibling.textContent.trim()).toBe("2")
		expect(stock.closest("tr").dataset.rowSet).toBe("ordered")
		expect(host.querySelector("[data-packed-qty]").closest("tr").dataset.rowSet).toBe("packed")
		expect(unavailable.textContent.trim()).toBe("—")
		loading.value = true
		await nextTick()
		expect(stock.textContent.trim()).toBe("…")
		expect(host.querySelector("[data-packed-qty]").value).toBe("2")
	})

	it("the packing slip preview prints sized and attribute items in their own sections", () => {
		const plain = { key: "p", item_name: "Cap", size_type: null, attributes: {}, qty: { Quantity: 4 }, multiplier: 2 }
		mount(PackingSlipPreview, () => ({ form: {}, items: [line("a", { order_sheet_no: 0, comment: "Order-only comment" }), plain], sizeTypes }))
		const text = host.textContent
		expect(text).toContain("Size Type Items")
		expect(text).toContain("Attribute Items")
		expect(text).not.toContain("Order-only comment")
		expect([...host.querySelectorAll("dl > div")].find((row) => row.textContent.includes("Order Sheet Nos")).querySelector("dd").textContent).toBe("0")
		expect(host.querySelectorAll("[data-grid-row]")).toHaveLength(2)
	})
})
