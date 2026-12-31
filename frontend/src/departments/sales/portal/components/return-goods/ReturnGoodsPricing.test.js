// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import ReturnGoodsPricing from "./ReturnGoodsPricing.vue"

vi.mock("@/components/detail/grid/ItemSizeGridSection.vue", () => ({
	default: {
		props: ["grid", "trailingColumns"],
		template: "<div data-dispatch-grid>{{ trailingColumns.map((column) => column.label).join('|') }}</div>",
	},
}))

describe("return goods pricing", () => {
	it("shows only the row amount in the dispatch breakdown, as one row holds many sizes", async () => {
		const detail = { name: "RG-1", line_items: [{ item_variant: "V-S", posting_date: "2026-10-01", rate: 10 }], deductions: [] }
		const root = document.createElement("div")
		createApp(ReturnGoodsPricing, { detail, grid: { dispatch: { groups: [{}] } } }).use(createPinia()).mount(root)
		await nextTick()
		expect(root.querySelector("[data-dispatch-grid]").textContent).toBe("Amount|Overwritten")
	})
})
