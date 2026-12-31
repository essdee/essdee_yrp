// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { createProcessAudit } from "@/api/audit"
import ProcessAuditCreateDialog from "./ProcessAuditCreateDialog.vue"

const replace = vi.fn()
vi.mock("@/api/audit", () => ({ createProcessAudit: vi.fn() }))
vi.mock("vue-router", () => ({ useRouter: () => ({ replace }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { setup: (_, { slots }) => () => h("section", [slots.default?.(), slots.actions?.()]) } }))
const fieldMock = vi.hoisted(() => async () => {
	const { h } = await import("vue")
	return { default: { props: ["modelValue", "filters"], emits: ["update:modelValue"], setup: (props, { emit }) => () => h("input", { value: props.modelValue, "data-filters": JSON.stringify(props.filters ?? null), onInput: (event) => emit("update:modelValue", event.target.value) }) } }
})
vi.mock("@/components/ui/LinkInput.vue", fieldMock)
vi.mock("@/components/ui/DateInput.vue", fieldMock)

let app, container
const flush = async () => {
	for (let index = 0; index < 4; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)
const type = async (selector, value) => {
	const input = $(selector)
	input.value = value
	input.dispatchEvent(new Event("input"))
	await nextTick()
}

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ["Date"] })
	vi.setSystemTime(new Date(2026, 10, 26))
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(ProcessAuditCreateDialog).use(createPinia())
	app.mount(container)
	await flush()
})
afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.useRealTimers()
	vi.clearAllMocks()
})

describe("Create Process Audit", () => {
	it("defaults to this month, offers active processes only and needs a process and a department", async () => {
		expect([$("[data-process-audit-from]").value, $("[data-process-audit-to]").value]).toEqual(["2026-11-01", "2026-11-30"])
		expect($("[data-process-audit-process]").dataset.filters).toBe(JSON.stringify({ is_active: 1 }))
		const submit = $("[data-process-audit-create-submit]")
		expect(submit.disabled).toBe(true)
		await type("[data-process-audit-process]", "Purchase")
		await type("[data-process-audit-department]", "Accounts")
		expect(submit.disabled).toBe(false)
		await type("[data-process-audit-to]", "2026-10-01")
		expect(submit.disabled).toBe(true)
	})

	it("posts the process, department and period, then opens the new audit", async () => {
		createProcessAudit.mockResolvedValue({ name: "PA-0001" })
		await type("[data-process-audit-process]", "Purchase")
		await type("[data-process-audit-department]", "Accounts")
		$("[data-process-audit-create-submit]").click()
		await flush()
		expect(createProcessAudit).toHaveBeenCalledWith({ process: "Purchase", department: "Accounts", from_date: "2026-11-01", to_date: "2026-11-30" })
		expect(replace).toHaveBeenCalledWith({ name: "process-audits-detail", params: { name: "PA-0001" }, query: { tab: "process" } })
	})

	it("shows the server's refusal", async () => {
		createProcessAudit.mockRejectedValue(new Error("Process Purchase is not active."))
		await type("[data-process-audit-process]", "Purchase")
		await type("[data-process-audit-department]", "Accounts")
		$("[data-process-audit-create-submit]").click()
		await flush()
		expect($("[data-process-audit-create-error]").textContent).toBe("Process Purchase is not active.")
		expect(replace).not.toHaveBeenCalled()
	})
})
