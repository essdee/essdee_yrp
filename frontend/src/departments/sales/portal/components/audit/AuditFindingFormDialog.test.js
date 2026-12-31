// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { saveFinding, searchFindingStaff } from "@/api/audit"
import AuditFindingFormDialog from "./AuditFindingFormDialog.vue"

vi.mock("@/api/audit", () => ({ saveFinding: vi.fn(), searchFindingStaff: vi.fn() }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { setup: (_, { slots }) => () => h("section", [slots.default?.(), slots.actions?.()]) } }))
const fieldMock = vi.hoisted(() => async () => {
	const { h } = await import("vue")
	return { default: { props: ["modelValue"], emits: ["update:modelValue"], setup: (props, { emit }) => () => h("input", { value: props.modelValue, onInput: (event) => emit("update:modelValue", event.target.value) }) } }
})
vi.mock("@/components/ui/DateInput.vue", fieldMock)
/** The responsible users picker: picks two YRP Staff users with the finding staff search. */
vi.mock("@/components/ui/MultiLinkInput.vue", () => ({
	default: { props: ["modelValue", "search"], emits: ["update:modelValue"], setup: (props, { emit }) => () => h("button", { type: "button", "data-pick": "", onClick: () => emit("update:modelValue", [...props.modelValue, "ravi@x.in", "meena@x.in"]), "data-search": props.search === searchFindingStaff ? "staff" : "" }) },
}))

let app, container
const flush = async () => {
	for (let index = 0; index < 4; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)
const set = async (selector, value, event = "input") => {
	const input = $(selector)
	input.value = value
	input.dispatchEvent(new Event(event))
	await nextTick()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Finding form", () => {
	it("needs a key observation, risk and due date, then saves the finding of the process audit", async () => {
		const onSaved = vi.fn()
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(AuditFindingFormDialog, { processAudit: "PA-0001", nextSno: 4, onSaved })
		app.mount(container)
		await flush()
		expect($("[data-finding-sno]").value).toBe("4")
		expect($("[data-finding-status]").value).toBe("Open")
		const save = $("[data-finding-save]")
		expect(save.disabled).toBe(true)
		await set("[data-finding-key-observation]", " PO approvals skipped ")
		await set("[data-finding-risk]", "Critical", "change")
		await set("[data-finding-due-date]", "2026-12-15")
		await set("[data-finding-revenue]", "2.5")
		expect($("[data-pick]").dataset.search).toBe("staff")
		$("[data-pick]").click()
		await nextTick()
		expect(save.disabled).toBe(false)
		saveFinding.mockResolvedValue({ name: "F-4" })
		save.click()
		await flush()
		expect(saveFinding).toHaveBeenCalledWith(
			"PA-0001",
			expect.objectContaining({ key_observation: "PO approvals skipped", risk: "Critical", due_date: "2026-12-15", revenue_impact: 2.5, status: "Open", responsible_users: ["ravi@x.in", "meena@x.in"] }),
			undefined,
		)
		expect(onSaved).toHaveBeenCalledWith({ name: "F-4" })
	})
})
