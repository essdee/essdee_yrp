// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { computed, createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import { closeProcessAudit, downloadPrint, getFinding, getProcessAudit, saveFinding } from "@/api/audit"
import ProcessAuditDetailDialog from "./ProcessAuditDetailDialog.vue"

vi.mock("@/api/audit", () => ({
	getProcessAudit: vi.fn(),
	closeProcessAudit: vi.fn(),
	getFinding: vi.fn(() => new Promise(() => {})),
	saveFinding: vi.fn(),
	searchFindingStaff: vi.fn(),
	addAuditComment: vi.fn(),
	downloadPrint: vi.fn(),
}))
const live = vi.hoisted(() => ({}))
/** The boot DocPerm map: "<doctype>:<ptype>" keys the user holds. */
const granted = vi.hoisted(() => new Set())
vi.mock("@/permissions", () => ({ hasPermission: ({ doctype, ptype }) => granted.has(`${doctype}:${ptype}`) }))
const AUDITOR = ["EYP Audit Finding:create", "EYP Process Audit:write"]
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => (live[doctype] = onChange) }))
vi.mock("@/composables/useRouteDocument", () => ({ useRouteDocument: () => ({ name: computed(() => "PA-0001"), isOpen: ref(true), close: vi.fn() }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))
vi.mock("@/components/ui/LinkInput.vue", () => ({ default: { setup: () => () => h("input") } }))
vi.mock("@/components/ui/DateInput.vue", () => ({ default: { setup: () => () => h("input") } }))

const AUDIT = () => ({
	name: "PA-0001",
	process: "Purchase",
	process_name: "Purchase",
	department: "Accounts",
	from_date: "2026-11-01",
	to_date: "2026-11-30",
	status: "Open",
	findings: [
		{ name: "F-1", sno: 1, key_observation: "PO approvals skipped", risk: "Critical", revenue_impact: 2.5, responsible_names: "Ravi Kumar", due_date: "2026-11-10", status: "Open", is_overdue: 1 },
		{ name: "F-2", sno: 2, key_observation: "GRN delayed", risk: "Minor", revenue_impact: 0, due_date: "2026-12-10", status: "Closed", is_overdue: 0 },
	],
	counts: { all: 2, pending: 1, overdue: 1, closed: 1, revenue_at_risk: 2.5 },
})
let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)

async function render(data, permissions = []) {
	permissions.forEach((permission) => granted.add(permission))
	getProcessAudit.mockResolvedValue(data)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(ProcessAuditDetailDialog).use(createPinia())
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
	granted.clear()
})

describe("Process audit detail", () => {
	it("shows the header, counts and findings as cards with risk, status and overdue", async () => {
		await render(AUDIT())
		expect(getProcessAudit).toHaveBeenCalledWith("PA-0001")
		expect($("[data-process-audit-status]").textContent.trim()).toBe("Open")
		expect([...$("[data-process-audit-period]").querySelectorAll(".whitespace-nowrap")].map((date) => date.textContent)).toHaveLength(2)
		expect($("[data-process-audit-count=overdue]").textContent).toContain("1")
		expect($("[data-process-audit-count=revenue_at_risk]").textContent).toContain("₹2.5 L")
		const first = $("[data-process-audit-finding=F-1]")
		expect(first.textContent).toContain("PO approvals skipped")
		expect(first.querySelector("[data-finding-risk]").dataset.indicator).toBe("red")
		expect(first.querySelector("[data-finding-overdue]")).not.toBeNull()
		expect($("[data-process-audit-finding=F-2] [data-finding-overdue]")).toBeNull()
	})

	it("hides Add Finding and Close for users who only read, but keeps Download", async () => {
		await render(AUDIT())
		expect($("[data-process-audit-add-finding]")).toBeNull()
		expect($("[data-process-audit-close]")).toBeNull()
		$("[data-process-audit-download]").click()
		await flush()
		expect(downloadPrint).toHaveBeenCalledWith("EYP Process Audit", "PA-0001")
	})

	it("lets the auditor add a finding with the next S.No and close the audit after confirming", async () => {
		await render({ ...AUDIT(), counts: { all: 2, pending: 0, overdue: 0, closed: 2, revenue_at_risk: 0 } }, AUDITOR)
		expect($("[data-process-audit-close]").disabled).toBe(false)
		expect($("[data-process-audit-close-hint]")).toBeNull()
		$("[data-process-audit-add-finding]").click()
		await flush()
		expect($("[data-finding-sno]").value).toBe("3")
		expect(saveFinding).not.toHaveBeenCalled()
		closeProcessAudit.mockResolvedValue({ ...AUDIT(), status: "Closed" })
		$("[data-process-audit-close]").click()
		await flush()
		$("[data-process-audit-confirm]").click()
		await flush()
		expect(closeProcessAudit).toHaveBeenCalledWith("PA-0001")
		expect($("[data-process-audit-status]").textContent.trim()).toBe("Closed")
		// A closed audit takes no new finding and cannot close again.
		expect($("[data-process-audit-add-finding]")).toBeNull()
		expect($("[data-process-audit-close]")).toBeNull()
	})

	it("disables Close with a hint while findings are pending", async () => {
		await render(AUDIT(), AUDITOR)
		expect($("[data-process-audit-close]").disabled).toBe(true)
		const hint = $("[data-process-audit-close-hint]")
		expect(hint.textContent).toBe("Close all findings first")
		expect(hint.parentElement.contains($("[data-process-audit-close]"))).toBe(true)
		expect(hint.parentElement.contains($("[data-process-audit-download]"))).toBe(false)
	})

	it("re-reads on a live finding change and opens a finding", async () => {
		await render(AUDIT())
		live["EYP Audit Finding"]()
		await flush()
		expect(getProcessAudit).toHaveBeenCalledTimes(2)
		$("[data-process-audit-finding=F-1]").click()
		await flush()
		expect(getFinding).toHaveBeenCalledWith("F-1")
	})
})
