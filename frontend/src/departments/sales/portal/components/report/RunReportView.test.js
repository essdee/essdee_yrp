// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, reactive, ref, nextTick } from "vue"
import { createPinia } from "pinia"
import RunReportView from "./RunReportView.vue"
let route = { query: {} }
vi.mock("vue-router", () => ({ useRoute: () => route, useRouter: () => ({ replace: vi.fn() }) }))
let engineRows = []
vi.mock("./engine/client", () => ({ createEngineClient: () => ({ terminate: vi.fn(), rows: vi.fn(), view: vi.fn(), all: async () => engineRows }) }))
let state, values, reset, run = vi.fn()
vi.mock("./useReportQuery", () => ({ useReportQuery: () => ({ filters: values, setFilters: async (next) => { values.value = next } }) }))
vi.mock("./useReportRun", () => ({ useReportRun: () => ({ state, reset, run, cancel: vi.fn() }) }))
vi.mock("./ReportTable.vue", () => ({
	default: { props: ["columns", "emptyText", "rowAction"], template: '<div data-table :data-columns="columns.map((c) => c.label).join(\',\')" :data-empty="emptyText" :data-action="rowAction?.label" />' },
}))
vi.mock("./ReportExportActions.vue", () => ({ default: { props: ["requestId"], template: '<button :disabled="!requestId" data-export />' } }))
vi.mock("@/components/list/ListFilters.vue", () => ({ default: { render: () => null } }))
let allowed = () => true
vi.mock("@/permissions", () => ({ canAccessItem: (item) => allowed(item) }))
let app
afterEach(() => { app?.unmount(); route = { query: {} }; run = vi.fn(); allowed = () => true })
it.each(["remove", "clear"])("invalidates old manual report results and exports on chip %s", async (action) => {
	values = ref({ customer: "A" })
	state = reactive({ status: "idle", result: null, requestId: null })
	reset = vi.fn(() => Object.assign(state, { status: "idle", result: null, requestId: null }))
	const config = { key: "test", manualRun: true, filters: [{ fieldname: "customer", label: "Customer", type: "data" }] }
	app = createApp(RunReportView, { config }).use(createPinia())
	const root = document.createElement("div"); app.mount(root)
	Object.assign(state, { status: "ready", requestId: "old", result: { columns: [], export_formats: ["xlsx"], row_count: 2 } }); await nextTick()
	expect(root.querySelector("[data-export]").disabled).toBe(false)
	if (action === "remove") app._instance.setupState.removeFilter("customer")
	else values.value = {}
	await nextTick()
	expect(state.result).toBe(null)
	expect(root.querySelector("[data-export]").disabled).toBe(true)
})

it("shows the idle grid header, the heading and icon-only Reload before a manual run", async () => {
	values = ref({})
	state = reactive({ status: "idle", result: null, requestId: null })
	reset = vi.fn()
	const config = {
		key: "test",
		manualRun: true,
		heading: "Report Data",
		refreshLabel: "Reload",
		idleText: "Choose filters",
		idleColumns: [{ fieldname: "customer", label: "Customer", type: "text" }],
		rowAction: { icon: "download", label: "Download PDF", run: vi.fn() },
		filters: [],
	}
	app = createApp(RunReportView, { config }).use(createPinia())
	const root = document.createElement("div"); app.mount(root)
	await nextTick()
	const table = root.querySelector("[data-table]")
	expect([table.dataset.columns, table.dataset.empty, table.dataset.action]).toEqual(["Customer", "Choose filters", "Download PDF"])
	expect(root.querySelector("[data-report-heading]").textContent).toContain("Report Data")
	const refresh = root.querySelector("[data-report-refresh]")
	expect([refresh.getAttribute("aria-label"), refresh.textContent.trim()]).toEqual(["Reload", ""])
})

it("starts every run with the report's default sort", async () => {
	values = ref({})
	state = reactive({ status: "idle", result: null, requestId: null })
	reset = vi.fn()
	const config = { key: "test", manualRun: true, defaultSort: { fieldname: "total", order: "desc" }, filters: [] }
	app = createApp(RunReportView, { config }).use(createPinia())
	app.mount(document.createElement("div"))
	const view = app._instance.setupState
	expect(view.sort).toEqual({ fieldname: "total", order: "desc" })
	view.sort = { fieldname: "customer", order: "asc" }
	view.start()
	expect(view.sort).toEqual({ fieldname: "total", order: "desc" })
})

it("opens a named prepared result even on a manual page with missing required filters", async () => {
	route = reactive({ query: { prepared_report_name: "saved-1" } })
	values = ref({})
	state = reactive({ status: "idle", result: null, requestId: null })
	reset = vi.fn()
	run = vi.fn((_filters, options) => options.onFilters({ customer: "Saved Customer" }))
	const config = { key: "test", manualRun: true, filters: [{ fieldname: "customer", label: "Customer", type: "data", required: true }] }
	app = createApp(RunReportView, { config }).use(createPinia())
	app.mount(document.createElement("div"))
	await nextTick()
	expect(run).toHaveBeenCalledTimes(1)
	expect(run).toHaveBeenCalledWith({}, { preparedReportName: "saved-1", onFilters: expect.any(Function) })
	expect(app._instance.setupState.values).toEqual({ customer: "Saved Customer" })
	expect(reset).not.toHaveBeenCalled()
})

it("keeps collection sorting when applying a new column selection", async () => {
	values = ref({ columns: ["Customer", "Total Outstanding"] })
	state = reactive({ status: "idle", result: null, requestId: null })
	reset = vi.fn()
	const config = { key: "collection-follow-up", manualRun: true, preserveSortOnRun: true, filters: [{ fieldname: "columns", type: "multi-link" }] }
	app = createApp(RunReportView, { config }).use(createPinia())
	app.mount(document.createElement("div"))
	const view = app._instance.setupState
	view.sort = { fieldname: "customer_name", order: "desc" }
	values.value = { columns: ["Customer"] }
	await nextTick()
	view.start()
	expect(view.sort).toEqual({ fieldname: "customer_name", order: "desc" })
	expect(run).toHaveBeenCalledWith({ columns: ["Customer"] }, {})
})

it("puts the lead slot, chips, Generated and toolbar actions in one row without the drill-down hint", async () => {
	values = ref({ customer: "A" })
	state = reactive({ status: "ready", result: { columns: [], prepared_at: "2026-11-16 10:00:00", export_formats: [], row_count: 1 }, requestId: "r1" })
	reset = vi.fn()
	const config = {
		key: "test",
		manualRun: true,
		drilldown: { report: { key: "detail", filters: [] }, rowFilter: "item", title: () => "Detail" },
		filters: [{ fieldname: "customer", label: "Customer", type: "data" }],
	}
	const lead = { render: () => h("div", { "data-mode-tabs": "" }, "Pending") }
	app = createApp({ render: () => h(RunReportView, { config }, { lead: () => h(lead) }) }).use(createPinia())
	const root = document.createElement("div"); app.mount(root)
	await nextTick()
	const generated = root.querySelector("[data-report-generated]")
	expect(generated.parentElement).toBe(root.querySelector("[data-report-refresh]").parentElement)
	expect(generated.nextElementSibling.matches("[data-export]")).toBe(true)
	const leadRow = root.querySelector("[data-report-lead]")
	expect(leadRow.querySelector("[data-mode-tabs]")).not.toBeNull()
	expect(leadRow.querySelector("[data-applied-filters]")).not.toBeNull()
	expect(leadRow.parentElement.parentElement).toBe(generated.parentElement.parentElement)
	expect(root.querySelectorAll("[data-applied-filters]")).toHaveLength(1)
	expect(root.textContent).not.toContain("select an item")
})

it("keeps the chips under the toolbar without a lead slot", async () => {
	values = ref({ customer: "A" })
	state = reactive({ status: "idle", result: null, requestId: null })
	reset = vi.fn()
	const config = { key: "test", manualRun: true, filters: [{ fieldname: "customer", label: "Customer", type: "data" }] }
	app = createApp(RunReportView, { config }).use(createPinia())
	const root = document.createElement("div"); app.mount(root)
	await nextTick()
	expect(root.querySelector("[data-report-lead]")).toBeNull()
	expect(root.querySelector("[data-applied-filters]")).not.toBeNull()
})

const SEND = { key: "send", icon: "whatsapp", label: "Send on WhatsApp", access: { policy: "send" } }
const PDF = { key: "pdf", icon: "download", label: "Download PDF", run: vi.fn() }

function mountReport(config) {
	values = ref({})
	state = reactive({ status: "idle", result: null, requestId: null })
	reset = vi.fn()
	app = createApp(RunReportView, { config: { key: "test", manualRun: true, filters: [], ...config } }).use(createPinia())
	const root = document.createElement("div"); app.mount(root)
	return { root, view: app._instance.setupState }
}

it("turns allowed row actions into a menu, or one plain action when only one is allowed", async () => {
	const { view } = mountReport({ rowActions: [SEND, PDF] })
	expect(view.rowAction).toEqual({ icon: "more", label: "Actions", items: [SEND, PDF] })
	app.unmount()
	allowed = (item) => !item.access
	expect(mountReport({ rowActions: [SEND, PDF] }).view.rowAction).toBe(PDF)
})

it("runs a row action, or opens its dialog with the row", async () => {
	const dialog = { props: ["row", "open"], setup: (props) => ({ opened: props.row.customer }), template: '<div data-action-dialog>{{ opened }}</div>' }
	const { root, view } = mountReport({ rowActions: [{ ...SEND, dialog: async () => dialog }, PDF] })
	view.onRowAction({ customer: "C1" }, PDF)
	expect(PDF.run).toHaveBeenCalledWith({ customer: "C1" })
	view.onRowAction({ customer: "C2" }, view.rowAction.items[0])
	await new Promise((resolve) => setTimeout(resolve))
	await nextTick()
	expect(root.querySelector("[data-action-dialog]").textContent).toBe("C2")
	view.onRowAction({ customer: "C3" }, view.rowAction.items[0])
	await nextTick()
	expect(root.querySelector("[data-action-dialog]").textContent).toBe("C3")
})

it("offers row selection and its bar only when the selection is allowed", async () => {
	const bar = { props: ["keys"], emits: ["clear", "select-all"], template: '<div data-selection-bar>{{ keys.length }}</div>' }
	const selection = { key: (row) => row.customer, access: { policy: "send" }, bar: async () => bar }
	allowed = (item) => !item.access
	expect(mountReport({ selection }).view.selection).toBe(null)
	app.unmount()
	allowed = () => true
	const { root, view } = mountReport({ selection })
	expect(view.selection).toBe(selection)
	expect(root.querySelector("[data-selection-bar]")).toBeNull()
	view.toggle("C1")
	await new Promise((resolve) => setTimeout(resolve))
	await nextTick()
	expect(root.querySelector("[data-selection-bar]").textContent).toBe("1")
	view.openRow({ customer: undefined, _k: "subtotal" })
	expect(view.selected).toEqual(["C1"])
})

it("tells the table whether none, some or all customers are selected, and selects all from the header", async () => {
	engineRows = [{ customer: "C1" }, { customer: "C2" }, { customer: undefined, _k: "subtotal" }]
	const selection = { key: (row) => row.customer, access: { policy: "send" } }
	const { view } = mountReport({ selection })
	expect(view.selectionState).toBe("none")
	await view.onSelectAll(true)
	expect([view.selected, view.selectionState]).toEqual([["C1", "C2"], "all"])
	view.toggle("C2")
	expect(view.selectionState).toBe("some")
	await view.onSelectAll(false)
	expect([view.selected, view.selectionState]).toEqual([[], "none"])
})
