// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp } from "vue"
import { createPinia } from "pinia"
import OrderDashboard from "./OrderDashboard.vue"

const { run } = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock("@/components/report/useReportRun", () => ({ useReportRun: () => ({ state: { status: "failed", error: { message: "Report unavailable" } }, run }), createPageLoader: vi.fn() }))
vi.mock("@/permissions", () => ({ canRunReport: () => false }))
vi.mock("@/components/list/ListFilters.vue", () => ({ default: { template: "<div />" } }))
vi.mock("./OrderFlowChart.vue", () => ({ default: { template: "<div />" } }))
let app
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })
it("shows unavailable card values when the report fails", () => {
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(OrderDashboard, { config: { key: "order-dashboard", filters: [] } })
	app.use(createPinia())
	app.mount(root)

	expect(run).toHaveBeenCalledWith({ include_categorisation: 0 }, { force: true })
	expect(root.querySelector("[data-dashboard-error]").textContent).toBe("Report unavailable")
	for (const card of root.querySelectorAll("[data-dashboard-card]")) expect(card.textContent).toContain("Unavailable")
})
