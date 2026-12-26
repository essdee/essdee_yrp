// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick, reactive } from "vue"
import { createPinia } from "pinia"
import RetailerPointsView from "./RetailerPointsView.vue"

const query = vi.hoisted(() => vi.fn())
const run = vi.hoisted(() => vi.fn())
vi.mock("vue-router", () => ({
	useRoute: () => ({ query: { customer: "Stale URL Customer", view: "transactions" } }),
	useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock("../report/useReportQuery", () => ({ useReportQuery: query }))
vi.mock("../report/useReportRun", () => ({
	useReportRun: () => ({
		state: reactive({ status: "idle", result: null, requestId: null }),
		reset: vi.fn(), run, cancel: vi.fn(),
	}),
}))
vi.mock("../report/engine/client", () => ({
	createEngineClient: () => ({ terminate: vi.fn(), rows: vi.fn(), view: vi.fn() }),
}))
vi.mock("../report/ReportTable.vue", () => ({ default: { render: () => null } }))
vi.mock("../report/ReportExportActions.vue", () => ({ default: { render: () => null } }))
vi.mock("../list/ListFilters.vue", () => ({ default: { render: () => null } }))
vi.mock("./RetailerRequestsDialog.vue", () => ({ default: { render: () => null } }))
vi.mock("@/permissions", () => ({ canAccessItem: () => true }))

let app
afterEach(() => { app?.unmount(); vi.clearAllMocks() })

it("keeps filters during request drilldown and resets them on a fresh page mount", async () => {
	const config = {
		key: "retailer-points",
		filters: [
			{ fieldname: "customer", type: "data" },
			{ fieldname: "view", type: "select", options: ["summary", "transactions"], default: "summary" },
		],
	}
	const mount = () => {
		app = createApp(RetailerPointsView, { config }).use(createPinia())
		app.mount(document.createElement("div"))
		return app._instance.subTree.children[0].component
	}
	const report = mount()
	await nextTick()
	expect(query).not.toHaveBeenCalled()
	expect(run).toHaveBeenLastCalledWith({ view: "summary" }, {})
	await report.setupState.setFilters({ customer: "Selected Customer", view: "transactions" })
	await nextTick()
	expect(run).toHaveBeenLastCalledWith({ customer: "Selected Customer", view: "transactions" }, {})
	app._instance.setupState.openRequests({ request_ids: "request-one,request-two" })
	await nextTick()
	expect(report.setupState.values.customer).toBe("Selected Customer")
	app.unmount()
	run.mockClear()
	mount()
	await nextTick()
	expect(run).toHaveBeenLastCalledWith({ view: "summary" }, {})
})
