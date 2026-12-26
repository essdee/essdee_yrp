// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { createAuditProcess, getAuditLevel, getAuditLevels, getAuditProcesses, saveAuditLevel, saveAuditLevelQuestions } from "@/api/audit"
import AuditSettingsDialog from "./AuditSettingsDialog.vue"
import AuditLevelQuestionsDialog from "./AuditLevelQuestionsDialog.vue"

vi.mock("@/api/audit", () => ({ getAuditLevels: vi.fn(), getAuditLevel: vi.fn(), saveAuditLevel: vi.fn(), saveAuditLevelQuestions: vi.fn(), getAuditProcesses: vi.fn(), createAuditProcess: vi.fn() }))
const replace = vi.fn()
vi.mock("vue-router", () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))

const LEVELS = [
	{ name: "L1", level_no: 1, level_name: "Declared", description: "", is_active: 1, question_count: 3 },
	{ name: "L2", level_no: 2, level_name: "Located", description: "", is_active: 0, question_count: 2 },
]
const LEVEL = {
	name: "L1",
	level_no: 1,
	level_name: "Declared",
	description: "",
	is_active: 1,
	questions: [
		{ name: "q1", code: "1.1", question: "Monthly stock statement", description: "Verify it is signed", steps: "1. Check the signature.", complete_means: "Signed.", partial_means: "Late.", not_done_means: "Not given.", proof_mandatory: 0, is_active: 1, idx: 1 },
		{ name: "q2", question: "Stock report from ERP", description: "System or manual", proof_mandatory: 1, is_active: 1, idx: 2 },
	],
}
/** A question's form text, empty where not given. */
const form = (values) => ({ code: "", question: "", description: "", steps: "", complete_means: "", partial_means: "", not_done_means: "", ...values })
let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}

async function mount(component, props) {
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(component, props).use(createPinia())
	app.mount(container)
	await flush()
}

function type(selector, value, root = container) {
	const input = root.querySelector(`${selector} input, ${selector} textarea, input${selector}, textarea${selector}`)
	input.value = value
	input.dispatchEvent(new Event("input"))
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Audit settings", () => {
	it("lists the levels with number, name, active and question count", async () => {
		getAuditLevels.mockResolvedValue(LEVELS)
		await mount(AuditSettingsDialog)
		const rows = [...container.querySelectorAll("[data-audit-level-row]")]
		expect(rows.map((row) => row.textContent.replace(/\s+/g, " ").trim())).toEqual(["L1Declared3 questionsActive", "L2Located2 questionsInactive"])
		expect(getAuditProcesses).not.toHaveBeenCalled()
	})

	it("lists the processes on the Process tab and adds one", async () => {
		getAuditLevels.mockResolvedValue(LEVELS)
		getAuditProcesses.mockResolvedValue([
			{ name: "Purchase", process_name: "Purchase", description: "PO to GRN", is_active: 1 },
			{ name: "Sales", process_name: "Sales", description: "", is_active: 0 },
		])
		await mount(AuditSettingsDialog)
		container.querySelector("[data-audit-settings-tab=process]").click()
		await flush()
		const rows = [...container.querySelectorAll("[data-audit-process-row]")]
		expect(rows.map((row) => row.textContent.replace(/\s+/g, " ").trim())).toEqual(["PurchasePO to GRNActive", "SalesInactive"])
		container.querySelector("[data-audit-process-new]").click()
		await nextTick()
		type("[data-audit-process-name]", " Payroll ")
		type("[data-audit-process-description]", "Salary run")
		await nextTick()
		createAuditProcess.mockResolvedValue({ name: "Payroll", process_name: "Payroll", description: "Salary run", is_active: 1 })
		container.querySelector("[data-audit-process-save]").click()
		await flush()
		expect(createAuditProcess).toHaveBeenCalledWith({ process_name: "Payroll", description: "Salary run" })
		expect(getAuditProcesses).toHaveBeenCalledTimes(2)
		expect(container.querySelector("[data-audit-process-form]")).toBeNull()
	})

	it("creates a new level with the next level number", async () => {
		getAuditLevels.mockResolvedValue(LEVELS)
		await mount(AuditSettingsDialog)
		const button = container.querySelector("[data-audit-level-new]")
		expect([button.textContent.trim(), button.classList.contains("whitespace-nowrap")]).toEqual(["New", true])
		button.click()
		await nextTick()
		expect(container.querySelector("[data-audit-level-no]").value).toBe("3")
		type("[data-audit-level-name]", "  Reconciled ")
		type("[data-audit-level-description]", "Counts match")
		await nextTick()
		saveAuditLevel.mockResolvedValue({ ...LEVEL, name: "L3", level_no: 3, level_name: "Reconciled", questions: [] })
		container.querySelector("[data-audit-level-save]").click()
		await flush()
		expect(saveAuditLevel).toHaveBeenCalledWith({ name: null, level_no: 3, level_name: "Reconciled", description: "Counts match", is_active: true })
		expect(getAuditLevels).toHaveBeenCalledTimes(2)
		expect(container.querySelector("[data-audit-level-form]")).toBeNull()
	})

	it("edits a level and opens its questions", async () => {
		getAuditLevels.mockResolvedValue(LEVELS)
		getAuditLevel.mockResolvedValue(LEVEL)
		await mount(AuditSettingsDialog)
		container.querySelector("[data-audit-level-row=L2] [data-audit-level-edit]").click()
		await nextTick()
		expect(container.querySelector("[data-audit-level-name]").value).toBe("Located")
		expect(container.querySelector("[data-audit-level-active]").checked).toBe(false)
		saveAuditLevel.mockResolvedValue({ ...LEVEL, name: "L2" })
		container.querySelector("[data-audit-level-save]").click()
		await flush()
		expect(saveAuditLevel).toHaveBeenCalledWith({ name: "L2", level_no: 2, level_name: "Located", description: "", is_active: false })

		container.querySelector("[data-audit-level-row=L1] [data-audit-level-open]").click()
		await flush()
		expect(getAuditLevel).toHaveBeenCalledWith("L1")
		expect(container.querySelectorAll("[data-audit-question-row]")).toHaveLength(2)
	})

	it("closes back to the Audit page", async () => {
		getAuditLevels.mockResolvedValue([])
		await mount(AuditSettingsDialog)
		;[...container.querySelectorAll("button")].find((button) => button.textContent.trim() === "Close").click()
		expect(replace).toHaveBeenCalledWith({ name: "audit", query: {} })
	})
})

describe("Audit level questions", () => {
	it("saves the questions in display order after a move, an edit, a deactivation and a new question", async () => {
		getAuditLevel.mockResolvedValue(LEVEL)
		await mount(AuditLevelQuestionsDialog, { level: "L1" })
		expect(getAuditLevel).toHaveBeenCalledWith("L1")
		const rows = () => [...container.querySelectorAll("[data-audit-question-row]")]
		expect(rows()[1].querySelector("[data-audit-proof-mandatory]").checked).toBe(true)

		rows()[1].querySelector("[data-audit-question-up]").click()
		await nextTick()
		type("[data-audit-question-input]", "Stock report from ERP or Excel", rows()[0])
		const active = rows()[1].querySelector("[data-audit-question-active]")
		active.checked = false
		active.dispatchEvent(new Event("change"))
		container.querySelector("[data-audit-question-add]").click()
		await nextTick()
		type("[data-audit-question-input]", " Stock inward date ", rows()[2])
		type("[data-audit-code-input]", "1.3", rows()[2])
		type("[data-audit-steps-input]", "1. Count the lines with no date.", rows()[2])
		const proof = rows()[2].querySelector("[data-audit-proof-mandatory]")
		proof.checked = true
		proof.dispatchEvent(new Event("change"))
		await nextTick()

		saveAuditLevelQuestions.mockResolvedValue(LEVEL)
		container.querySelector("[data-audit-questions-save]").click()
		await flush()
		expect(saveAuditLevelQuestions).toHaveBeenCalledWith("L1", [
			{ name: "q2", ...form({ question: "Stock report from ERP or Excel", description: "System or manual" }), proof_mandatory: 1, is_active: 1 },
			{
				name: "q1",
				...form({ code: "1.1", question: "Monthly stock statement", description: "Verify it is signed", steps: "1. Check the signature.", complete_means: "Signed.", partial_means: "Late.", not_done_means: "Not given." }),
				proof_mandatory: 0,
				is_active: 0,
			},
			{ name: null, ...form({ code: "1.3", question: "Stock inward date", steps: "1. Count the lines with no date." }), proof_mandatory: 1, is_active: 1 },
		])
	})

	it("refuses an empty question and removes only new rows", async () => {
		getAuditLevel.mockResolvedValue(LEVEL)
		await mount(AuditLevelQuestionsDialog, { level: "L1" })
		expect(container.querySelectorAll("[data-audit-question-remove]")).toHaveLength(0)
		container.querySelector("[data-audit-question-add]").click()
		await nextTick()
		container.querySelector("[data-audit-questions-save]").click()
		await flush()
		expect(saveAuditLevelQuestions).not.toHaveBeenCalled()
		expect(container.querySelector("[data-audit-questions-error]").textContent).toContain("control point")
		container.querySelector("[data-audit-question-remove]").click()
		await nextTick()
		expect(container.querySelectorAll("[data-audit-question-row]")).toHaveLength(2)
	})
})
