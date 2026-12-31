// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { createInventoryAudit, getCompanyLocations } from "@/api/audit"
import InventoryAuditCreateDialog from "./InventoryAuditCreateDialog.vue"

const replace = vi.fn()
vi.mock("@/api/audit", () => ({ createInventoryAudit: vi.fn(), getCompanyLocations: vi.fn() }))
vi.mock("vue-router", () => ({ useRoute: () => ({ name: "audit-inventory-new", params: {}, query: {}, meta: {} }), useRouter: () => ({ replace }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { setup: (_, { slots }) => () => h("section", [slots.default?.(), slots.actions?.()]) } }))

const LOCATIONS = [
	{ name: "SUP-1", supplier_name: "Tiruppur Unit" },
	{ name: "SUP-2", supplier_name: "Erode Godown" },
	{ name: "SUP-3", supplier_name: "Tiruppur Store" },
]
let app, container
const flush = async () => {
	for (let index = 0; index < 4; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)
const submit = () => $("[data-audit-create-submit]")
const check = async (supplier) => {
	const box = $(`[data-audit-location="${supplier}"] input`)
	box.checked = true
	box.dispatchEvent(new Event("change"))
	await nextTick()
}
const type = async (selector, value) => {
	const input = $(selector)
	input.value = value
	input.dispatchEvent(new Event("input"))
	await nextTick()
}

async function render() {
	getCompanyLocations.mockResolvedValue(LOCATIONS)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(InventoryAuditCreateDialog).use(createPinia())
	app.mount(container)
	await flush()
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] })
	vi.setSystemTime(new Date(2026, 10, 25))
	replace.mockReset()
	createInventoryAudit.mockReset()
})
afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.useRealTimers()
})

describe("Create Inventory Audit", () => {
	it("defaults to this month and year and needs at least one location", async () => {
		await render()
		expect($("[data-audit-month]").value).toBe("November")
		expect($("[data-audit-year]").value).toBe("2026")
		expect([...container.querySelectorAll("[data-audit-location]")].map((row) => row.textContent.trim())).toEqual(["Tiruppur Unit", "Erode Godown", "Tiruppur Store"])
		expect(submit().disabled).toBe(true)
		await check("SUP-2")
		expect($("[data-audit-selected-count]").textContent).toBe("1 of 3 selected")
		expect(submit().disabled).toBe(false)
		await type("[data-audit-year]", "")
		expect(submit().disabled).toBe(true)
	})

	it("searches by supplier name, selects all shown and none", async () => {
		await render()
		await type("[data-audit-location-search]", "tiruppur")
		expect([...container.querySelectorAll("[data-audit-location]")].map((row) => row.dataset.auditLocation)).toEqual(["SUP-1", "SUP-3"])
		$("[data-audit-select-all]").click()
		await nextTick()
		expect($("[data-audit-selected-count]").textContent).toBe("2 of 3 selected")
		$("[data-audit-select-none]").click()
		await nextTick()
		expect($("[data-audit-selected-count]").textContent).toBe("0 of 3 selected")
	})

	it("sends month, year and the supplier list, then opens the new audit", async () => {
		createInventoryAudit.mockResolvedValue({ name: "IA-2026-11" })
		await render()
		await check("SUP-3")
		await check("SUP-1")
		submit().click()
		await flush()
		expect(createInventoryAudit).toHaveBeenCalledWith({ month: "November", year: 2026, suppliers: ["SUP-1", "SUP-3"] })
		expect(replace).toHaveBeenCalledWith({ name: "inventory-audits-detail", params: { name: "IA-2026-11" }, query: { tab: "inventory" } })
	})

	it("shows the server's refusal of a second audit for the month", async () => {
		createInventoryAudit.mockRejectedValue(new Error("An inventory audit for November 2026 already exists."))
		await render()
		await check("SUP-1")
		submit().click()
		await flush()
		expect($("[data-audit-create-error]").textContent).toBe("An inventory audit for November 2026 already exists.")
		expect(replace).not.toHaveBeenCalled()
	})
})
