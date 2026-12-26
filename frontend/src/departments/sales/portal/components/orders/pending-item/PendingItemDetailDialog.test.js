// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import { useRecommendationsStore } from "@/stores/recommendations"
import PendingItemDetailDialog from "./PendingItemDetailDialog.vue"

const report = vi.hoisted(() => ({ rows: [], columns: [], baseFilters: null }))
const freshness = vi.hoisted(() => vi.fn(async () => ({ fresh: true })))

vi.mock("@/api/recommendations", () => ({ checkRecommendationFreshness: freshness }))
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("../recommendations/RecommendationQueue.vue", () => ({
	default: { props: ["warehouses"], emits: ["accept"], template: '<div data-queue :data-warehouses="warehouses.join()" @click="$emit(\'accept\', \'C1\')" />' },
}))

vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open"], setup: (props, { slots }) => () => (props.open ? h("div", [slots.default?.(), slots.footer?.()]) : null) },
}))
vi.mock("@/components/report/RunReportView.vue", () => ({
	default: {
		props: ["config", "selected", "baseFilters"],
		emits: ["loaded", "update:selected"],
		setup(props, { emit }) {
			report.baseFilters = props.baseFilters
			emit("loaded", report)
			emit("update:selected", report.rows.filter((row) => props.config.selection?.preselect(row)).map((row) => props.config.selection.key(row)))
			return () => h("div", { "data-report": "", "data-selectable": String(Boolean(props.config.selection)) }, report.rows.map((row) => {
				const key = props.config.selection?.key(row)
				return h("button", {
					"data-line": key,
					onClick: () => emit("update:selected", props.selected.includes(key) ? props.selected.filter((value) => value !== key) : [...props.selected, key]),
				}, row.order)
			}))
		},
	},
}))

const PICKLIST = "components.orderActions.picklist"
const CLOSE = "components.orderActions.closeLines"
const STOCK = "components.orderActions.viewAdjustedStock"
let app = null

async function mount(policy, overrides = {}) {
	const pinia = createPinia()
	setActivePinia(pinia)
	useBootStore().policy = policy
	const root = document.createElement("div")
	const props = {
		open: true,
		title: "Item Pending Order Details",
		filters: { item: "ITEM" },
		context: [{ item_name: "Item" }, { size1: 5 }],
		config: { key: "customerwise-pending", selection: { key: (row) => row.so_details, preselect: (row) => Boolean(row.pick_listed) } },
		...overrides,
	}
	app = createApp({ render: () => h(PendingItemDetailDialog, props) }).use(pinia)
	app.mount(root)
	await nextTick()
	const buttons = [...root.querySelectorAll("button")].map((button) => button.textContent.trim())
	return {
		root,
		hasStock: Boolean(root.querySelector("[data-adjusted-stock]")),
		isSelectable: root.querySelector("[data-report]").dataset.selectable === "true",
		hasActions: buttons.includes("Make Picklist") && buttons.includes("Close Selected Orders"),
		hasAnyAction: buttons.includes("Make Picklist") || buttons.includes("Close Selected Orders"),
	}
}

describe("pending item detail dialog gating", () => {
	beforeEach(() => {
		report.rows = []
		report.columns = [{ fieldname: "size1", lines: ["S"] }]
	})
	afterEach(() => app?.unmount())

	it("gives a Sales User the stock panel, row selection and both actions", async () => {
		expect(await mount([PICKLIST, CLOSE, STOCK])).toMatchObject({ hasStock: true, isSelectable: true, hasActions: true })
	})

	it("gives an Order Cancel User selection and actions but no stock panel", async () => {
		expect(await mount([PICKLIST, CLOSE])).toMatchObject({ hasStock: false, isSelectable: true, hasActions: true })
	})

	it("shows a System Manager the stock panel over read-only lines", async () => {
		expect(await mount([STOCK])).toMatchObject({ hasStock: true, isSelectable: false, hasAnyAction: false })
	})

	it("shows other roles read-only lines only", async () => {
		expect(await mount([])).toMatchObject({ hasStock: false, isSelectable: false, hasAnyAction: false })
	})

	it("reduces each size live for multiple selected lines and restores it on deselection", async () => {
		report.columns = [{ fieldname: "size1", lines: ["S"] }, { fieldname: "size3", lines: ["L"] }]
		report.rows = [
			{ order: "SO-1", so_details: "r1,r2", size1: 2, size3: 1, multiplier: 3 },
			{ order: "SO-2", so_details: "r3,r4", size1: 5, size3: 0.5, multiplier: 1 },
		]
		const stock = { size1: 10, size3: 4, attribute_stage: "Pack" }
		const { root } = await mount([PICKLIST, STOCK], { context: [{ item_name: "Item" }, stock] })
		const balance = () => [...root.querySelectorAll("[data-stock-key]")].map((cell) => cell.textContent.trim())
		const toggle = async (key) => {
			root.querySelector(`[data-line="${key}"]`).click()
			await nextTick()
		}
		expect(balance()).toEqual(["10", "4"])
		await toggle("r1,r2")
		expect(balance()).toEqual(["4", "1"])
		await toggle("r3,r4")
		expect(balance()).toEqual(["-1", "0.5"])
		expect(root.querySelector('[data-stock-key="size1"]').classList.contains("text-ink-red-4")).toBe(true)
		expect(root.querySelector("[data-adjusted-stock]").textContent).toContain("2 rows selected")
		await toggle("r1,r2")
		expect(balance()).toEqual(["5", "3.5"])
		await toggle("r3,r4")
		expect(balance()).toEqual(["10", "4"])
		expect(stock.size1).toBe(10)
	})

	it("deducts saved picklist selections on load using the report's converted boxes", async () => {
		report.rows = [{ order: "SO-1", so_details: "r1", size1: 1.5, multiplier: 2, pick_listed: 1 }]
		const { root } = await mount([PICKLIST, STOCK], { context: [{ item_name: "Item" }, { size1: 7.5 }] })
		expect(root.querySelector("[data-stock-key]").textContent.trim()).toBe("4.5")
		expect(root.querySelector("[data-adjusted-stock]").textContent).toContain("1 row selected")
	})

	it("keeps the detail report's used size slots and stacked size-type labels", async () => {
		report.columns = [
			{ fieldname: "order", label: "Order" },
			{ fieldname: "size2", lines: ["M", "80"] },
			{ fieldname: "size4", lines: ["", "90"] },
		]
		const { root } = await mount([PICKLIST, STOCK])
		const headers = [...root.querySelectorAll("[data-adjusted-stock] th")]
		expect(headers).toHaveLength(3)
		expect([...headers[1].querySelectorAll("span span")].map((line) => line.textContent)).toEqual(["M", "80"])
		expect([...headers[2].querySelectorAll("span span")].map((line) => line.textContent)).toEqual(["", "90"])
	})
})

it("runs the drill-down queue and its freshness check over the report's warehouses only", async () => {
	report.rows = [{ order: "SO-1", customer: "C1", so_details: "r1" }]
	report.columns = []
	const pinia = createPinia()
	setActivePinia(pinia)
	Object.assign(useBootStore(), { policy: ["components.orderTabs.managePendingRecommendations", "pages.orderProcess"], isInternal: true })
	const root = document.createElement("div")
	const props = { open: true, title: "T", filters: { item: "ITEM", warehouse: ["S-0167"] }, context: [], config: { key: "customerwise-pending" } }
	const dialog = createApp({ render: () => h(PendingItemDetailDialog, props) }).use(pinia)
	dialog.mount(root)
	await nextTick()
	expect(report.baseFilters).toEqual({ item: "ITEM" })
	;[...root.querySelectorAll("button")].find((button) => button.textContent.includes("Show Recommendations")).click()
	await nextTick()
	expect(root.querySelector("[data-queue]").dataset.warehouses).toBe("S-0167")
	root.querySelector("[data-queue]").click()
	await vi.waitFor(() => expect(useRecommendationsStore().warehouses).toEqual(["S-0167"]))
	expect(freshness).toHaveBeenCalledWith("C1", ["S-0167"])
	dialog.unmount()
})
