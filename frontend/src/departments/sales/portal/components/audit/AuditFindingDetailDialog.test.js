// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { addAuditComment, getFinding, saveFinding } from "@/api/audit"
import AuditFindingDetailDialog from "./AuditFindingDetailDialog.vue"

vi.mock("@/api/audit", () => ({ getFinding: vi.fn(), addAuditComment: vi.fn(), editAuditComment: vi.fn(), saveFinding: vi.fn(), searchFindingStaff: vi.fn(), downloadPrint: vi.fn() }))
const live = vi.hoisted(() => ({}))
const granted = vi.hoisted(() => new Set())
vi.mock("@/permissions", () => ({ hasPermission: ({ doctype, ptype }) => granted.has(`${doctype}:${ptype}`) }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => (live[doctype] = onChange) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))
vi.mock("@/components/ui/LinkInput.vue", () => ({ default: { setup: () => () => h("input") } }))
vi.mock("@/components/ui/DateInput.vue", () => ({ default: { setup: () => () => h("input") } }))

const COMMENT = { name: "C-1", owner: "ravi@x.in", owner_name: "Ravi", content: "Will fix by Friday", creation: "2026-11-20 10:00:00" }
const FINDING = () => ({
	name: "F-1",
	sno: 1,
	audit_scope: "Purchase orders",
	key_observation: "PO approvals skipped",
	detailed_observation: "12 POs had no approval",
	risk: "Major",
	revenue_impact: 1.5,
	responsible_users: ["ravi@x.in", "meena@x.in"],
	responsible_names: "Ravi Kumar, Meena S",
	reporting_head: "head@x.in",
	due_date: "2026-11-10",
	status: "Open",
	action_taken: "",
	process_audit: "PA-0001",
	process_audit_status: "Open",
	process: "Purchase",
	department: "Accounts",
	is_overdue: 1,
	comments: [COMMENT],
})
let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)

/** The Auditor writes findings (boot DocPerm map). */
async function render(data, canWrite = false) {
	if (canWrite) granted.add("EYP Audit Finding:write")
	getFinding.mockResolvedValue(data)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(AuditFindingDetailDialog, { name: "F-1" }).use(createPinia())
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
	granted.clear()
})

describe("Finding detail", () => {
	it("shows department staff the finding read only with its comments, and posts a comment", async () => {
		await render(FINDING())
		expect($("[data-finding-key-observation]").textContent).toBe("PO approvals skipped")
		expect($("[data-finding-overdue]")).not.toBeNull()
		expect($('[data-finding-fact="Responsible persons"]').textContent).toContain("Ravi Kumar, Meena S")
		expect($("[data-finding-status-form]")).toBeNull()
		expect($("[data-finding-edit]")).toBeNull()
		expect($("[data-audit-print]")).not.toBeNull()
		expect([...container.querySelectorAll("[data-audit-comment]")].map((row) => row.textContent)).toEqual([expect.stringContaining("Will fix by Friday")])
		$("[data-audit-comment-add]").click()
		await nextTick()
		const input = $("[data-audit-comment-text]")
		input.value = "  Done, see the register  "
		input.dispatchEvent(new Event("input"))
		await nextTick()
		addAuditComment.mockResolvedValue({ comments: [COMMENT, { ...COMMENT, name: "C-2", content: "Done, see the register" }] })
		$("[data-audit-comment-submit]").click()
		await flush()
		expect(addAuditComment).toHaveBeenCalledWith("EYP Audit Finding", "F-1", { content: "Done, see the register" })
		expect(container.querySelectorAll("[data-audit-comment]")).toHaveLength(2)
		expect($("[data-audit-comment-dialog]")).toBeNull()
	})

	it("shows every fact without an empty filler cell and who closed it", async () => {
		await render({ ...FINDING(), status: "Closed", closed_on: "2026-11-25 10:00:00", closed_by: "auditor@x.in", closed_by_name: "Asha" })
		const facts = [...container.querySelectorAll("[data-finding-fact]")]
		expect(facts).toHaveLength(8)
		expect(facts.at(-1).textContent).toContain("Asha")
		// 8 facts: even on phones, 2 left over on the 3-column row from sm.
		expect([...facts.at(-1).classList]).toEqual(expect.arrayContaining(["sm:col-span-2"]))
		expect(facts.at(-1).classList.contains("col-span-2")).toBe(false)
		app.unmount()
		container.remove()
		await render(FINDING())
		const odd = [...container.querySelectorAll("[data-finding-fact]")]
		expect(odd).toHaveLength(7)
		expect([...odd.at(-1).classList]).toEqual(expect.arrayContaining(["col-span-2", "sm:col-span-3"]))
	})

	it("keeps the auditor's unsaved status and action taken through a live refresh", async () => {
		await render(FINDING(), true)
		const status = $("[data-finding-status-select]")
		status.value = "In Progress"
		status.dispatchEvent(new Event("change"))
		const action = $("[data-finding-action-input]")
		action.value = "Half done"
		action.dispatchEvent(new Event("input"))
		await nextTick()
		getFinding.mockResolvedValue({ ...FINDING(), comments: [COMMENT, { ...COMMENT, name: "C-2" }] })
		live["EYP Audit Finding"]()
		await flush()
		expect(container.querySelectorAll("[data-audit-comment]")).toHaveLength(2)
		expect($("[data-finding-status-select]").value).toBe("In Progress")
		expect($("[data-finding-action-input]").value).toBe("Half done")
	})

	it("lets the auditor edit, then close it with the action taken", async () => {
		await render(FINDING(), true)
		$("[data-finding-edit]").click()
		await flush()
		expect($("[data-finding-form]")).not.toBeNull()
		const status = $("[data-finding-status-select]")
		status.value = "Closed"
		status.dispatchEvent(new Event("change"))
		const action = $("[data-finding-action-input]")
		action.value = "Approvals enforced in ERP"
		action.dispatchEvent(new Event("input"))
		await nextTick()
		saveFinding.mockResolvedValue({ ...FINDING(), status: "Closed", action_taken: "Approvals enforced in ERP", is_overdue: 0 })
		$("[data-finding-status-save]").click()
		await flush()
		expect(saveFinding).toHaveBeenCalledWith("PA-0001", { status: "Closed", action_taken: "Approvals enforced in ERP" }, "F-1")
		expect($("[data-finding-status]").textContent.trim()).toBe("Closed")
		// A closed finding is read only and takes no comments.
		expect($("[data-finding-edit]")).toBeNull()
		expect($("[data-finding-status-form]")).toBeNull()
		expect($("[data-audit-comment-add]")).toBeNull()
	})

	it("is read only for the auditor once its process audit is closed", async () => {
		await render({ ...FINDING(), process_audit_status: "Closed" }, true)
		expect($("[data-finding-edit]")).toBeNull()
		expect($("[data-finding-status-form]")).toBeNull()
		expect($("[data-audit-comment-add]")).toBeNull()
	})
})
