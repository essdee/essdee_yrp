// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { addAnswerProof, addAuditComment, closeLocation, downloadInventoryReport, getLocationChecklist, reopenLocation, saveAnswer } from "@/api/audit"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import InventoryAuditLocationPage from "./InventoryAuditLocationPage.vue"

vi.mock("@/api/audit", () => ({
	getLocationChecklist: vi.fn(),
	saveAnswer: vi.fn(),
	addAnswerProof: vi.fn(),
	addAuditComment: vi.fn(),
	editAuditComment: vi.fn(),
	deleteAnswerProof: vi.fn(),
	closeLocation: vi.fn(),
	reopenLocation: vi.fn(),
	downloadInventoryReport: vi.fn(),
	saveSampleCount: vi.fn(),
	deleteSampleCount: vi.fn(),
}))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
const push = vi.fn()
vi.mock("vue-router", () => ({ useRoute: () => ({ params: { name: "IA-2026-11", supplier: "SUP-1" } }), useRouter: () => ({ push }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))
const handlers = {}
const socket = {
	connected: true,
	on: vi.fn((event, handler) => (handlers[event] = handler)),
	off: vi.fn((event) => delete handlers[event]),
}
vi.mock("@/realtime/socket", () => ({ acquireSocket: vi.fn(() => socket), releaseSocket: vi.fn() }))
const live = vi.hoisted(() => ({}))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange, options) => (live[doctype] = { onChange, options }) }))

const question = (answer, text, extra = {}) => ({
	answer,
	question: text,
	description: `How to check ${text}`,
	proof_mandatory: 0,
	status: "",
	updated_by: null,
	updated_by_name: null,
	updated_on: null,
	proofs: [],
	...extra,
})

function checklist(overrides = {}) {
	return {
		inventory_audit: "IA-2026-11",
		period: "November 2026",
		status: "Audit Started",
		supplier: "SUP-1",
		supplier_name: "Tiruppur Unit",
		location_status: "Open",
		can_work: true,
		can_reopen: false,
		assignees: [{ user: "anu@x.in", full_name: "Anu" }],
		levels: [
			{
				level: "L1",
				level_no: 1,
				level_name: "Declared",
				percent: 50,
				answered_count: 2,
				question_count: 2,
				questions: [
					question("ANS-1", "Monthly stock statement provided", { status: "Complete", comments: [{ name: "C-0", content: "Signed", owner: "anu@x.in", owner_name: "Anu", creation: "2026-11-20 09:00:00" }] }),
					question("ANS-2", "Stock report from ERP", { status: "Not Done" }),
				],
			},
			{
				level: "L2",
				level_no: 2,
				level_name: "Located",
				percent: null,
				answered_count: 0,
				question_count: 1,
				questions: [question("ANS-3", "Stock located and tagged", { proof_mandatory: 1 })],
			},
		],
		missing: [
			{ answer: "ANS-3", question: "Stock located and tagged", reason: "No status" },
			{ answer: "ANS-3", question: "Stock located and tagged", reason: "Proof required" },
		],
		...overrides,
	}
}

let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}

async function render(reply = checklist()) {
	getLocationChecklist.mockResolvedValue(reply)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(InventoryAuditLocationPage).use(createPinia())
	app.mount(container)
	await flush()
}

const card = (answer) => container.querySelector(`[data-audit-question=${answer}]`)

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }))

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
	vi.useRealTimers()
})

describe("Inventory audit location checklist", () => {
	it("shows the sample stock count as its own section after every level, and re-reads on its list_update", async () => {
		const row = { no: 1, name: "SC-1", lot_number: "LOT-1", item_description: "Shirt 40", uom: "Nos", system_qty: 20, physical_qty: 18, variance: -2, remarks: "" }
		const reply = checklist({ sample_counts: [row] })
		reply.levels[1].questions = [question("ANS-3", "Count and compare", { code: "3.2b" }), question("ANS-4", "Undeclared stock", { code: "3.3" })]
		await render(reply)
		const section = container.querySelector("[data-audit-sample-count]")
		expect(section.previousElementSibling.dataset.auditLevel).toBe("2")
		expect(card("ANS-3").nextElementSibling).toBe(card("ANS-4"))
		expect(section.querySelector("h2").textContent).toBe("Sample stock count")
		expect(section.querySelector("[data-audit-sample-variance]").textContent.trim()).toBe("Difference -2")
		expect(section.querySelector("[data-audit-sample-add]")).not.toBeNull()

		live["EYP Inventory Audit Sample Count"].onChange()
		vi.advanceTimersByTime(500)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(2)

		app.unmount()
		container.remove()
		await render(checklist({ sample_counts: [], can_work: false }))
		const last = container.querySelector("[data-audit-sample-count]")
		expect(last.previousElementSibling.dataset.auditLevel).toBe("2")
		expect(last.querySelector("[data-audit-sample-add]")).toBeNull()
		expect(last.querySelector("[data-audit-sample-empty]")).not.toBeNull()
	})

	it("shows the location header and each level with its % and answered count, and the questions", async () => {
		await render()
		expect(getLocationChecklist).toHaveBeenCalledWith("IA-2026-11", "SUP-1")
		expect(container.querySelector("[data-audit-location-name]").textContent.trim()).toBe("Tiruppur Unit")
		expect(container.querySelector("[data-audit-location-progress]").textContent.trim()).toBe("2/3 answered")
		// 2 of 3 answered is 67%: the orange band.
		expect(container.querySelector("[data-audit-location-progress-bar]").className).toContain("bg-surface-orange-3")
		const level = container.querySelector("[data-audit-level='1']")
		expect(level.querySelector("[data-audit-level-toggle]").textContent).toContain("L1 · Declared")
		expect(level.querySelector("[data-audit-level-percent]").textContent.trim()).toBe("50%")
		expect(level.querySelector("[data-audit-level-count]").textContent.trim()).toBe("2/2 answered")
		expect(container.querySelector("[data-audit-level='2'] [data-audit-level-percent]").textContent.trim()).toBe("–")
		expect(card("ANS-1").querySelector("[data-audit-question-text]").textContent).toBe("Monthly stock statement provided")
		expect(card("ANS-1").querySelector("[data-audit-question-description]").textContent).toBe("How to check Monthly stock statement provided")
		expect(card("ANS-1").querySelector("[data-audit-status-button=Complete]").getAttribute("aria-pressed")).toBe("true")
		expect(card("ANS-1").querySelector("[data-audit-remarks]")).toBeNull()
		expect(card("ANS-1").querySelector("[data-audit-comment='C-0']").textContent).toContain("Signed")
		expect(card("ANS-3").querySelector("[data-audit-proof-required]")).not.toBeNull()
		expect(card("ANS-1").querySelector("[data-audit-proof-required]")).toBeNull()
		const photo = card("ANS-1").querySelector("[data-audit-photo-input]")
		expect([photo.accept, photo.getAttribute("capture"), photo.multiple]).toEqual(["image/*", "environment", true])
	})

	it("keeps the hidden photo inputs inside the positioned checklist scroller, so the page ends at its footer", async () => {
		await render()
		const scroller = card("ANS-1").querySelector("[data-audit-photo-input]").closest("main")
		expect(scroller.classList).toContain("relative")
		expect(scroller.classList).toContain("overflow-y-auto")
	})

	it("collapses a level", async () => {
		await render()
		const toggle = container.querySelector("[data-audit-level='1'] [data-audit-level-toggle]")
		toggle.click()
		await nextTick()
		expect(toggle.getAttribute("aria-expanded")).toBe("false")
		expect(card("ANS-1").parentElement.style.display).toBe("none")
	})

	it("saves a status tap at once and reads the checklist again; tapping the same status clears it", async () => {
		await render()
		const saved = checklist()
		saved.levels[0] = { ...saved.levels[0], percent: 75, questions: [saved.levels[0].questions[0], question("ANS-2", "Stock report from ERP", { status: "Partial" })] }
		saveAnswer.mockResolvedValue({})
		getLocationChecklist.mockResolvedValue(saved)
		card("ANS-2").querySelector("[data-audit-status-button=Partial]").click()
		await flush()
		expect(saveAnswer).toHaveBeenCalledWith("ANS-2", "Partial", undefined)
		expect(getLocationChecklist).toHaveBeenCalledTimes(2)
		expect(card("ANS-2").querySelector("[data-audit-status-button=Partial]").getAttribute("aria-pressed")).toBe("true")
		expect(container.querySelector("[data-audit-level='1'] [data-audit-level-percent]").textContent.trim()).toBe("75%")

		card("ANS-1").querySelector("[data-audit-status-button=Complete]").click()
		await flush()
		expect(saveAnswer).toHaveBeenLastCalledWith("ANS-1", "", undefined)
	})

	it("saves N/A with the reason given in its dialog", async () => {
		await render()
		saveAnswer.mockResolvedValue({})
		card("ANS-1").querySelector("[data-audit-status-button='N/A']").click()
		await flush()
		expect(saveAnswer).not.toHaveBeenCalled()
		const reason = container.querySelector("textarea[data-audit-reason]")
		reason.value = "No ERP at this store"
		reason.dispatchEvent(new Event("input"))
		await flush()
		container.querySelector("[data-audit-reason-confirm]").click()
		await flush()
		expect(saveAnswer).toHaveBeenCalledWith("ANS-1", "N/A", "No ERP at this store")
	})

	it("disables a question's status and proof delete buttons while its change saves", async () => {
		const proofs = [{ file: "F1", file_url: "/files/a.jpg", file_name: "a.jpg", kind: "Photo", can_delete: true }]
		const reply = checklist()
		reply.levels[0].questions[1] = question("ANS-2", "Stock report from ERP", { status: "Not Done", proofs })
		await render(reply)
		let finish
		saveAnswer.mockReturnValue(new Promise((resolve) => (finish = resolve)))
		card("ANS-2").querySelector("[data-audit-status-button=Partial]").click()
		await flush()
		expect([...card("ANS-2").querySelectorAll("[data-audit-status-button], [data-audit-proof-delete]")].every((button) => button.disabled)).toBe(true)
		card("ANS-2").querySelector("[data-audit-status-button=Complete]").click()
		expect(saveAnswer).toHaveBeenCalledTimes(1)
		expect(card("ANS-1").querySelector("[data-audit-status-button=Partial]").disabled).toBe(false)
		finish({})
		await flush()
		expect(card("ANS-2").querySelector("[data-audit-status-button=Partial]").disabled).toBe(false)
	})

	it("does not let a live re-read started before a save put the old checklist back", async () => {
		await render()
		let finishStale
		getLocationChecklist.mockReturnValueOnce(new Promise((resolve) => (finishStale = resolve)))
		handlers.audit_answer_updated({ inventory_audit: "IA-2026-11", supplier: "SUP-1", answer: "ANS-2" })
		vi.advanceTimersByTime(500)
		const saved = checklist({ missing: [] })
		saved.levels[0].questions[1] = question("ANS-2", "Stock report from ERP", { status: "Partial" })
		saveAnswer.mockResolvedValue({})
		getLocationChecklist.mockResolvedValue(saved)
		card("ANS-2").querySelector("[data-audit-status-button=Partial]").click()
		await flush()
		finishStale(checklist())
		await flush()
		expect(card("ANS-2").querySelector("[data-audit-status-button=Partial]").getAttribute("aria-pressed")).toBe("true")
	})

	it("adds a comment through its dialog, saves nothing else and reads the checklist again", async () => {
		await render()
		addAuditComment.mockResolvedValue({ comments: [] })
		card("ANS-2").querySelector("[data-audit-comment-add]").click()
		await nextTick()
		const text = container.querySelector("[data-audit-comment-text]")
		text.value = "Manual excel"
		text.dispatchEvent(new Event("input"))
		await nextTick()
		container.querySelector("[data-audit-comment-submit]").click()
		await flush()
		expect(addAuditComment).toHaveBeenCalledWith("EYP Inventory Audit Answer", "ANS-2", { content: "Manual excel" })
		expect(saveAnswer).not.toHaveBeenCalled()
		expect(getLocationChecklist).toHaveBeenCalledTimes(2)
	})

	it("uploads each picked photo as a proof", async () => {
		await render()
		const uploaded = checklist()
		uploaded.levels[1].questions = [question("ANS-3", "Stock located and tagged", { proof_mandatory: 1, proofs: [{ file: "F1", file_url: "/files/a.jpg", file_name: "a.jpg", kind: "Photo", can_delete: true }] })]
		addAnswerProof.mockResolvedValue({})
		getLocationChecklist.mockResolvedValue(uploaded)
		const input = card("ANS-3").querySelector("[data-audit-photo-input]")
		const files = [new File(["a"], "a.jpg", { type: "image/jpeg" }), new File(["b"], "b.jpg", { type: "image/jpeg" })]
		Object.defineProperty(input, "files", { value: files, configurable: true })
		input.dispatchEvent(new Event("change"))
		await flush()
		expect(addAnswerProof.mock.calls.map(([answer, file]) => [answer, file.name])).toEqual([
			["ANS-3", "a.jpg"],
			["ANS-3", "b.jpg"],
		])
		expect(card("ANS-3").querySelector("[data-audit-proof=F1] img").getAttribute("src")).toBe("/files/a.jpg")
		expect(card("ANS-3").querySelector("[data-audit-proof-delete]")).not.toBeNull()
	})

	it("keeps Close location disabled and lists what is missing", async () => {
		await render()
		const close = container.querySelector("[data-audit-close-location]")
		expect(close.disabled).toBe(true)
		expect(container.querySelector("[data-audit-missing]").textContent).toContain("2 to finish before closing")
		container.querySelector("[data-audit-missing] button").click()
		await nextTick()
		expect([...container.querySelectorAll("[data-audit-missing-item]")].map((item) => item.textContent.trim())).toEqual([
			"Stock located and tagged — No status",
			"Stock located and tagged — Proof required",
		])
	})

	it("closes a complete location", async () => {
		await render(checklist({ missing: [] }))
		closeLocation.mockResolvedValue({})
		getLocationChecklist.mockResolvedValue(checklist({ missing: [], location_status: "Closed", can_work: false }))
		const close = container.querySelector("[data-audit-close-location]")
		expect(close.disabled).toBe(false)
		close.click()
		await flush()
		expect(closeLocation).toHaveBeenCalledWith("IA-2026-11", "SUP-1")
		expect(container.querySelector("[data-audit-location-status]").textContent.trim()).toBe("Closed")
		expect(container.querySelector("[data-audit-close-location]")).toBeNull()
		expect(container.querySelector("[data-audit-readonly]")).not.toBeNull()
	})

	it("is read only when the user cannot work the location", async () => {
		await render(checklist({ can_work: false }))
		expect(container.querySelector("[data-audit-readonly]")).not.toBeNull()
		expect([...container.querySelectorAll("[data-audit-status-button]")].every((button) => button.disabled)).toBe(true)
		expect(container.querySelector("[data-audit-comment-add]")).toBeNull()
		expect(container.querySelector("[data-audit-proof-actions]")).toBeNull()
		expect(container.querySelector("[data-audit-close-location]")).toBeNull()
		container.querySelector("[data-audit-status-button=Partial]").click()
		await flush()
		expect(saveAnswer).not.toHaveBeenCalled()
	})

	it("lets a read-only user who may comment add comments only (SD Management)", async () => {
		await render(checklist({ can_work: false, can_comment: true }))
		expect(container.querySelector("[data-audit-readonly]")).not.toBeNull()
		expect([...container.querySelectorAll("[data-audit-status-button]")].every((button) => button.disabled)).toBe(true)
		expect(container.querySelectorAll("[data-audit-comment-add]").length).toBe(3)
		expect(container.querySelector("[data-audit-proof-actions]")).toBeNull()
		expect(container.querySelector("[data-audit-close-location]")).toBeNull()
		expect(container.querySelector("[data-audit-reopen]")).toBeNull()
	})

	it("shows the server's current level: the lowest level not complete, or all levels completed", async () => {
		await render(checklist({ current_level: 3 }))
		expect(container.querySelector("[data-audit-current-level]").textContent.trim()).toBe("Current level L3")
		app.unmount()
		container.remove()
		await render(checklist({ current_level: null }))
		expect(container.querySelector("[data-audit-current-level]").textContent.trim()).toBe("All levels completed")
	})

	it("lets any level be answered in any order, with no stopped lock", async () => {
		const reply = checklist({ current_level: 1 })
		await render(reply)
		const level = container.querySelector("[data-audit-level='2']")
		expect(level.hasAttribute("data-audit-level-stopped")).toBe(false)
		expect(level.className).not.toContain("opacity-70")
		expect(container.textContent).not.toContain("Stopped")
		expect(card("ANS-3").querySelector("[data-audit-status-button=Complete]").disabled).toBe(false)
		expect(card("ANS-3").querySelector("[data-audit-comment-add]")).not.toBeNull()
		expect(card("ANS-3").querySelector("[data-audit-proof-actions]")).not.toBeNull()
		card("ANS-3").querySelector("[data-audit-status-button=Complete]").click()
		await flush()
		expect(saveAnswer).toHaveBeenCalledWith("ANS-3", "Complete", undefined)
	})

	it("opens the report page from a closed location instead of downloading", async () => {
		await render()
		expect(container.querySelector("[data-audit-report]")).toBeNull()
		app.unmount()
		container.remove()

		await render(checklist({ location_status: "Closed", can_work: false, missing: [] }))
		container.querySelector("[data-audit-report]").click()
		await flush()
		expect(push).toHaveBeenCalledWith({ name: "inventory-audit-report", params: { name: "IA-2026-11", supplier: "SUP-1" } })
		expect(downloadInventoryReport).not.toHaveBeenCalled()
	})

	it("lets a manager reopen a closed location only with a reason", async () => {
		await render(checklist({ location_status: "Closed", can_work: false, can_reopen: true, missing: [] }))
		reopenLocation.mockResolvedValue({})
		getLocationChecklist.mockResolvedValue(checklist({ missing: [] }))
		container.querySelector("[data-audit-reopen]").click()
		await flush()
		const confirm = container.querySelector("[data-audit-reason-confirm]")
		expect(confirm.disabled).toBe(true)
		const reason = container.querySelector("textarea[data-audit-reason]")
		reason.value = "   "
		reason.dispatchEvent(new Event("input"))
		await flush()
		expect(confirm.disabled).toBe(true)
		reason.value = "  Recount rack 4  "
		reason.dispatchEvent(new Event("input"))
		await flush()
		expect(confirm.disabled).toBe(false)
		confirm.click()
		await flush()
		expect(reopenLocation).toHaveBeenCalledWith("IA-2026-11", "SUP-1", "Recount rack 4")
		expect(container.querySelector("[data-audit-location-status]").textContent.trim()).toBe("Open")
		expect(container.querySelector("[data-audit-reason-dialog]")).toBeNull()
	})

	it("shows a Not Audited location read only, muted, and lets a manager reopen it", async () => {
		await render(checklist({ location_status: "Not Audited", not_audited_reason: "Store shut", can_work: false, can_reopen: true, missing: [] }))
		const status = container.querySelector("[data-audit-location-status]")
		expect(status.textContent.trim()).toBe("Not Audited")
		expect(container.querySelector("[data-audit-readonly]").textContent).toContain("marked not audited")
		expect(container.querySelector("[data-audit-readonly]").textContent).toContain("Store shut")
		expect(container.querySelector("[data-audit-close-location]")).toBeNull()
		expect([...container.querySelectorAll("[data-audit-status-button]")].every((button) => button.disabled)).toBe(true)
		expect(container.querySelector("[data-audit-reopen]")).not.toBeNull()
	})

	it("re-reads on a live event for this location and on reconnect, never for another location, and releases the socket", async () => {
		await render()
		expect(acquireSocket).toHaveBeenCalledTimes(1)
		expect(getLocationChecklist).toHaveBeenCalledTimes(1)
		getLocationChecklist.mockResolvedValue(checklist({ levels: checklist().levels.map((level) => ({ ...level, level_name: `${level.level_name}!` })) }))
		handlers.audit_answer_updated({ inventory_audit: "IA-2026-11", supplier: "SUP-2", answer: "X" })
		handlers.audit_answer_updated({ inventory_audit: "IA-2026-10", supplier: "SUP-1", answer: "X" })
		vi.advanceTimersByTime(500)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(1)

		handlers.audit_answer_updated({ inventory_audit: "IA-2026-11", supplier: "SUP-1", answer: "ANS-2" })
		handlers.audit_location_updated({ inventory_audit: "IA-2026-11", supplier: "SUP-1" })
		vi.advanceTimersByTime(500)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(2)
		expect(container.querySelector("[data-audit-level='1'] [data-audit-level-toggle]").textContent).toContain("Declared!")

		handlers.connect()
		vi.advanceTimersByTime(500)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(3)

		app.unmount()
		expect(releaseSocket).toHaveBeenCalledTimes(1)
		expect(handlers.audit_answer_updated).toBeUndefined()
		app = null
	})

	it("re-reads at once when this audit changes, e.g. someone's comment or a voice note's English text", async () => {
		const note = { name: "C-1", content: "Bin cards are missing.", owner: "staff@x.in", owner_name: "Staff One", creation: "2026-11-20 10:00:00" }
		await render()
		const levels = checklist().levels
		levels[0].questions[0] = { ...levels[0].questions[0], comments: [note] }
		getLocationChecklist.mockResolvedValue(checklist({ levels }))
		// Only this audit's events: the hook compares the event's name with the route's audit.
		expect(live["EYP Inventory Audit"].options.name()).toBe("IA-2026-11")
		live["EYP Inventory Audit"].onChange()
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(2)
		expect(container.querySelector("[data-audit-comment='C-1']").textContent).toContain("Bin cards are missing.")
	})
})
