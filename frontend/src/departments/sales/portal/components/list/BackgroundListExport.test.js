// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick, reactive } from "vue"
import { createPinia } from "pinia"
import BackgroundListExport from "./BackgroundListExport.vue"
let loaded, run, start, reportState
vi.mock("@/components/report/useReportRun", () => ({ useReportRun: (_report, loadResult) => { loaded = loadResult; return { run, state: reportState } } }))
vi.mock("@/components/report/export", async (original) => ({ ...await original(), useReportExport: () => ({ start, state: { status: "idle" } }) }))
let app
afterEach(() => app?.unmount())
it("queues every matching order with filters, then exports server rows without downloading chunks", async () => {
	reportState = reactive({ status: "idle" }); run = vi.fn(); start = vi.fn()
	const filters = { tab: "pending", list_filters: '[["customer","=","CUST-A"]]', order_by: "modified desc", search: "Town" }
	app = createApp(BackgroundListExport, { report: "order-list-export", filters, formats: ["xlsx", "pdf"] }).use(createPinia())
	const root = document.createElement("div"); app.mount(root)
	root.querySelector("button").click()
	expect(run).toHaveBeenCalledWith(filters, { force: true })
	await loaded({ request_id: "RUN-ALL", row_count: 450, export_formats: ["xlsx", "pdf"] })
	expect(start).toHaveBeenCalledWith({ requestId: "RUN-ALL", fileFormat: "xlsx", isGrouped: false })
	reportState.status = "queued"; await nextTick()
	expect(root.querySelector("button").disabled).toBe(true)
	expect(root.textContent).toContain("Preparing all matching rows")
})
