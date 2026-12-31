// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick, reactive } from "vue"
import StockReport from "./StockReport.vue"

const state = vi.hoisted(() => ({ route: null, report: null }))
vi.mock("vue-router", () => ({ useRoute: () => state.route, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/stores/boot", () => ({ useBootStore: () => ({ isInternal: false }) }))
vi.mock("@/stores/toast", () => ({ useToastStore: () => ({ error: vi.fn() }) }))
vi.mock("@/components/ui/sticky-columns", () => ({ vStickyColumns: {} }))
vi.mock("@/api/stock", () => ({
	getStockWarehouses: async () => [],
	getStockReport: (state.report = vi.fn(async () => ({
		grid: {
			size_types: { Standard: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }] },
			groups: [{ key: "vest", product: "Vest", product_name: "Vest", size_type: "Standard", qty: { S: 0, M: 4 }, total: 4, attributes: {}, sizes: ["S", "M"] }],
		},
	}))),
}))
vi.mock("@/components/list/ListFilters.vue", () => ({ default: { template: "<div />" } }))
vi.mock("./StockMovementDialog.vue", () => ({ default: { template: "<div />" } }))

let app
afterEach(() => app?.unmount())
const settle = async () => { for (let i = 0; i < 8; i++) await nextTick() }

it("shows zero for an available stock size and keeps missing-size and movement placeholders", async () => {
	state.route = reactive({ query: { tab: "balance" } })
	const root = document.createElement("div")
	app = createApp(StockReport)
	app.mount(root)
	await settle()
	const cells = () => [...root.querySelectorAll("tbody tr:first-child td")].map((cell) => cell.textContent.trim())
	expect(cells().slice(0, 5)).toEqual(["1", "Vest", "0", "4", "--"])
	state.route.query.tab = "inward"
	await settle()
	expect(cells().slice(0, 4)).toEqual(["1", "Vest", "--", "4"])
})

it("re-fetches the stock report from Refresh", async () => {
	state.route = reactive({ query: { tab: "balance" } })
	const root = document.createElement("div")
	app = createApp(StockReport)
	app.mount(root)
	await settle()
	const calls = state.report.mock.calls.length
	root.querySelector('[aria-label="Refresh"]').click()
	await settle()
	expect(state.report.mock.calls.length).toBe(calls + 1)
	expect(state.report.mock.calls.at(-1)).toEqual(state.report.mock.calls.at(-2))
})

it("scrolls the grid in its own box so the header stays in view", async () => {
	state.route = reactive({ query: { tab: "balance" } })
	const root = document.createElement("div")
	app = createApp(StockReport)
	app.mount(root)
	await settle()
	const table = root.querySelector("[data-item-size-grid] table")
	expect(table.querySelector("thead").classList.contains("sticky")).toBe(true)
	expect(table.parentElement.className).toMatch(/max-h-/)
})
