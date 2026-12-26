// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { getCommissionVouchers, getCommissionVouchersCount } from "@/api/agent"
import { VOUCHER_LISTS } from "./commission-statement"
import VoucherList from "./VoucherList.vue"

vi.mock("@/api/agent", () => ({ getCommissionVouchers: vi.fn(), getCommissionVouchersCount: vi.fn() }))

const journals = VOUCHER_LISTS.find((list) => list.key === "journals")
const statement = { name: "CS-00001", customers: [{ customer: "C1", customer_name: "Customer One" }] }
const voucher = (number, customer = "C1") => ({ voucher_type: "Journal Entry", voucher_no: `JV-${number}`, posting_date: "2031-08-20", customer, accounts: "Scheme", grand_total: -100, amount: -100, url: `/desk/journal-entry/JV-${number}` })

let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}

async function render() {
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(VoucherList, { statement, list: journals })
	app.mount(container)
	await flush()
}

const more = () => Array.from(container.querySelectorAll("button")).find((item) => item.textContent.includes("Show more"))

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("VoucherList", () => {
	it("shows a page of its voucher type with the count, customer names and Desk links", async () => {
		getCommissionVouchers.mockResolvedValue([voucher(1), voucher(2, "C9")])
		getCommissionVouchersCount.mockResolvedValue(2)
		await render()
		expect(getCommissionVouchers).toHaveBeenCalledWith("CS-00001", "Journal Entry", 0)
		expect(container.querySelector("h3").textContent).toBe("Journal Entries (2)")
		expect(container.textContent).toContain("Customer One")
		expect(container.textContent).toContain("C9")
		expect(container.querySelector("a[href='/desk/journal-entry/JV-1']")).toBeTruthy()
		expect(more()).toBeUndefined()
	})

	it("loads the next page on Show more and counts only once", async () => {
		getCommissionVouchers.mockResolvedValueOnce([voucher(1)]).mockResolvedValueOnce([voucher(2)])
		getCommissionVouchersCount.mockResolvedValue(2)
		await render()
		expect(more().textContent).toContain("1 of 2")
		more().click()
		await flush()
		expect(getCommissionVouchers).toHaveBeenLastCalledWith("CS-00001", "Journal Entry", 1)
		expect(getCommissionVouchersCount).toHaveBeenCalledTimes(1)
		expect(container.querySelectorAll("a[href^='/desk/journal-entry/']")).toHaveLength(2)
		expect(more()).toBeUndefined()
	})

	it("shows the empty text when nothing is counted", async () => {
		getCommissionVouchers.mockResolvedValue([])
		getCommissionVouchersCount.mockResolvedValue(0)
		await render()
		expect(container.textContent).toContain(journals.emptyText)
	})
})
