// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { computed, createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import {
	addLocation,
	closeInventoryAudit,
	downloadInventoryReport,
	getCompanyLocations,
	getInventoryAudit,
	getInventoryAuditSummary,
	markLocationNotAudited,
	removeLocation,
	reopenLocation,
	startInventoryAudit,
} from "@/api/audit"
import { can } from "@/permissions"
import InventoryAuditDetailDialog from "./InventoryAuditDetailDialog.vue"

vi.mock("@/api/audit", () => ({
	getInventoryAudit: vi.fn(),
	removeLocation: vi.fn(),
	addLocation: vi.fn(),
	getCompanyLocations: vi.fn(),
	markLocationNotAudited: vi.fn(),
	reopenLocation: vi.fn(),
	searchAuditStaff: vi.fn(() => Promise.resolve([])),
	setLocationStaff: vi.fn(),
	startInventoryAudit: vi.fn(),
	closeInventoryAudit: vi.fn(),
	getInventoryAuditSummary: vi.fn(),
	downloadInventoryReport: vi.fn(),
}))
const push = vi.fn()
vi.mock("vue-router", async (original) => ({ ...(await original()), useRouter: () => ({ push }) }))
const live = vi.hoisted(() => ({ doctype: "", onChange: null }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => Object.assign(live, { doctype, onChange }) }))
vi.mock("@/permissions", () => ({ can: vi.fn() }))
vi.mock("@/composables/useRouteDocument", () => ({ useRouteDocument: () => ({ name: computed(() => "IA-2026-11"), isOpen: ref(true), close: vi.fn() }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))

const audit = (canManage) => ({
	name: "IA-2026-11",
	period: "November 2026",
	month: "November",
	year: 2026,
	status: "Audit Created",
	location_count: 2,
	assigned_location_count: 1,
	can_manage: canManage,
	can_add_location: canManage,
	locations: [
		{ supplier: "SUP-1", supplier_name: "Tiruppur Unit", assignees: [{ user: "anu@x.in", full_name: "Anu", email: "anu@x.in", mobile_no: "" }, { user: "bala@x.in", full_name: "", email: "bala@x.in", mobile_no: "" }] },
		{ supplier: "SUP-2", supplier_name: "Erode Godown", assignees: [] },
	],
})
let app, container
const flush = async () => {
	for (let index = 0; index < 4; index++) await nextTick()
}

async function render(canManage, allowed = canManage, reply = audit(canManage)) {
	getInventoryAudit.mockResolvedValue(reply)
	can.mockReturnValue(allowed)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(InventoryAuditDetailDialog).use(createPinia())
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Inventory Audit detail", () => {
	it("re-reads the open audit when another manager starts it", async () => {
		await render(true, true, { ...audit(true), status: "Staff Assigned" })
		expect(live.doctype).toBe("EYP Inventory Audit")
		getInventoryAudit.mockResolvedValue({ ...audit(true), status: "Audit Started" })
		live.onChange()
		await flush()
		expect(getInventoryAudit).toHaveBeenCalledTimes(2)
		expect(container.querySelector("[data-audit-status]").textContent.trim()).toBe("Audit Started")
	})

	it("shows the period, status and each location with its staff", async () => {
		await render(false)
		expect(getInventoryAudit).toHaveBeenCalledWith("IA-2026-11")
		expect(container.querySelector("[data-inventory-audit-detail]").textContent).toContain("November 2026")
		expect(container.querySelector("[data-audit-status]").textContent.trim()).toBe("Audit Created")
		expect(container.querySelector("[data-audit-location=SUP-1]").textContent).toContain("Tiruppur Unit")
		expect(container.querySelector("[data-audit-location=SUP-1] [data-audit-assignees]").textContent.trim()).toBe("Anu, bala@x.in")
		expect(container.querySelector("[data-audit-location=SUP-2] [data-audit-assignees]").textContent.trim()).toBe("No staff assigned")
	})

	it("hides Assign staff and Remove when the user cannot manage the audit", async () => {
		await render(false)
		expect(container.querySelectorAll("[data-audit-assign], [data-audit-remove]")).toHaveLength(0)
	})

	it("lets a manager assign staff and remove a location after confirming", async () => {
		await render(true)
		expect(container.querySelectorAll("[data-audit-assign]")).toHaveLength(2)
		container.querySelector("[data-audit-location=SUP-1] [data-audit-assign]").click()
		await flush()
		expect(container.querySelector("[data-audit-staff-picker]")).not.toBeNull()

		const after = { ...audit(true), locations: [audit(true).locations[0]], location_count: 1, status: "Staff Assigned" }
		removeLocation.mockResolvedValue(after)
		container.querySelector("[data-audit-location=SUP-2] [data-audit-remove]").click()
		await nextTick()
		expect(removeLocation).not.toHaveBeenCalled()
		expect(container.querySelector("[data-audit-remove-message]").textContent).toContain("Erode Godown")
		container.querySelector("[data-audit-remove-confirm]").click()
		await flush()
		expect(removeLocation).toHaveBeenCalledWith("IA-2026-11", "SUP-2")
		expect(container.querySelector("[data-audit-location=SUP-2]")).toBeNull()
		expect(container.querySelector("[data-audit-status]").textContent.trim()).toBe("Staff Assigned")
	})

	it("shows Start Audit only when the server allows it, then starts after confirming", async () => {
		await render(true, true, { ...audit(true), status: "Staff Assigned", assigned_location_count: 2, can_start: false })
		expect(container.querySelector("[data-audit-start]")).toBeNull()
		app.unmount()
		container.remove()

		await render(true, true, { ...audit(true), status: "Staff Assigned", can_start: true })
		expect(container.querySelector("[data-audit-close]")).toBeNull()
		const started = { ...started_audit(), can_close: false }
		startInventoryAudit.mockResolvedValue(started)
		container.querySelector("[data-audit-start]").click()
		await nextTick()
		expect(startInventoryAudit).not.toHaveBeenCalled()
		container.querySelector("[data-audit-confirm]").click()
		await flush()
		expect(startInventoryAudit).toHaveBeenCalledWith("IA-2026-11")
		expect(container.querySelector("[data-audit-status]").textContent.trim()).toBe("Audit Started")
		expect(container.querySelector("[data-audit-start]")).toBeNull()
		expect(container.querySelectorAll("[data-audit-assign], [data-audit-remove]")).toHaveLength(0)
	})

	it("lists a started audit's locations with status, answered count and opens the checklist page", async () => {
		await render(true, true, started_audit())
		const first = container.querySelector("[data-audit-location=SUP-1]")
		expect(first.querySelector("[data-audit-location-status]").textContent.trim()).toBe("Closed")
		expect(first.querySelector("[data-audit-progress]").textContent).toContain("13/13 answered")
		expect(first.querySelector("[data-audit-progress]").textContent).toContain("L2")
		expect(container.querySelector("[data-audit-location=SUP-2] [data-audit-progress]").textContent).toContain("4/13 answered")
		expect(container.querySelectorAll("[data-audit-location] [data-audit-report]")).toHaveLength(2)
		expect(container.querySelector("[data-audit-report-all]")).not.toBeNull()
		container.querySelector("[data-audit-location=SUP-2]").click()
		expect(push).toHaveBeenCalledWith({ name: "inventory-audit-location", params: { name: "IA-2026-11", supplier: "SUP-2" } })
	})

	it("opens a location's report page from its Report button; Download all downloads at once", async () => {
		downloadInventoryReport.mockResolvedValue()
		await render(true, true, started_audit())
		container.querySelector("[data-audit-location=SUP-1] [data-audit-report]").click()
		await flush()
		expect(push).toHaveBeenCalledTimes(1)
		expect(push).toHaveBeenCalledWith({ name: "inventory-audit-report", params: { name: "IA-2026-11", supplier: "SUP-1" } })
		expect(downloadInventoryReport).not.toHaveBeenCalled()

		container.querySelector("[data-audit-report-all]").click()
		await flush()
		expect(downloadInventoryReport).toHaveBeenCalledWith({ name: "IA-2026-11", supplier: undefined, period: "November 2026", locationName: "" })
		expect(push).toHaveBeenCalledTimes(1)
	})

	it("shows Close Audit by can_close and closes after confirming", async () => {
		await render(true, true, { ...started_audit(), can_close: true })
		closeInventoryAudit.mockResolvedValue({ ...started_audit(), status: "Audit Closed", can_close: false })
		container.querySelector("[data-audit-close]").click()
		await nextTick()
		container.querySelector("[data-audit-confirm]").click()
		await flush()
		expect(closeInventoryAudit).toHaveBeenCalledWith("IA-2026-11")
		expect(container.querySelector("[data-audit-status]").textContent.trim()).toBe("Audit Closed")
		expect(container.querySelector("[data-audit-close]")).toBeNull()
	})

	it("tells YRP Staff they see only their locations", async () => {
		await render(false, false, { ...started_audit(), can_manage: false, my_locations_only: true })
		expect(container.querySelector("[data-audit-my-locations]")).not.toBeNull()
		expect(container.querySelector("[data-audit-start], [data-audit-close]")).toBeNull()
	})

	it("lets a manager add a company location not yet in the audit before the start", async () => {
		getCompanyLocations.mockResolvedValue([
			{ name: "SUP-1", supplier_name: "Tiruppur Unit" },
			{ name: "SUP-2", supplier_name: "Erode Godown" },
			{ name: "SUP-3", supplier_name: "Salem Store" },
		])
		await render(true)
		container.querySelector("[data-audit-add-location-open]").click()
		await flush()
		expect(getCompanyLocations).toHaveBeenCalled()
		expect([...container.querySelectorAll("[data-audit-add-location-option]")].map((option) => option.dataset.auditAddLocationOption)).toEqual(["SUP-3"])
		const save = container.querySelector("[data-audit-add-location-save]")
		expect(save.disabled).toBe(true)
		const radio = container.querySelector("[data-audit-add-location-option=SUP-3] input")
		radio.checked = true
		radio.dispatchEvent(new Event("change"))
		await flush()
		const after = audit(true)
		after.locations = [...after.locations, { supplier: "SUP-3", supplier_name: "Salem Store", assignees: [] }]
		addLocation.mockResolvedValue({ ...after, location_count: 3 })
		save.click()
		await flush()
		expect(addLocation).toHaveBeenCalledWith("IA-2026-11", "SUP-3")
		expect(container.querySelector("[data-audit-location=SUP-3]")).not.toBeNull()
		expect(container.querySelector("[data-audit-add-location]")).toBeNull()
	})

	it("shows Add location only to managers while the audit is created or staff assigned", async () => {
		await render(true, true, { ...audit(true), status: "Staff Assigned" })
		expect(container.querySelector("[data-audit-add-location-open]")).not.toBeNull()
		app.unmount()
		container.remove()

		await render(false)
		expect(container.querySelector("[data-audit-add-location-open]")).toBeNull()
		app.unmount()
		container.remove()

		await render(true, true, started_audit())
		expect(container.querySelector("[data-audit-add-location-open]")).toBeNull()
	})

	it("lets a manager mark an open location of a started audit not audited, with a reason", async () => {
		await render(true, true, started_audit())
		expect(container.querySelectorAll("[data-audit-not-audited]")).toHaveLength(1)
		expect(container.querySelector("[data-audit-location=SUP-1] [data-audit-not-audited]")).toBeNull()
		container.querySelector("[data-audit-location=SUP-2] [data-audit-not-audited]").click()
		await flush()
		expect(push).not.toHaveBeenCalled()
		expect(container.querySelector("[data-audit-reason-message]").textContent).toContain("Erode Godown")
		const confirm = container.querySelector("[data-audit-reason-confirm]")
		expect(confirm.disabled).toBe(true)
		const reason = container.querySelector("textarea[data-audit-reason]")
		reason.value = "Godown shut for flood repairs"
		reason.dispatchEvent(new Event("input"))
		await flush()
		const marked = started_audit()
		marked.locations[1] = { ...marked.locations[1], status: "Not Audited", can_mark_not_audited: false, current_level: null, score: null, not_audited_reason: "Godown shut for flood repairs" }
		markLocationNotAudited.mockResolvedValue({})
		getInventoryAudit.mockResolvedValue({ ...marked, can_close: true })
		confirm.click()
		await flush()
		await flush()
		expect(markLocationNotAudited).toHaveBeenCalledWith("IA-2026-11", "SUP-2", "Godown shut for flood repairs")
		const row = container.querySelector("[data-audit-location=SUP-2]")
		expect(row.querySelector("[data-audit-location-status]").textContent.trim()).toBe("Not Audited")
		expect(row.querySelector("[data-audit-progress]").textContent).toContain("Not audited")
		expect(row.querySelector("[data-audit-progress]").textContent).toContain("Godown shut for flood repairs")
		expect(row.querySelector("[data-audit-not-audited]")).toBeNull()
		expect(row.querySelector("[data-audit-location-reopen]")).not.toBeNull()
		expect(container.querySelector("[data-audit-reason-dialog]")).toBeNull()
		expect(container.querySelector("[data-inventory-audit-detail]").textContent).toContain("2/2")
		expect(container.querySelector("[data-audit-close]")).not.toBeNull()
	})

	it("reopens a Not Audited location with a reason", async () => {
		const marked = started_audit()
		marked.locations[1] = { ...marked.locations[1], status: "Not Audited", can_mark_not_audited: false, current_level: null, score: null }
		await render(true, true, marked)
		container.querySelector("[data-audit-location=SUP-2] [data-audit-location-reopen]").click()
		await flush()
		const reason = container.querySelector("textarea[data-audit-reason]")
		reason.value = "Godown open again"
		reason.dispatchEvent(new Event("input"))
		await flush()
		reopenLocation.mockResolvedValue({})
		getInventoryAudit.mockResolvedValue(started_audit())
		container.querySelector("[data-audit-reason-confirm]").click()
		await flush()
		expect(reopenLocation).toHaveBeenCalledWith("IA-2026-11", "SUP-2", "Godown open again")
		expect(container.querySelector("[data-audit-location=SUP-2] [data-audit-location-status]").textContent.trim()).toBe("Open")
	})

	it("closes the reason dialog once the action succeeds, even when the audit cannot be read again", async () => {
		await render(true, true, started_audit())
		container.querySelector("[data-audit-location=SUP-2] [data-audit-not-audited]").click()
		await flush()
		const reason = container.querySelector("textarea[data-audit-reason]")
		reason.value = "Godown shut"
		reason.dispatchEvent(new Event("input"))
		await flush()
		markLocationNotAudited.mockResolvedValue({})
		getInventoryAudit.mockRejectedValue(new Error("Network down"))
		container.querySelector("[data-audit-reason-confirm]").click()
		await flush()
		expect(markLocationNotAudited).toHaveBeenCalledTimes(1)
		expect(container.querySelector("[data-audit-reason-dialog]")).toBeNull()
	})

	it("hides the not audited and reopen actions from non-managers and in a closed audit", async () => {
		const notManaged = (reply) => ({ ...reply, can_manage: false, can_reopen: false, locations: reply.locations.map((location) => ({ ...location, can_mark_not_audited: false })) })
		await render(false, false, notManaged(started_audit()))
		expect(container.querySelector("[data-audit-not-audited], [data-audit-location-reopen]")).toBeNull()
		app.unmount()
		container.remove()

		await render(true, true, notManaged({ ...started_audit(), status: "Audit Closed" }))
		expect(container.querySelector("[data-audit-not-audited], [data-audit-location-reopen]")).toBeNull()
	})

	it("shows a Not Audited location in the summary as a muted chip without breaking on nulls", async () => {
		getInventoryAuditSummary.mockResolvedValue({
			name: "IA-2026-11",
			period: "November 2026",
			levels: [{ level_no: 1, level_name: "Declared" }, { level_no: 2, level_name: "Located" }],
			locations: [
				{ supplier: "SUP-1", supplier_name: "Tiruppur Unit", percents: [100, 83], current_level: 2, score: 91, previous_score: null, change: null, rank: 1, auditors: [], remarks: [] },
				{ supplier: "SUP-2", supplier_name: "Erode Godown", status: "Not Audited", percents: [null, null], current_level: null, score: null, previous_score: 40, change: null, rank: null, auditors: [], remarks: [] },
			],
			// The history leaves out a Not Audited location's audits.
			history: [{ supplier: "SUP-2", supplier_name: "Erode Godown", months: [{ period: "October 2026", current_level: 2, score: 40 }] }],
		})
		await render(true, true, started_audit())
		container.querySelector("[data-audit-view=summary]").click()
		await flush()
		const row = container.querySelector("[data-audit-level-row=SUP-2]")
		expect(row.querySelector("[data-audit-current-level] [data-audit-not-audited]").textContent.trim()).toBe("Not audited")
		expect(row.querySelector("[data-audit-score]").textContent.trim()).toBe("–")
		expect(row.querySelector("[data-audit-rank]").textContent.replace(/\s+/g, " ").trim()).toBe("–")
		// Ranks count the ranked locations only.
		expect(container.querySelector("[data-audit-level-row=SUP-1] [data-audit-rank]").textContent.replace(/\s+/g, " ").trim()).toBe("1 of 1")
		expect(container.querySelector("[data-audit-level-row=SUP-1] [data-audit-not-audited]")).toBeNull()
		const history = container.querySelector("[data-audit-history-row=SUP-2]")
		expect(history.textContent).toContain("October 2026")
		expect(history.textContent).not.toContain("November 2026")
	})

	it("shows the summary: level % with colour bands, current level, score, change and rank, and the last audits", async () => {
		getInventoryAuditSummary.mockResolvedValue({
			name: "IA-2026-11",
			period: "November 2026",
			levels: [{ level_no: 1, level_name: "Declared" }, { level_no: 2, level_name: "Located" }, { level_no: 3, level_name: "Reconciled" }],
			locations: [
				{ supplier: "SUP-1", supplier_name: "Tiruppur Unit", percents: [100, 83, null], current_level: 2, score: 61, previous_score: 50, change: 11, rank: 1, auditors: ["Anu"], remarks: [] },
				{ supplier: "SUP-2", supplier_name: "Erode Godown", percents: [67, 40, null], current_level: 1, score: 36, previous_score: 40, change: -4, rank: 2, auditors: ["Bala"], remarks: [] },
			],
			history: [{ supplier: "SUP-1", supplier_name: "Tiruppur Unit", months: [{ period: "October 2026", current_level: 1, score: 50 }, { period: "November 2026", current_level: 2, score: 61 }] }],
		})
		await render(true, true, started_audit())
		container.querySelector("[data-audit-view=summary]").click()
		await flush()
		expect(getInventoryAuditSummary).toHaveBeenCalledWith("IA-2026-11")
		const row = container.querySelector("[data-audit-level-row=SUP-1]")
		expect([...row.querySelectorAll("[data-audit-percent]")].map((cell) => [cell.textContent.trim(), cell.dataset.auditPercent])).toEqual([
			["100%", "green"],
			["83%", "green"],
			["–", "nil"],
		])
		expect(row.querySelector("[data-audit-current-level]").textContent.trim()).toBe("L2")
		expect(row.querySelector("[data-audit-score]").textContent.trim()).toBe("61%")
		expect(row.querySelector("[data-audit-change]").textContent.trim()).toBe("▲ +11%")
		expect(row.querySelector("[data-audit-rank]").textContent.replace(/\s+/g, " ").trim()).toBe("1 of 2")
		const second = container.querySelector("[data-audit-level-row=SUP-2]")
		expect(second.querySelector("[data-audit-current-level]").textContent.trim()).toBe("L1")
		expect(second.querySelector("[data-audit-change]").textContent.trim()).toBe("▼ -4%")
		expect([...second.querySelectorAll("[data-audit-percent]")].map((cell) => cell.dataset.auditPercent)).toEqual(["orange", "red", "nil"])
		const history = container.querySelector("[data-audit-history-row=SUP-1]").textContent
		expect(history).toContain("October 2026")
		expect(history).toContain("Current level")
		expect(history).not.toContain("Level reached")
	})
})

function started_audit() {
	return {
		...audit(true),
		status: "Audit Started",
		assigned_location_count: 2,
		started_on: "2026-11-02 10:00:00",
		can_add_location: false,
		can_start: false,
		can_close: false,
		can_reopen: true,
		my_locations_only: false,
		locations: [
			{ ...audit(true).locations[0], status: "Closed", answered_count: 13, question_count: 13, can_work: true, can_mark_not_audited: false, current_level: 2, score: 61 },
			{ ...audit(true).locations[1], assignees: [{ user: "bala@x.in", full_name: "Bala" }], status: "Open", answered_count: 4, question_count: 13, can_work: true, can_mark_not_audited: true, current_level: null, score: null },
		],
	}
}
