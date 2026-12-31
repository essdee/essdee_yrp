// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { searchAuditStaff, setLocationStaff } from "@/api/audit"
import AuditStaffPickerDialog from "./AuditStaffPickerDialog.vue"

vi.mock("@/api/audit", () => ({ searchAuditStaff: vi.fn(), setLocationStaff: vi.fn() }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { setup: (_, { slots }) => () => h("section", [slots.default?.(), slots.actions?.()]) } }))
Element.prototype.scrollIntoView = vi.fn()

const STAFF = [
	{ value: "anu@x.in", label: "Anu", description: "anu@x.in" },
	{ value: "chitra@x.in", label: "Chitra", description: "chitra@x.in" },
]
let app, container
const flush = async () => {
	await new Promise((resolve) => setTimeout(resolve, 20))
	await nextTick()
}
const chips = () => [...container.querySelectorAll("[data-multi-chip]")].map((chip) => chip.textContent.trim())

async function render(onSaved = () => {}) {
	searchAuditStaff.mockResolvedValue(STAFF)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp({ render: () => h(AuditStaffPickerDialog, { audit: "IA-2026-11", supplier: "SUP-1", supplierName: "Tiruppur Unit", assignees: [{ user: "bala@x.in", full_name: "Bala" }], onSaved }) })
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	document.body.innerHTML = ""
	vi.clearAllMocks()
})

describe("Assign Staff picker", () => {
	it("prefills the current assignees without loading every staff user", async () => {
		await render()
		expect(chips()).toEqual(["bala@x.in"])
		expect(searchAuditStaff).not.toHaveBeenCalled()
	})

	it("searches YRP Staff as the user types and shows full name with the user id", async () => {
		await render()
		const input = container.querySelector("[data-audit-staff-picker] input")
		input.focus()
		await flush()
		expect(searchAuditStaff).toHaveBeenCalledWith("", expect.anything())
		const options = [...document.querySelectorAll('[role="option"]')]
		expect(options.map((option) => [...option.querySelectorAll("span span")].map((line) => line.textContent.trim()))).toEqual([["Anu", "anu@x.in"], ["Chitra", "chitra@x.in"]])
	})

	it("saves the picked users as the location's assignees", async () => {
		const saved = { name: "IA-2026-11", status: "Staff Assigned", locations: [] }
		setLocationStaff.mockResolvedValue(saved)
		const onSaved = vi.fn()
		await render(onSaved)
		container.querySelector("[data-audit-staff-picker] input").focus()
		await flush()
		;[...document.querySelectorAll('[role="option"]')].find((option) => option.textContent.includes("Anu")).click()
		await flush()
		container.querySelector('[aria-label="Remove bala@x.in"]').click()
		await flush()
		expect(chips()).toEqual(["anu@x.in"])
		container.querySelector("[data-audit-staff-save]").click()
		await flush()
		expect(setLocationStaff).toHaveBeenCalledWith("IA-2026-11", "SUP-1", ["anu@x.in"])
		expect(onSaved).toHaveBeenCalledWith(saved)
	})
})
