// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createPinia } from "pinia"
import { createApp, h, nextTick } from "vue"
import AuditQuestionCard from "./AuditQuestionCard.vue"
import AuditVoiceRecorder from "./AuditVoiceRecorder.vue"

vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))

const question = (extra = {}) => ({ answer: "ANS-1", question: "Monthly stock statement provided", proof_mandatory: 0, status: "", proofs: [], comments: [], ...extra })
let app, container

async function render(props, component = AuditQuestionCard) {
	container = document.createElement("div")
	document.body.append(container)
	app = createApp({ render: () => h(component, props) }).use(createPinia())
	app.mount(container)
	await nextTick()
}

const button = (status) => container.querySelector(`[data-audit-status-button='${status}']`)

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.unstubAllGlobals()
})

describe("Audit question form text", () => {
	it("folds the form's steps and what each status means under How to check", async () => {
		await render({
			question: question({ code: "3.2b", question: "Count and compare", description: "Count first.", steps: "1. Count.\nRecord: ___", complete_means: "Every count ties up.", not_done_means: "Counts do not tie up." }),
			number: "3.2b",
		})
		expect(container.querySelector("[data-audit-question-text]").textContent).toBe("Count and compare")
		expect(container.querySelector("[data-audit-question-description]").textContent).toBe("Count first.")
		const guide = container.querySelector("[data-audit-question-guide]")
		expect(guide.open).toBe(false)
		expect(guide.querySelector("[data-audit-question-steps]").textContent).toBe("1. Count.\nRecord: ___")
		expect([...guide.querySelectorAll("[data-audit-question-meaning]")].map((item) => [item.dataset.auditQuestionMeaning, item.querySelector("dd").textContent])).toEqual([
			["Complete", "Every count ties up."],
			["Not Done", "Counts do not tie up."],
		])
	})

	it("has no guide when the question has no steps or meanings", async () => {
		await render({ question: question() })
		expect(container.querySelector("[data-audit-question-guide]")).toBeNull()
	})
})

describe("Audit question status buttons", () => {
	it("shows an icon above each label instead of the text marks", async () => {
		await render({ question: question() })
		expect(
			[...container.querySelectorAll("[data-audit-status-button]")].map((item) => [item.querySelector("[data-audit-status-icon]").dataset.auditStatusIcon, item.textContent.trim()]),
		).toEqual([
			["circleCheck", "Complete"],
			["circleHalf", "Partial"],
			["circleX", "Not Done"],
			["ban", "N/A"],
		])
		expect(container.textContent).not.toMatch(/[✔½✘]/)
		const icon = button("Complete").querySelector("svg")
		expect([icon.getAttribute("width"), icon.getAttribute("height")]).toEqual(["18", "18"])
		expect(button("Complete").firstElementChild).toBe(icon)
	})

	it("fills the left half of the Partial icon and none of the others", async () => {
		await render({ question: question() })
		const fill = button("Partial").querySelectorAll("[data-icon-fill]")
		expect(fill).toHaveLength(1)
		expect([fill[0].getAttribute("d"), fill[0].getAttribute("fill"), fill[0].getAttribute("stroke")]).toEqual(["M12 3a9 9 0 0 0 0 18z", "currentColor", "none"])
		expect(button("Complete").querySelector("[data-icon-fill]")).toBeNull()
		expect(button("Not Done").querySelector("[data-icon-fill]")).toBeNull()
		expect(button("Not Done").querySelectorAll("svg path")).toHaveLength(3)
	})

	it("keeps the selected status colour and emits a tap", async () => {
		const saves = []
		await render({ question: question({ status: "Partial" }), onSave: (change) => saves.push(change) })
		expect(button("Partial").getAttribute("aria-pressed")).toBe("true")
		expect(button("Partial").className).toContain("bg-surface-amber-1")
		expect(button("Complete").className).toContain("bg-surface-white")
		button("Not Done").click()
		button("Partial").click()
		expect(saves).toEqual([{ status: "Not Done" }, { status: "" }])
	})

	it("asks why N/A does not apply before it saves, and a second N/A tap clears it", async () => {
		const saves = []
		await render({ question: question(), onSave: (change) => saves.push(change) })
		button("N/A").click()
		await nextTick()
		expect(saves).toEqual([])
		const confirm = container.querySelector("[data-audit-reason-confirm]")
		expect(confirm.disabled).toBe(true)
		const reason = container.querySelector("textarea[data-audit-reason]")
		reason.value = "  No stock kept here  "
		reason.dispatchEvent(new Event("input"))
		await nextTick()
		confirm.click()
		await nextTick()
		expect(saves).toEqual([{ status: "N/A", reason: "No stock kept here" }])
		expect(container.querySelector("[data-audit-reason-dialog]")).toBeNull()

		app.unmount()
		container.remove()
		saves.length = 0
		await render({ question: question({ status: "N/A" }), onSave: (change) => saves.push(change) })
		expect(button("N/A").getAttribute("aria-pressed")).toBe("true")
		button("N/A").click()
		await nextTick()
		expect(saves).toEqual([{ status: "" }])
		expect(container.querySelector("[data-audit-reason-dialog]")).toBeNull()
	})

	it("disables the status and proof delete buttons while the answer saves", async () => {
		const saves = []
		const proofs = [
			{ file: "F1", file_url: "/files/a.jpg", file_name: "a.jpg", kind: "Photo", can_delete: true },
			{ file: "F2", file_url: "/files/b.webm", file_name: "b.webm", kind: "Voice", can_delete: true },
		]
		await render({ question: question({ proofs }), isSaving: true, onSave: (change) => saves.push(change) })
		const buttons = [...container.querySelectorAll("[data-audit-status-button], [data-audit-proof-delete]")]
		expect(buttons).toHaveLength(6)
		expect(buttons.every((item) => item.disabled)).toBe(true)
		button("Complete").click()
		expect(saves).toEqual([])
	})
})

describe("Audit proof delete", () => {
	const proofs = [
		{ file: "F1", file_url: "/files/a.jpg", file_name: "a.jpg", kind: "Photo", can_delete: true },
		{ file: "F2", file_url: "/files/b.webm", file_name: "b.webm", kind: "Voice", can_delete: true },
	]

	it("asks for confirmation and deletes only after Delete is tapped", async () => {
		const deleted = []
		await render({ question: question({ proofs }), onDeleteProof: (proof) => deleted.push(proof.file) })
		expect(container.querySelector("[data-audit-proof-delete-message]")).toBeNull()
		container.querySelector("[data-audit-proof='F1'] [data-audit-proof-delete]").click()
		await nextTick()
		expect(deleted).toEqual([])
		expect(container.querySelector("[data-title='Delete Proof']")).not.toBeNull()
		expect(container.querySelector("[data-audit-proof-delete-message]").textContent).toContain("a.jpg")
		container.querySelector("[data-audit-proof-delete-confirm]").click()
		await nextTick()
		expect(deleted).toEqual(["F1"])
		expect(container.querySelector("[data-audit-proof-delete-message]")).toBeNull()
	})

	it("keeps the proof when the confirmation is cancelled", async () => {
		const deleted = []
		await render({ question: question({ proofs }), onDeleteProof: (proof) => deleted.push(proof.file) })
		container.querySelector("[data-audit-proof='F2'] [data-audit-proof-delete]").click()
		await nextTick()
		expect(container.querySelector("[data-audit-proof-delete-message]").textContent).toContain("b.webm")
		container.querySelector("[data-audit-proof-delete-cancel]").click()
		await nextTick()
		expect(deleted).toEqual([])
		expect(container.querySelector("[data-audit-proof-delete-message]")).toBeNull()
	})
})

describe("Audit voice recorder", () => {
	it("opens one microphone stream when Record is tapped again during the permission prompt", async () => {
		const getUserMedia = vi.fn(() => new Promise(() => {}))
		vi.stubGlobal("MediaRecorder", class {})
		vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } })
		await render({}, AuditVoiceRecorder)
		const record = container.querySelector("[data-audit-voice-record]")
		record.click()
		record.click()
		await nextTick()
		expect(getUserMedia).toHaveBeenCalledTimes(1)
		expect(record.disabled).toBe(true)
	})
})

describe("Audit question comments", () => {
	it("shows the comments read only with Add comment, and no remarks field or voice proof buttons", async () => {
		const comments = [{ name: "C-1", content: "Bin cards are missing on rack 4.", owner: "staff@x.in", owner_name: "Staff One", creation: "2026-11-20 10:00:00" }]
		await render({ question: question({ comments }) })
		expect(container.querySelector("[data-audit-comment='C-1'] [data-audit-comment-content]").textContent).toBe("Bin cards are missing on rack 4.")
		expect(container.querySelector("[data-audit-comment-add]")).not.toBeNull()
		expect(container.querySelector("textarea")).toBeNull()
		expect(container.querySelector("[data-audit-voice-record], [data-audit-audio-input]")).toBeNull()
	})

	it("hides Add comment on a read-only question", async () => {
		await render({ question: question(), readonly: true })
		expect(container.querySelector("[data-audit-comment-add]")).toBeNull()
	})

	it("keeps Add comment on a read-only question the user may comment on (SD Management)", async () => {
		await render({ question: question(), readonly: true, canComment: true })
		expect(container.querySelector("[data-audit-comment-add]")).not.toBeNull()
		expect([...container.querySelectorAll("[data-audit-status-button]")].every((button) => button.disabled)).toBe(true)
		expect(container.querySelector("[data-audit-proof-actions]")).toBeNull()
	})
})
