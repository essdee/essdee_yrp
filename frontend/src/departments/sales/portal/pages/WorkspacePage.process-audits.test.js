// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createPinia } from "pinia"
import { createApp, h, nextTick, ref } from "vue"
import { createMemoryHistory, createRouter, RouterView } from "vue-router"
import { processAuditsApi } from "@/api/audit"
import { getDetailRoutes, workspaces } from "@/config/workspaces"
import WorkspacePage from "./WorkspacePage.vue"

vi.mock("@/api/audit", async (importOriginal) => ({
	...(await importOriginal()),
	processAuditsApi: { api: vi.fn(), count: vi.fn() },
}))
vi.mock("@/permissions", async (importOriginal) => ({ ...(await importOriginal()), canAccessItem: () => true }))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
vi.mock("@/composables/useMediaQuery", () => ({ useMediaQuery: () => ref(true) }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: () => {} }))
vi.mock("@/components/audit/ProcessAuditDashboard.vue", () => ({ __esModule: true, default: { render: () => h("div", { "data-dashboard-stub": "" }) } }))
vi.mock("@/components/audit/InventoryAuditDashboard.vue", () => ({ __esModule: true, default: { render: () => h("div", { "data-inventory-dashboard-stub": "" }) } }))
vi.mock("@/components/audit/ProcessAuditDetailDialog.vue", async () => {
	const { useRoute } = await import("vue-router")
	return { __esModule: true, default: { setup: () => { const route = useRoute(); return () => h("div", { "data-detail-stub": route.params.name }) } } }
})

const audit = workspaces.find((workspace) => workspace.key === "audit")
let app, root
const flush = async () => {
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}
afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
	vi.clearAllMocks()
})

async function mount(query) {
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [{ path: "/audit", name: "audit", component: WorkspacePage, meta: { workspace: audit }, children: [...audit.routes, ...getDetailRoutes(audit)] }],
	})
	await router.push({ name: "audit", query })
	root = document.createElement("div")
	document.body.append(root)
	app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
	app.mount(root)
	await flush()
	return router
}

it("shows the IAD dashboard on the Dashboard tab, after the inventory dashboard", async () => {
	await mount({ tab: "dashboard" })
	const sections = () => [...root.querySelectorAll("[data-inventory-dashboard-stub], [data-dashboard-stub]")].map((section) => Object.keys(section.dataset)[0])
	await vi.waitFor(() => expect(sections()).toEqual(["inventoryDashboardStub", "dashboardStub"]))
	expect(processAuditsApi.api).not.toHaveBeenCalled()
})

it("loads the process audits without the dashboard and opens a row as its detail dialog", async () => {
	processAuditsApi.api.mockResolvedValue([{ name: "PA-1", process: "Purchase", department: "Accounts", from_date: "2026-11-01", to_date: "2026-11-30", status: "Open", findings_count: 2 }])
	processAuditsApi.count.mockResolvedValue(1)
	const router = await mount({ tab: "process" })
	expect(root.querySelector("[data-dashboard-stub]")).toBeNull()
	expect(processAuditsApi.api).toHaveBeenCalled()
	const row = root.querySelector("tbody tr")
	expect(row.textContent).toContain("Purchase")
	row.click()
	await flush()
	expect(router.currentRoute.value.path).toBe("/audit/process/PA-1")
	expect(root.querySelector("[data-detail-stub]").dataset.detailStub).toBe("PA-1")
})

it("passes a status filter in the URL to the server", async () => {
	processAuditsApi.api.mockResolvedValue([])
	processAuditsApi.count.mockResolvedValue(0)
	await mount({ tab: "process", status: "Closed" })
	expect(JSON.stringify(processAuditsApi.api.mock.lastCall[0].filters)).toContain('"status","=","Closed"')
})
