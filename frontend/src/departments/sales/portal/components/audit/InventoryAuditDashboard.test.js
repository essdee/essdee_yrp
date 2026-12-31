// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { getInventoryDashboard } from "@/api/audit"
import InventoryAuditDashboard from "./InventoryAuditDashboard.vue"

vi.mock("@/api/audit", () => ({ getInventoryDashboard: vi.fn() }))
const live = vi.hoisted(() => ({ doctype: "", onChange: null }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => Object.assign(live, { doctype, onChange }) }))

const NOVEMBER = { name: "INV-AUD-2026-11", month: "November", year: 2026, period: "November 2026", status: "Audit Started" }
const OCTOBER = { name: "INV-AUD-2026-10", month: "October", year: 2026, period: "October 2026", status: "Audit Closed" }
const LEVELS = [1, 2, 3, 4, 5].map((level_no) => ({ level_no, level_name: `Level ${level_no}` }))

const dashboard = (current = NOVEMBER) => ({
	periods: [NOVEMBER, OCTOBER],
	current: { ...current, locations_total: 2, locations_closed: 1 },
	previous: current === NOVEMBER ? OCTOBER : null,
	levels: LEVELS,
	kpis: {
		average_score: 70,
		previous_average_score: 64,
		average_change: 6,
		level_counts: [
			{ current_level: 1, count: 1 },
			{ current_level: 2, count: 0 },
			{ current_level: 3, count: 1 },
			{ current_level: 4, count: 0 },
			{ current_level: 5, count: 0 },
			{ current_level: null, count: 0 },
		],
		top_current_level: 3,
		declined: 1,
		improved: 1,
	},
	locations: [
		{ supplier: "SUP-1", supplier_name: "Tiruppur Unit", auditors: ["Anu"], percents: [100, 100, 80, 40, null], current_level: 3, score: 64, previous_score: 50, change: 14, rank: 1 },
		{ supplier: "SUP-2", supplier_name: "Erode Godown", auditors: [], percents: [50, null, null, null, null], current_level: 1, score: 10, previous_score: 30, change: -20, rank: 2 },
	],
	change_l1_l2: [
		{ supplier: "SUP-1", supplier_name: "Tiruppur Unit", previous_period: "October 2026", levels: [{ level_no: 1, level_name: "Level 1", previous: 75, now: 100, change: 25 }, { level_no: 2, level_name: "Level 2", previous: 100, now: 100, change: 0 }] },
		{ supplier: "SUP-2", supplier_name: "Erode Godown", previous_period: "October 2026", levels: [{ level_no: 1, level_name: "Level 1", previous: 100, now: 50, change: -50 }, { level_no: 2, level_name: "Level 2", previous: 60, now: null, change: null }] },
	],
	observations: [
		{ supplier: "SUP-1", kind: "Improved", tone: "improvement", text: "Tiruppur Unit: current level improved from L2 to L3." },
		{ supplier: "SUP-2", kind: "Level dropped", tone: "decline", text: "Erode Godown: current level dropped from L2 to L1." },
		{ supplier: "SUP-2", kind: "Still Not Done", tone: "info", text: "Erode Godown: 2 questions still Not Done since October 2026." },
	],
	trend: {
		months: [OCTOBER, NOVEMBER],
		locations: [
			{
				supplier: "SUP-1",
				supplier_name: "Tiruppur Unit",
				months: [
					{ current_level: 2, score: 50, percents: [100, 75, 50, 25, null] },
					{ current_level: 3, score: 64, percents: [100, 100, 80, 40, null] },
				],
			},
			{ supplier: "SUP-2", supplier_name: "Erode Godown", months: [null, { current_level: 1, score: 10, percents: [50, null, null, null, null] }] },
		],
	},
})

const EMPTY = { periods: [], current: null, previous: null, levels: [], kpis: null, locations: [], change_l1_l2: [], observations: [], trend: { months: [], locations: [] } }

let app, container
const flush = async () => {
	for (let index = 0; index < 4; index++) await nextTick()
}
const text = (selector) => container.querySelector(selector)?.textContent.replace(/\s+/g, " ").trim()
const texts = (selector) => [...container.querySelectorAll(selector)].map((element) => element.textContent.trim())

async function render(reply) {
	getInventoryDashboard.mockResolvedValue(reply)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(InventoryAuditDashboard)
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("InventoryAuditDashboard", () => {
	it("re-reads when an inventory audit changes: the latest audit, or the month the user chose", async () => {
		await render(EMPTY)
		expect(live.doctype).toBe("EYP Inventory Audit")
		getInventoryDashboard.mockResolvedValue(dashboard())
		live.onChange()
		await flush()
		expect(getInventoryDashboard).toHaveBeenLastCalledWith({})
		expect(text("[data-audit-dashboard-period]")).toBe("November 2026")

		getInventoryDashboard.mockResolvedValue(dashboard(OCTOBER))
		const month = container.querySelector("select[data-audit-dashboard-month]")
		month.value = "INV-AUD-2026-10"
		month.dispatchEvent(new Event("change"))
		await flush()
		live.onChange()
		await flush()
		expect(getInventoryDashboard).toHaveBeenLastCalledWith({ month: "October", year: 2026 })
		expect(getInventoryDashboard).toHaveBeenCalledTimes(4)
	})

	it("loads the latest started audit and shows its KPIs, level summary, L1/L2 change, observations and trend", async () => {
		await render(dashboard())
		expect(getInventoryDashboard).toHaveBeenCalledWith({})
		const month = container.querySelector("select[data-audit-dashboard-month]")
		expect([...month.options].map((option) => option.textContent)).toEqual(["", "November 2026", "October 2026"])
		expect(month.value).toBe("INV-AUD-2026-11")
		expect(text("[data-audit-dashboard-period]")).toBe("November 2026")
		expect(container.textContent).toContain("Audit Started")

		expect(text('[data-audit-kpi="score"]')).toContain("70%")
		expect(text("[data-audit-kpi-change]")).toBe("+6 pts vs last month")
		expect(container.querySelector("[data-audit-kpi-change] svg")).not.toBeNull()
		expect(text('[data-audit-kpi="closed"]')).toContain("1/2")
		expect(text('[data-audit-kpi="declined"]')).toContain("1")
		expect(text('[data-audit-kpi="top-level"]')).toContain("Top current levelL3")
		expect(texts("[data-audit-level-count]")).toEqual(["L1 × 1", "L3 × 1"])

		const row = container.querySelector('[data-audit-level-row="SUP-1"]')
		expect([...row.querySelectorAll("[data-audit-percent]")].map((cell) => [cell.textContent.trim(), cell.dataset.auditPercent])).toEqual([
			["100%", "green"],
			["100%", "green"],
			["80%", "green"],
			["40%", "red"],
			["–", "nil"],
		])
		expect(row.querySelector("[data-audit-current-level]").textContent.trim()).toBe("L3")
		expect(row.querySelector("[data-audit-change]").textContent.trim()).toBe("▲ +14%")
		expect(row.querySelector("[data-audit-rank]").textContent.trim()).toBe("1 of 2")
		expect(container.querySelector('[data-audit-level-row="SUP-2"] [data-audit-change]').textContent.trim()).toBe("▼ -20%")

		const change = container.querySelector('[data-audit-change-row="SUP-2"]')
		expect([...change.querySelectorAll("[data-audit-change-delta]")].map((cell) => cell.textContent.trim())).toEqual(["▼ -50%", "–"])
		const levelOne = change.querySelector('[data-audit-change-level="1"]')
		expect([levelOne.querySelector("[data-audit-change-previous]").textContent.trim(), levelOne.querySelector("[data-audit-change-now]").textContent.trim()]).toEqual(["100%", "50%"])

		expect([...container.querySelectorAll("[data-audit-observation]")].map((item) => item.dataset.auditObservation)).toEqual(["improvement", "decline", "info"])
		expect(text("[data-audit-dashboard-observations]")).toContain("2 questions still Not Done")

		expect(texts('[data-audit-trend-row="SUP-1"] [data-audit-trend-level]')).toEqual(["L2", "L3"])
		expect(texts('[data-audit-trend-row="SUP-1"] [data-audit-trend-score]')).toEqual(["50%", "64%"])
		expect(texts('[data-audit-trend-row="SUP-2"] [data-audit-trend-missing]')).toEqual(["–"])
		expect(texts('[data-audit-trend-row="SUP-2"] [data-audit-trend-level]')).toEqual(["L1"])
		expect(container.querySelector("[data-audit-dashboard-empty]")).toBeNull()
	})

	it("draws five level bars per trend month, filled to each level's percent, with the current level marked", async () => {
		await render(dashboard())
		expect(texts("[data-audit-trend-legend] span.font-semibold")).toEqual(["L1", "L2", "L3", "L4", "L5"])
		const cells = container.querySelectorAll('[data-audit-trend-row="SUP-1"] [data-audit-trend-bars]')
		expect(cells).toHaveLength(2)
		const bars = (cell) => [...cell.querySelectorAll("[data-audit-trend-bar]")]
		expect(bars(cells[0]).map((bar) => bar.dataset.level)).toEqual(["1", "2", "3", "4", "5"])
		expect(bars(cells[0]).map((bar) => bar.querySelector("[data-audit-trend-fill]").style.width)).toEqual(["100%", "75%", "50%", "25%", "0%"])
		expect(bars(cells[1]).map((bar) => bar.querySelector("[data-audit-trend-fill]").style.width)).toEqual(["100%", "100%", "80%", "40%", "0%"])
		expect(bars(cells[0]).map((bar) => "current" in bar.dataset)).toEqual([false, true, false, false, false])
		expect(bars(cells[1]).map((bar) => "current" in bar.dataset)).toEqual([false, false, true, false, false])
		const fills = bars(cells[0]).map((bar) => bar.querySelector("[data-audit-trend-fill]").className)
		expect(fills[0]).toContain("bg-surface-green-3")
		expect(fills[1]).toContain("bg-surface-orange-3")
		expect(fills[2]).toContain("bg-surface-red-5")
		expect(fills[3]).toContain("bg-surface-red-5")
		const other = bars(container.querySelector('[data-audit-trend-row="SUP-2"] [data-audit-trend-bars]'))
		expect(other).toHaveLength(5)
		expect(other.map((bar) => "current" in bar.dataset)).toEqual([true, false, false, false, false])
	})

	it("counts a gap by its lowest level not completed and shows all levels completed", async () => {
		const reply = dashboard()
		// L1, L2, L4 and L5 complete, L3 not: L3 is current, not L2.
		reply.locations[0] = { ...reply.locations[0], percents: [100, 100, 50, 100, 100], current_level: 3 }
		reply.locations[1] = { ...reply.locations[1], percents: [100, 100, 100, 100, 100], current_level: null }
		reply.kpis.level_counts = [1, 2, 3, 4, 5, null].map((level) => ({ current_level: level, count: level === 3 || level === null ? 1 : 0 }))
		reply.kpis.top_current_level = null
		reply.trend.locations[1].months[1] = { current_level: null, score: 100, percents: [100, 100, 100, 100, 100] }
		await render(reply)
		expect(text('[data-audit-kpi="top-level"]')).toContain("Top current levelAll levels completed")
		expect(texts("[data-audit-level-count]")).toEqual(["L3 × 1", "All levels completed × 1"])
		expect(container.querySelector('[data-audit-level-row="SUP-1"] [data-audit-current-level]').textContent.trim()).toBe("L3")
		expect(texts('[data-audit-trend-row="SUP-2"] [data-audit-trend-level]')).toEqual(["All"])
		const bars = [...container.querySelectorAll('[data-audit-trend-row="SUP-2"] [data-audit-trend-bar]')]
		expect(bars.some((bar) => "current" in bar.dataset)).toBe(false)
	})

	it("shows a trend month's exact level percents when tapped and hides them on a second tap", async () => {
		await render(dashboard())
		expect(container.querySelector("[data-audit-trend-detail]")).toBeNull()
		const cell = container.querySelectorAll('[data-audit-trend-row="SUP-1"] [data-audit-trend-cell]')[1]
		cell.click()
		await flush()
		expect(texts("[data-audit-trend-detail]")).toEqual(["L1 100 · L2 100 · L3 80 · L4 40 · L5 –"])
		expect(cell.getAttribute("aria-expanded")).toBe("true")
		cell.click()
		await flush()
		expect(container.querySelector("[data-audit-trend-detail]")).toBeNull()
	})

	it("shows a Not Audited location as a muted chip without a score, level or rank", async () => {
		const reply = dashboard()
		reply.current.locations_not_audited = 1
		reply.locations[1] = { ...reply.locations[1], status: "Not Audited", percents: [null, null, null, null, null], current_level: null, score: null, change: null, rank: null }
		// The level counts leave a Not Audited location out.
		reply.kpis.level_counts = reply.kpis.level_counts.map((row) => (row.current_level === 1 ? { ...row, count: 0 } : row))
		// The trend leaves a Not Audited location's month out (null).
		reply.trend.locations[1].months[1] = null
		await render(reply)
		const row = container.querySelector('[data-audit-level-row="SUP-2"]')
		expect(row.querySelector("[data-audit-current-level] [data-audit-not-audited]").textContent.trim()).toBe("Not audited")
		expect(row.querySelector("[data-audit-current-level] [data-audit-not-audited]").className).toContain("text-ink-gray-5")
		expect(row.querySelector("[data-audit-score]").textContent.trim()).toBe("–")
		expect(row.querySelector("[data-audit-change]").textContent.trim()).toBe("–")
		expect(row.querySelector("[data-audit-rank]").textContent.replace(/\s+/g, " ").trim()).toBe("–")
		// Ranks count the ranked locations only.
		expect(container.querySelector('[data-audit-level-row="SUP-1"] [data-audit-rank]').textContent.replace(/\s+/g, " ").trim()).toBe("1 of 1")
		expect([...row.querySelectorAll("[data-audit-percent]")].map((cell) => cell.dataset.auditPercent)).toEqual(["nil", "nil", "nil", "nil", "nil"])
		expect(texts("[data-audit-level-count]")).toEqual(["L3 × 1"])
		expect(text("[data-audit-kpi-not-audited]")).toBe("1 not audited")
		const trend = container.querySelector('[data-audit-trend-row="SUP-2"]')
		expect(texts('[data-audit-trend-row="SUP-2"] [data-audit-trend-missing]')).toEqual(["–", "–"])
		expect(trend.textContent).not.toContain("null")
		expect(container.querySelector('[data-audit-level-row="SUP-1"] [data-audit-not-audited]')).toBeNull()
	})

	it("loads another month with its month and year", async () => {
		await render(dashboard())
		getInventoryDashboard.mockResolvedValue(dashboard(OCTOBER))
		const month = container.querySelector("select[data-audit-dashboard-month]")
		month.value = "INV-AUD-2026-10"
		month.dispatchEvent(new Event("change"))
		await flush()
		expect(getInventoryDashboard).toHaveBeenLastCalledWith({ month: "October", year: 2026 })
		expect(text("[data-audit-dashboard-period]")).toBe("October 2026")
		expect(month.value).toBe("INV-AUD-2026-10")
	})

	it("keeps the shown month when a newer choice wins or a load fails", async () => {
		await render(dashboard())
		const month = container.querySelector("select[data-audit-dashboard-month]")
		let finishOctober
		getInventoryDashboard.mockReturnValueOnce(new Promise((resolve) => (finishOctober = resolve)))
		month.value = "INV-AUD-2026-10"
		month.dispatchEvent(new Event("change"))
		await flush()
		getInventoryDashboard.mockResolvedValueOnce(dashboard())
		month.value = "INV-AUD-2026-11"
		month.dispatchEvent(new Event("change"))
		await flush()
		finishOctober(dashboard(OCTOBER))
		await flush()
		expect(text("[data-audit-dashboard-period]")).toBe("November 2026")
		expect(month.value).toBe("INV-AUD-2026-11")

		getInventoryDashboard.mockRejectedValueOnce(new Error("Network down"))
		month.value = "INV-AUD-2026-10"
		month.dispatchEvent(new Event("change"))
		await flush()
		expect(text("[data-audit-dashboard-period]")).toBe("November 2026")
		expect(month.value).toBe("INV-AUD-2026-11")
		expect(text('[role="alert"]')).toBe("Network down")
	})

	it("says so when no inventory audit has started yet", async () => {
		await render(EMPTY)
		expect(text("[data-audit-dashboard-empty]")).toBe("No inventory audit has started yet")
		expect(container.querySelector("[data-audit-dashboard-kpis]")).toBeNull()
	})

	it("shows the load error", async () => {
		getInventoryDashboard.mockRejectedValue(new Error("Not permitted"))
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(InventoryAuditDashboard)
		app.mount(container)
		await flush()
		expect(text('[role="alert"]')).toBe("Not permitted")
	})
})
