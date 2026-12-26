// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { getOrderCancelLogs } from "@/api/orders"
import OrderCancelLogDialog from "./OrderCancelLogDialog.vue"

vi.mock("@/api/orders", () => ({ getOrderCancelLogs: vi.fn() }))
let app
let root
afterEach(() => { app?.unmount(); root?.remove() })

it("renders updated and original per-size ratios, their sums and multipliers", async () => {
	vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
	getOrderCancelLogs.mockResolvedValue([{ cancel_log: "LOCAL-LOG", grid: { size_types: {}, groups: [{
		key: "one", product_name: "Vest", uom: "Box", attributes: {}, primary_attribute: "Size",
		primary_attribute_values: ["S", "L"], qty: { S: 6, L: 3 }, base_qty: { S: 2, L: 1 }, multiplier: 3,
		pending: { S: 15, L: 9 }, pending_base: { S: 5, L: 3 }, pending_multiplier: 3,
	}] } }])
	root = document.createElement("div")
	document.body.append(root)
	app = createApp({ render: () => h(OrderCancelLogDialog, { order: "LOCAL-ORDER", open: true }) }).use(createPinia())
	app.mount(root)
	for (let i = 0; i < 10; i++) await nextTick()
	await new Promise((resolve) => setTimeout(resolve, 30))
	const sections = [...document.querySelectorAll("[data-grid-section]")]
	expect(sections).toHaveLength(2)
	for (const section of sections) {
		expect([...section.querySelectorAll("th")].map((node) => node.textContent.trim())).toEqual(expect.arrayContaining(["S", "L", "Total Boxes", "Mult."]))
	}
	const cells = (section) => [...section.querySelectorAll("tbody tr:first-child td")].map((node) => node.textContent.trim())
	expect(cells(sections[0]).slice(-4)).toEqual(["2", "1", "3", "3"])
	expect(cells(sections[1]).slice(-4)).toEqual(["5", "3", "8", "3"])
})
