// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import { paymentCommitmentsApi } from "@/api/orders"
import { ordersWorkspace } from "@/config/workspaces/orders"
import PaymentCommitmentList from "./PaymentCommitmentList.vue"

vi.mock("@/permissions", () => ({ canAccessItem: () => true, hasPermission: () => false }))
vi.mock("@/composables/useMediaQuery", () => ({ useMediaQuery: () => ref(true) }))
vi.mock("@/api/orders", async (original) => ({ ...(await original()), paymentCommitmentsApi: { api: vi.fn(), count: vi.fn() } }))
const runReport = vi.fn()
vi.mock("@/components/report/useReportRun", () => ({ useReportRun: (report) => ({ run: (...args) => runReport(report, ...args), state: { status: "idle" } }) }))
vi.mock("@/components/report/export", async (original) => ({ ...await original(), useReportExport: () => ({ start: vi.fn(), state: { status: "idle" } }) }))
let app

afterEach(() => { app?.unmount(); vi.clearAllMocks(); vi.useRealTimers() })

async function mountList() {
	const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/orders", name: "orders", component: PaymentCommitmentList, meta: { workspace: ordersWorkspace } }] })
	await router.push("/orders?tab=payment_commitment")
	const root = document.createElement("div")
	app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
	app.mount(root)
	await settle()
	return { root, router }
}

async function settle() {
	for (let step = 0; step < 6; step++) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

it("loads the component tab through its list metadata and opens payment details without leaving Orders", async () => {
	paymentCommitmentsApi.api.mockResolvedValue([{ name: "COM-1", customer: "Local Customer", commitment_amount: 500, processed_amount: 100, commitment_status: "Partial", payment_entries: [{ payment_entry: "PAY-1", posting_date: "2026-10-12", amount: 100 }] }])
	paymentCommitmentsApi.count.mockResolvedValue(1)
	const { root, router } = await mountList()
	expect(paymentCommitmentsApi.api).toHaveBeenCalledOnce()
	expect(paymentCommitmentsApi.api.mock.calls[0][0]).toMatchObject({ start: 0, page_length: 200 })
	expect(root.textContent).toContain("Local Customer")
	root.querySelector("tbody tr").click()
	for (let step = 0; step < 6; step++) await nextTick()
	expect(document.body.textContent).toContain("PAY-1")
	expect(router.currentRoute.value.query.tab).toBe("payment_commitment")
})

it("pages through the server with the total count and searches every page on the server", async () => {
	const page = Array.from({ length: 200 }, (_row, index) => ({ name: `COM-${index}`, customer: `Customer ${index}` }))
	paymentCommitmentsApi.api.mockResolvedValue(page)
	paymentCommitmentsApi.count.mockResolvedValue(450)
	const { root } = await mountList()
	expect(paymentCommitmentsApi.count.mock.calls[0][0]).toMatchObject({ search: "" })
	expect(root.querySelector("[data-list-count]").textContent).toContain("450")

	root.querySelector("[aria-label='Next page']").click()
	await settle()
	expect(paymentCommitmentsApi.api.mock.calls[1][0]).toMatchObject({ start: 200, page_length: 200 })
	expect(paymentCommitmentsApi.count).toHaveBeenCalledOnce()

	const input = root.querySelector("input[type=search]")
	input.value = "Tiruppur"
	input.dispatchEvent(new Event("input"))
	await new Promise((resolve) => setTimeout(resolve, 450))
	await settle()
	expect(paymentCommitmentsApi.api.mock.calls.at(-1)[0]).toMatchObject({ search: "Tiruppur", start: 0, page_length: 200 })
	expect(paymentCommitmentsApi.count.mock.calls.at(-1)[0]).toMatchObject({ search: "Tiruppur" })
})

it("exports every matching commitment through the background report, not only the loaded page", async () => {
	paymentCommitmentsApi.api.mockResolvedValue([{ name: "COM-1", customer: "Local Customer" }])
	paymentCommitmentsApi.count.mockResolvedValue(450)
	const { root } = await mountList()
	const input = root.querySelector("input[type=search]")
	input.value = "Tiruppur"
	input.dispatchEvent(new Event("input"))
	await new Promise((resolve) => setTimeout(resolve, 450))
	await settle()
	root.querySelector("[data-background-list-export] button").click()
	expect(runReport).toHaveBeenCalledWith("payment-commitment-export", expect.objectContaining({ tab: "all", search: "Tiruppur" }), { force: true })
})
