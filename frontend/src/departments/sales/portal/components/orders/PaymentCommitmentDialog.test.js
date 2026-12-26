// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import { createMemoryHistory, createRouter } from "vue-router"
import PaymentCommitmentDialog from "./PaymentCommitmentDialog.vue"

const isDesktop = ref(true)
vi.mock("@/composables/useMediaQuery", () => ({ useMediaQuery: () => isDesktop }))
vi.mock("@/permissions", () => ({ can: () => false, canAccessItem: () => true, hasPermission: () => false }))
vi.mock("@/realtime/socket", () => ({ acquireSocket: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn() }), releaseSocket: vi.fn() }))
vi.mock("@/api/orders", async (original) => ({ ...(await original()), getOrder: vi.fn(() => new Promise(() => {})) }))

const COMMITMENT = {
	name: "APC-0001", customer: "CUST-1", customer_name: "Atal Marketing", sales_partner: "ATAL MARKETING (UP EAST)",
	commitment_date: "2026-08-27", commitment_amount: 100000, processed_amount: 200000, outstanding_on_commitment: 50000,
	commitment_status: "Fulfilled", order: "ORD-057736", creation: "2026-08-25 15:37:22",
	payment_entries: [
		{ payment_entry: "PE-1", posting_date: "2026-08-26", amount: 150000 },
		{ payment_entry: "PE-2", posting_date: "2026-08-27", amount: 50000 },
	],
}
let app

afterEach(() => { app?.unmount(); document.body.innerHTML = ""; isDesktop.value = true })

async function mountDialog(commitment) {
	const selected = ref(commitment)
	const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: { render: () => null } }] })
	app = createApp({ render: () => h(PaymentCommitmentDialog, { commitment: selected.value, "onUpdate:commitment": (value) => (selected.value = value) }) })
	app.use(createPinia()).use(router).mount(document.createElement("div"))
	for (let step = 0; step < 6; step++) await nextTick()
	return selected
}

it("shows the status badge, customer tooltip, linked order and the payment entry table with a total", async () => {
	await mountDialog(COMMITMENT)
	const dialog = document.querySelector("[data-payment-commitment]")

	expect(dialog.querySelector("[data-indicator='green']").textContent).toBe("Fulfilled")
	expect(dialog.querySelector("[data-field-grid] [data-customer-name]").textContent).toContain("Atal Marketing")
	expect(dialog.querySelector("[data-commitment-orders] button").textContent).toBe("ORD-057736")

	const table = dialog.querySelector("[data-commitment-entries] table")
	expect([...table.querySelectorAll("thead th")].map((cell) => cell.textContent.trim())).toEqual(["S.No", "Payment Entry", "Posting Date", "Amount"])
	expect(table.querySelectorAll("tbody tr")).toHaveLength(2)
	expect(table.querySelector("tbody tr td:last-child").className).toContain("text-right")
	const footer = table.querySelector("[data-list-totals]").textContent
	expect(footer).toContain("Total")
	expect(footer).toContain("2,00,000.00")
})

it("drops S.No on a phone so the amount column and total fit the 354px sheet", async () => {
	isDesktop.value = false
	await mountDialog(COMMITMENT)
	const table = document.querySelector("[data-commitment-entries] table")

	expect([...table.querySelectorAll("thead th")].map((cell) => cell.textContent.trim())).toEqual(["Payment Entry", "Posting Date", "Amount"])
	const widths = [...table.querySelectorAll("col")].map((col) => parseFloat(col.style.width))
	expect(widths.reduce((sum, width) => sum + width, 0)).toBeLessThanOrEqual(354)
	expect(table.querySelector("[data-list-totals]").textContent).toContain("2,00,000.00")
})

it("shows an empty message without a total when there are no payment entries", async () => {
	await mountDialog({ ...COMMITMENT, order: "", payment_entries: [] })
	const dialog = document.querySelector("[data-payment-commitment]")

	expect(dialog.querySelector("[data-commitment-orders]")).toBeNull()
	expect(dialog.querySelector("[data-list-empty]").textContent).toContain("No payment entries yet.")
	expect(dialog.querySelector("[data-list-totals]")).toBeNull()
})

it("clears the commitment when the dialog closes", async () => {
	const selected = await mountDialog(COMMITMENT)
	document.querySelector("[aria-label='Close']").click()
	await nextTick()
	expect(selected.value).toBeNull()
})

it("opens the linked order above the commitment dialog", async () => {
	await mountDialog(COMMITMENT)
	document.querySelector("[data-commitment-orders] button").click()
	for (let step = 0; step < 6; step++) await nextTick()

	const layers = [...document.querySelectorAll("[role='dialog']")].map((dialog) => Number(dialog.style.zIndex))
	expect(layers).toHaveLength(2)
	expect(layers[1]).toBeGreaterThan(layers[0])
})
