// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { approveCommissionStatement, deleteCommissionStatement, getCommissionStatement } from "@/api/agent"
import CommissionStatementPage from "./CommissionStatementPage.vue"

vi.mock("@/api/agent", () => ({
	getCommissionStatement: vi.fn(),
	recalculateCommissionStatement: vi.fn(),
	approveCommissionStatement: vi.fn(),
	cancelCommissionStatement: vi.fn(),
	deleteCommissionStatement: vi.fn(),
	allocateCommissionStatement: vi.fn(),
	linkCommissionInvoices: vi.fn(),
	unlinkCommissionInvoice: vi.fn(),
	getCommissionLinkableInvoices: vi.fn(),
	getCommissionVouchers: vi.fn(),
	getCommissionVouchersCount: vi.fn(),
	getCommissionStatementPrintUrl: (name) => `/print/${name}`,
	getCommissionStatementFileUrl: (name) => `/file/${name}`,
}))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
const push = vi.fn()
vi.mock("vue-router", () => ({ useRoute: () => ({ params: { name: "CS-00001" } }), useRouter: () => ({ push }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open ? h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()]) : null) },
}))
const live = vi.hoisted(() => ({}))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => (live[doctype] = onChange) }))

const NONE = { can_calculate: false, can_allocate: false, can_link: false, can_delete: false, can_approve: false, can_cancel: false }

function statement(overrides = {}) {
	return {
		name: "CS-00001",
		sales_partners: [{ sales_partner: "P1", partner_name: "Partner One" }],
		partner_names: "P1",
		from_date: "2031-07-01",
		to_date: "2031-09-30",
		status: "Draft",
		settlement_status: "Unsettled",
		calculated_on: "2031-10-01 10:00:00",
		calculation_error: null,
		invoice_total: 105000,
		return_total: 0,
		tax_amount: 5000,
		journal_credit: 0,
		journal_debit: 0,
		excluded_amount: 0,
		actual_sale: 100000,
		total_commission: 5000,
		allocated_amount: 5000,
		unallocated_amount: 0,
		settled_amount: 0,
		agents: [{ supplier: "S1", supplier_name: "Agent One", actual_sale: 100000, calculated_amount: 5000, allocated_amount: 5000, settled_amount: 0 }],
		customers: [{ customer: "C1", customer_name: "Customer One", sales_partner: "P1", supplier: "S1", supplier_name: "Agent One", actual_sale: 100000, commission_rate: 5, commission_amount: 5000 }],
		invoices: [],
		is_calculating: false,
		is_stalled: false,
		permissions: { ...NONE, can_calculate: true, can_allocate: true, can_delete: true, can_approve: true },
		modified: "2031-10-01 10:00:00.000001",
		...overrides,
	}
}

let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const buttons = () => Array.from(container.querySelectorAll("header button, header a")).map((item) => item.textContent.trim()).filter(Boolean)
const button = (label) => Array.from(container.querySelectorAll("button")).find((item) => item.textContent.trim() === label)

async function render(reply = statement()) {
	getCommissionStatement.mockResolvedValue(reply)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(CommissionStatementPage).use(createPinia())
	app.mount(container)
	await flush()
}

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] }))

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
	vi.useRealTimers()
})

describe("Commission statement page", () => {
	it("shows the statement and only the actions its permissions allow", async () => {
		await render()
		expect(getCommissionStatement).toHaveBeenCalledWith("CS-00001")
		expect(container.querySelector("[data-section=customers]").textContent).toContain("Customer One")
		expect(buttons()).toEqual(["Print", "Excel", "Delete", "Recalculate", "Approve"])
		app.unmount()
		container.remove()
		await render(statement({ status: "Approved", permissions: { ...NONE, can_link: true, can_cancel: true } }))
		expect(buttons()).toEqual(["Print", "Excel", "Cancel Statement"])
		expect(button("Link Purchase Invoice")).toBeTruthy()
	})

	it("waits for the Socket.IO update while calculating and never polls", async () => {
		await render(statement({ is_calculating: true, calculated_on: null, permissions: NONE }))
		expect(container.querySelector("[data-commission-calculating]")).toBeTruthy()
		expect(vi.getTimerCount()).toBe(0)
		getCommissionStatement.mockResolvedValue(statement({ modified: "2031-10-01 10:05:00.000001" }))
		await live["EYP Commission Statement"]()
		await flush()
		expect(getCommissionStatement).toHaveBeenLastCalledWith("CS-00001", {})
		expect(container.querySelector("[data-commission-calculating]")).toBeNull()
		expect(container.querySelector("[data-section=working]")).toBeTruthy()
	})

	it("ignores an update older than what it shows", async () => {
		await render()
		getCommissionStatement.mockResolvedValue(statement({ modified: "2031-09-01 00:00:00", total_commission: 1 }))
		await live["EYP Commission Statement"]()
		await flush()
		expect(container.querySelector("[data-commission-tiles]").textContent).toContain("5,000.00")
	})

	it("asks in a dialog before approving and deleting", async () => {
		await render()
		approveCommissionStatement.mockResolvedValue(statement({ status: "Approved", permissions: NONE }))
		button("Approve").click()
		await flush()
		expect(container.querySelector("[data-confirm-message]").textContent).toContain("Approve this statement?")
		expect(approveCommissionStatement).not.toHaveBeenCalled()
		container.querySelector("[data-confirm]").click()
		await flush()
		expect(approveCommissionStatement).toHaveBeenCalledWith("CS-00001", "2031-10-01 10:00:00.000001")
		expect(buttons()).toEqual(["Print", "Excel"])
		app.unmount()
		container.remove()
		await render()
		deleteCommissionStatement.mockResolvedValue(undefined)
		button("Delete").click()
		await flush()
		button("Back").click()
		await flush()
		expect(deleteCommissionStatement).not.toHaveBeenCalled()
		button("Delete").click()
		await flush()
		container.querySelector("[data-confirm]").click()
		await flush()
		expect(deleteCommissionStatement).toHaveBeenCalledWith("CS-00001", "2031-10-01 10:00:00.000001")
		expect(push).toHaveBeenCalledWith({ name: "agent", query: { tab: "commission" } })
	})
})
