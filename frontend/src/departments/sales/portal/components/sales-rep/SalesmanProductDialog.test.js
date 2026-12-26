// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import SalesmanProductDialog from "./SalesmanProductDialog.vue"
import { getSalesmanProduct } from "@/api/sales-rep"

vi.mock("@/api/sales-rep", () => ({ getSalesmanProduct: vi.fn(), salesmanProductAction: vi.fn(), saveSalesmanProduct: vi.fn(), searchSalesPersons: vi.fn() }))
vi.mock("vue-router", () => ({
	useRoute: () => ({ name: "salesman-products-detail", params: { name: "SMP-TEST" }, meta: {}, query: {} }),
	useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { setup: (_, { slots }) => () => h("section", slots.default?.()) } }))

let app, container
const slots = (labels) => labels.map((label, index) => ({ slot: `size${index + 1}`, label, show: true }))
const group = (key, type, sizes, qty, returned) => ({
	key, product_name: key, size_type: type, sizes, qty, returned,
	balance: Object.fromEntries(Object.entries(qty).map(([size, count]) => [size, count - (returned[size] || 0)])),
	attributes: {},
})
const groups = [
	group("Wide range", "Alpha", ["S", "M"], { S: 4, M: 6 }, { S: 1, M: 2 }),
	group("Narrow range", "Alpha", ["M"], { M: 8 }, { M: 3 }),
	group("Numeric", "Numeric", ["30", "32"], { 30: 5, 32: 7 }, { 30: 2, 32: 1 }),
]

async function render(rows = groups, sizeTypes = { Alpha: slots(["S", "M"]), Numeric: slots(["30", "32"]) }, items = rows) {
	getSalesmanProduct.mockResolvedValue({ doc: { total_distributor_value: 1234, total_pieces: 30 }, items, grid: { size_types: sizeTypes, groups: rows }, actions: {} })
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(SalesmanProductDialog)
	app.mount(container)
	await nextTick()
	await nextTick()
	return container.querySelector("[data-item-size-grid]")
}

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }))
afterEach(() => { app?.unmount(); container?.remove(); vi.unstubAllGlobals() })

describe("Salesman Product size type headers", () => {
	it("counts displayed rows when the mobile product list merges repeated products", async () => {
		await render(groups, undefined, [groups[0]])
		expect(container.textContent).toContain("3 items · 30 pieces")
	})

	it("uses one shared slot table for different ranges and size types", async () => {
		const grid = await render()
		expect(grid.querySelectorAll("table")).toHaveLength(1)
		expect([...grid.querySelectorAll("[data-size-header]")].map((header) => [...header.children].map((line) => line.textContent))).toEqual([["S", "30"], ["M", "32"]])
		expect(grid.querySelectorAll("[data-quantity-table]")).toHaveLength(0)
		expect(grid.textContent).toContain("Total Pieces")
		expect(container.textContent).toContain("Distributor Value")
		expect(container.textContent).toContain("1,234")
	})

	it("aligns issued, returned and balance to each item's size type slots", async () => {
		const grid = await render()
		const cells = [...grid.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent.trim()))
		expect(cells.filter((row) => row.includes("Issued")).map((row) => row.slice(-3))).toEqual([["5", "7", "12"], ["4", "6", "10"], ["--", "8", "8"]])
		expect(cells.filter((row) => row.includes("Returned")).map((row) => row.slice(-3))).toEqual([["2", "1", "3"], ["1", "2", "3"], ["--", "3", "3"]])
		expect(cells.filter((row) => row.includes("Balance")).map((row) => row.slice(-3))).toEqual([["3", "6", "9"], ["3", "4", "7"], ["--", "5", "5"]])
	})

	it("renders only the size types in the returned grid and keeps zero returns", async () => {
		const grid = await render([group("Only Alpha", "Alpha", ["M"], { M: 4 }, { M: 0 })], { Alpha: slots(["S", "M"]) })
		expect([...grid.querySelectorAll("[data-size-header]")].map((header) => header.textContent.trim())).toEqual(["S", "M"])
		expect(grid.textContent).not.toContain("30")
		expect(grid.textContent).toContain("Returned")
		expect(grid.querySelectorAll("tbody tr")).toHaveLength(3)
	})
})
