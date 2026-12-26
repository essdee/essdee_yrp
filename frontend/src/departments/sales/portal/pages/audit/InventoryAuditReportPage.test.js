// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import { downloadInventoryReport, getLocationReport } from "@/api/audit"
import { handleApiError } from "@/api/client"
import { notifyError } from "@/api/notify"
import InventoryAuditReportPage from "./InventoryAuditReportPage.vue"

vi.mock("@/api/audit", () => ({ getLocationReport: vi.fn(), downloadInventoryReport: vi.fn(), saveSampleCount: vi.fn(), deleteSampleCount: vi.fn() }))
const live = vi.hoisted(() => ({}))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => (live[doctype] = onChange) }))
vi.mock("@/api/client", () => ({ handleApiError: vi.fn() }))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
const push = vi.fn()
const back = vi.fn()
vi.mock("vue-router", () => ({ useRoute: () => ({ params: { name: "IA-2026-11", supplier: "SUP-1" } }), useRouter: () => ({ push, back }) }))

function report(overrides = {}) {
	return {
		name: "IA-2026-11",
		title: "Essdee Physical Stock Verification Report",
		period: "November 2026",
		audit_status: "Audit Started",
		status: "Closed",
		supplier: "SUP-1",
		supplier_name: "Tiruppur Unit",
		ref_no: "SD/PSV/202611/TU",
		month: "November 2026",
		company: "Essdee",
		current_level: 2,
		current_level_label: "L2",
		score: 58,
		percents_line: "L1 Declared: 100% · L2 Located: 75% · L3 Reconciled: not started",
		conclusion: "Level 2 not completed (75%). Level 3 not completed (not audited).",
		auditors: ["Anu", "Bala"],
		no_reference: "No reference attached",
		sample_counts: [{ no: 1, name: "SC-1", lot_number: "LOT-1", item_description: "Shirt 40", system_qty: 20, physical_qty: 18, variance: -2, remarks: "" }],
		not_done: ["2.2 Stock tagged"],
		sections: [
			{
				label: "L1 Declared",
				level_no: 1,
				level_name: "Declared",
				percent: 100,
				percent_label: "100%",
				rows: [{ sno: "1.0", question: "Is the list complete?", status: "Complete", comments: "", references: [] }],
				remark: "Level 1 completed.",
			},
			{
				label: "L2 Located",
				level_no: 2,
				level_name: "Located",
				percent: 75,
				percent_label: "75%",
				rows: [
					{ sno: "2.1", question: "Bin cards available", status: "Partial", comments: "Cards missing on rack 4", references: [{ file_name: "rack.jpg", url: "https://x/files/rack.jpg" }] },
					{ sno: "2.2", question: "Stock tagged", status: "Not Done", comments: "No comment written", references: [] },
					{ sno: "2.3", question: "Aisles clear", status: "Complete", comments: "Cleared on visit", references: [] },
				],
				remark: "Level 2 not completed (75%).",
			},
			{ label: "L3 Reconciled", level_no: 3, level_name: "Reconciled", percent: null, percent_label: "not audited", rows: [], remark: "Level 3 not completed (not audited)." },
		],
		...overrides,
	}
}

let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const find = (selector) => container.querySelector(selector)
const text = (selector) => find(selector).textContent.replace(/\s+/g, " ").trim()

async function render(reply = report()) {
	if (reply instanceof Error) getLocationReport.mockRejectedValue(reply)
	else getLocationReport.mockResolvedValue(reply)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(InventoryAuditReportPage).use(createPinia())
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Inventory audit location report page", () => {
	it("shows the header and the summary card", async () => {
		await render()
		expect(getLocationReport).toHaveBeenCalledWith("IA-2026-11", "SUP-1")
		expect(find("h1").textContent.trim()).toBe("Stock Verification Report")
		expect(text("[data-audit-report-subtitle]")).toBe("Tiruppur Unit · November 2026")
		expect(text("[data-audit-report-ref]")).toBe("Ref. SD/PSV/202611/TU")
		expect(text("[data-audit-report-status]")).toBe("Closed")
		expect(find("[data-audit-report-status]").className).toContain("bg-surface-green-1")
		expect(text("[data-audit-report-location]")).toBe("Tiruppur Unit")
		expect(text("[data-audit-report-month]")).toBe("November 2026")
		expect(text("[data-audit-report-current-level]")).toBe("L2")
		expect(find("[data-audit-report-current-level]").className).toContain("bg-accent")
		expect(text("[data-audit-report-auditors]")).toBe("Anu, Bala")
		expect(text("[data-audit-report-to]")).toBe("To the Head of Tiruppur Unit — physical stock verification for November 2026.")
	})

	it("shows an open location in its status colour and the server's current level label", async () => {
		await render(report({ status: "Open", current_level_label: "All levels completed" }))
		expect(find("[data-audit-report-status]").dataset.indicator).toBe("orange")
		expect(text("[data-audit-report-current-level]")).toBe("All levels completed")
		expect(find("[data-audit-report-not-audited]")).toBeNull()
	})

	it("draws one bar per level, green at 100% and red below", async () => {
		await render()
		const rows = [...container.querySelectorAll("[data-audit-report-level-row]")]
		expect(rows.map((row) => [row.firstElementChild.textContent.trim(), row.querySelector("[data-audit-report-level-percent]").textContent.trim()])).toEqual([
			["L1 Declared", "100%"],
			["L2 Located", "75%"],
			["L3 Reconciled", "–"],
		])
		const bars = rows.map((row) => row.querySelector("[data-audit-report-bar]"))
		expect(bars.map((bar) => bar.style.width)).toEqual(["100%", "75%", "0%"])
		expect(bars[0].className).toContain("bg-surface-green-3")
		expect(bars[1].className).toContain("bg-surface-orange-3")
		expect(rows[0].querySelector("[data-audit-report-level-percent]").className).toContain("text-ink-green-3")
		expect(rows[1].querySelector("[data-audit-report-level-percent]").className).toContain("text-ink-orange-3")
	})

	it("lists each level's questions with their remarks and status pills", async () => {
		await render()
		const level = find("[data-audit-report-section='2']")
		expect(level.querySelector("h2").textContent.trim()).toBe("L2 · Located")
		expect(level.querySelector("[data-audit-report-section-percent]").textContent.trim()).toBe("75%")
		expect(level.querySelector("[data-audit-report-section-percent]").className).toContain("bg-surface-orange-1")
		expect(find("[data-audit-report-section='1'] [data-audit-report-section-percent]").className).toContain("bg-surface-green-1")
		expect([...level.querySelectorAll("[data-audit-report-row]")].map((row) => [
			row.dataset.auditReportRow,
			row.querySelector("[data-audit-report-question]").textContent.trim(),
			row.querySelector("[data-audit-report-comments]").textContent.trim(),
			row.querySelector("[data-audit-report-pill]").textContent.trim(),
		])).toEqual([
			["2.1", "Bin cards available", "Cards missing on rack 4", "Partial"],
			["2.2", "Stock tagged", "No comment written", "Not Done"],
			["2.3", "Aisles clear", "Cleared on visit", "Complete"],
		])
		const pill = (status) => level.querySelector(`[data-audit-report-pill='${status}']`)
		expect(pill("Complete").className).toContain("bg-surface-green-1")
		expect(pill("Partial").className).toContain("bg-surface-amber-1")
		expect(pill("Not Done").className).toContain("bg-surface-red-1")
		expect(pill("Complete").className).toContain("rounded-full")
		expect(pill("Complete").className).toContain("self-start")
		expect(pill("Partial").querySelector("[data-icon-fill]")).not.toBeNull()
		expect(pill("Partial").querySelector("svg").getAttribute("width")).toBe("12")
		expect(level.querySelector("[data-audit-report-references]").textContent.trim()).toBe("1 proof")
		expect(text("[data-audit-report-section='2'] [data-audit-report-remark]")).toBe("Level 2 not completed (75%).")
		expect(find("[data-audit-report-section='2'] [data-audit-report-remark]").className).toContain("bg-surface-gray-1")
		const complete = find("[data-audit-report-row='1.0']")
		expect(complete.querySelector("[data-audit-report-question]").textContent).toBe("Is the list complete?")
		expect(complete.querySelector("[data-audit-report-comments]")).toBeNull()
	})

	it("shows every level on its own, with no stopped level after one not completed", async () => {
		await render()
		const third = find("[data-audit-report-section='3']")
		expect(third.className).not.toContain("opacity-70")
		expect(text("[data-audit-report-section='3'] [data-audit-report-no-rows]")).toBe("Not audited.")
		const remark = third.querySelector("[data-audit-report-remark]")
		expect(remark.textContent.trim()).toBe("Level 3 not completed (not audited).")
		expect(remark.className).toContain("bg-surface-gray-1")
		expect(container.textContent).not.toContain("stopped")
	})

	it("shows the sample count read only and re-reads the report on its list_update", async () => {
		await render()
		const section = find("[data-audit-sample-count]")
		expect(section.querySelector("[data-audit-sample-item]").textContent).toBe("Shirt 40")
		expect(section.querySelector("[data-audit-sample-variance]").textContent.trim()).toBe("Difference -2")
		expect(section.querySelector("[data-audit-sample-add], [data-audit-sample-edit]")).toBeNull()
		live["EYP Inventory Audit Sample Count"]()
		await flush()
		expect(getLocationReport).toHaveBeenCalledTimes(2)
	})

	it("ends with Before you leave: the Not Done list and three sign-offs with name, signature and date", async () => {
		await render()
		const block = find("[data-audit-report-signatures]")
		expect(block.textContent).toContain("Before you leave")
		expect(text("[data-audit-report-not-done]")).toBe("2.2 Stock tagged")
		const blocks = [...block.querySelectorAll("[data-audit-signature]")]
		expect(blocks.map((item) => [item.dataset.auditSignature, item.querySelector("p").textContent.trim()])).toEqual([
			["auditor", "Audit Person"],
			["in-charge", "Store In-charge (acknowledged)"],
			["head", "Department Head (acknowledged)"],
		])
		const fields = (item) => [...item.querySelectorAll("[data-audit-signature-field]")].map((field) => field.textContent.replace(/\s+/g, " ").trim())
		expect(fields(blocks[0])).toEqual(["Name: Anu, Bala", "Signature:", "Date:"])
		expect(fields(blocks[2])).toEqual(["Name:", "Signature:", "Date:"])
	})

	it("downloads this location's PDF from the bottom button", async () => {
		downloadInventoryReport.mockResolvedValue()
		await render()
		const button = find("[data-audit-report-download]")
		expect(button.textContent.trim()).toBe("Download PDF")
		button.click()
		await flush()
		expect(downloadInventoryReport).toHaveBeenCalledWith({ name: "IA-2026-11", supplier: "SUP-1", period: "November 2026", locationName: "Tiruppur Unit" })

		const failure = new Error("Not permitted")
		downloadInventoryReport.mockRejectedValue(failure)
		button.click()
		await flush()
		expect(handleApiError).toHaveBeenCalledWith(failure)
	})

	it("shows the error when the report cannot be read, without the download button", async () => {
		await render(new Error("SUP-2 is not a location of November 2026 or you are not assigned to it."))
		expect(find("[role=alert]").textContent).toContain("you are not assigned to it")
		expect(notifyError).toHaveBeenCalled()
		expect(find("[data-audit-report-download]")).toBeNull()
	})

	it("goes back to the checklist on a direct visit", async () => {
		await render()
		find("[data-audit-back]").click()
		expect(push).toHaveBeenCalledWith({ name: "inventory-audit-location", params: { name: "IA-2026-11", supplier: "SUP-1" } })
		expect(back).not.toHaveBeenCalled()
	})

	it("offers one Download PDF for a closed location", async () => {
		await render(report({ status: "Closed" }))
		expect(container.querySelectorAll("footer a, footer button")).toHaveLength(1)
		expect(text("[data-audit-report-download]")).toBe("Download PDF")
	})

	it("shows a Not Audited location's status muted", async () => {
		await render(report({ status: "Not Audited", current_level: null, current_level_label: "Not audited", score: null, not_audited_reason: "Store shut" }))
		expect(text("[data-audit-report-status]")).toBe("Not Audited")
		expect(find("[data-audit-report-status]").dataset.indicator).toBe("gray")
		expect(text("[data-audit-report-current-level]")).toBe("Not audited")
		expect(text("[data-audit-report-not-audited]")).toBe("Not audited: Store shut")
	})
})
