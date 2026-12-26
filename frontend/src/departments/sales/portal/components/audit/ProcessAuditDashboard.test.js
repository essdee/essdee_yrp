// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { getProcessDashboard } from "@/api/audit"
import ProcessAuditDashboard from "./ProcessAuditDashboard.vue"

vi.mock("@/api/audit", () => ({ getProcessDashboard: vi.fn() }))
const live = vi.hoisted(() => ({}))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => (live[doctype] = onChange) }))
const fieldMock = vi.hoisted(() => async () => {
	const { h } = await import("vue")
	return { default: { props: ["modelValue"], emits: ["update:modelValue"], setup: (props, { emit }) => () => h("input", { value: props.modelValue, onInput: (event) => emit("update:modelValue", event.target.value) }) } }
})
vi.mock("@/components/ui/LinkInput.vue", fieldMock)
vi.mock("@/components/ui/DateInput.vue", fieldMock)

const DASHBOARD = {
	cards: { all: 12, pending: 7, overdue: 3, closed: 5, critical_major_open: 4, revenue_at_risk: 12.5, revenue_closed: 2 },
	by_department: [{ department: "Accounts", all: 8, pending: 5, overdue: 2, closed: 3, revenue_at_risk: 10, critical: 1, major: 3, minor: 4 }],
	by_process: [{ process: "Purchase", process_name: "Purchase", all: 12, pending: 7, overdue: 3, closed: 5, revenue_at_risk: 12.5 }],
	by_month: [
		{ month: "2026-10", label: "Oct 2026", all: 4, closed: 1, overdue: 1, revenue_at_risk: 3 },
		{ month: "2026-11", label: "Nov 2026", all: 8, closed: 4, overdue: 2, revenue_at_risk: 9.5 },
	],
	by_risk: [{ risk: "Critical", all: 2, pending: 2, revenue_at_risk: 8 }],
	departments: ["Accounts", "Sales"],
}
let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)
const text = (row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent.trim()).join(" ")

async function render(data = DASHBOARD) {
	getProcessDashboard.mockResolvedValue(data)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(ProcessAuditDashboard).use(createPinia())
	app.mount(container)
	await flush()
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] })
	vi.setSystemTime(new Date(2026, 10, 26))
})
afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.useRealTimers()
	vi.clearAllMocks()
})

describe("Process audit dashboard", () => {
	it("loads this month and shows the cards and the four tables", async () => {
		await render()
		expect(getProcessDashboard).toHaveBeenCalledWith({ from_date: "2026-11-01", to_date: "2026-11-30", department: "", process: "" })
		const month = $("[data-process-dashboard-month]")
		expect([month.tagName, month.value, month.selectedOptions[0].textContent]).toEqual(["SELECT", "2026-11", "Nov 2026"])
		expect([...month.options].some((option) => option.value === "")).toBe(false)
		const cards = [...container.querySelectorAll("[data-process-card]")].map((card) => [card.dataset.processCard, card.querySelector("[data-process-card-value]").textContent])
		expect(cards).toEqual([
			["all", "12"],
			["pending", "7"],
			["overdue", "3"],
			["closed", "5"],
			["critical_major_open", "4"],
			["revenue_at_risk", "₹12.5 L"],
			["revenue_closed", "₹2 L"],
		])
		expect([...container.querySelectorAll("[data-process-table]")].map((table) => table.dataset.processTable)).toEqual(["department", "process", "month", "risk"])
		expect(text($("[data-process-table=department] [data-process-table-row]"))).toBe("Accounts 8 5 2 3 ₹10 L 134")
		expect([...$("[data-process-table=department] [data-process-table-risks]").querySelectorAll("[data-indicator]")].map((chip) => [chip.title, chip.dataset.indicator])).toEqual([
			["Critical", "red"],
			["Major", "orange"],
			["Minor", "gray"],
		])
		expect([...container.querySelectorAll("[data-process-table=month] [data-process-table-row]")].map(text)).toEqual(["Oct 2026 4 1 1 ₹3 L", "Nov 2026 8 4 2 ₹9.5 L"])
		expect(text($("[data-process-table=risk] [data-process-table-row]"))).toBe("Critical 2 2 ₹8 L")
		expect($("[data-process-dashboard-department]")).not.toBeNull()
	})

	it("has no department filter for a user who sees only their own departments", async () => {
		await render({ ...DASHBOARD, departments: [] })
		expect($("[data-process-dashboard-cards]")).not.toBeNull()
		expect($("[data-process-dashboard-department]")).toBeNull()
	})

	it("shows each row as a card on phones: name, whole at-risk amount, counts and risk chips", async () => {
		await render({ ...DASHBOARD, by_department: [{ ...DASHBOARD.by_department[0], revenue_at_risk: 32.5 }] })
		const card = $("[data-process-table=department] [data-process-card-row]")
		expect(card.closest("ul").classList.contains("md:hidden")).toBe(true)
		expect($("[data-process-table=department] table").closest("div").classList.contains("md:block")).toBe(true)
		expect(card.querySelector("[data-process-card-row-amount]").textContent).toBe("₹32.5 L")
		expect([...card.querySelectorAll("dt")].map((cell) => cell.textContent)).toEqual(["All", "Pending", "Overdue", "Closed"])
		expect([...card.querySelectorAll("dd")].map((cell) => cell.textContent)).toEqual(["8", "5", "2", "3"])
		expect([...card.querySelectorAll("[data-indicator]")].map((chip) => [chip.textContent.trim(), chip.dataset.indicator])).toEqual([
			["Critical 1", "red"],
			["Major 3", "orange"],
			["Minor 4", "gray"],
		])
		expect($("[data-process-table=risk] [data-process-card-row] [data-indicator]").textContent.trim()).toBe("Critical")
	})

	it("re-reads for a chosen month, a department and on a live finding change", async () => {
		await render()
		const month = $("[data-process-dashboard-month]")
		month.value = "2026-02"
		month.dispatchEvent(new Event("change"))
		await flush()
		expect(getProcessDashboard).toHaveBeenLastCalledWith({ from_date: "2026-02-01", to_date: "2026-02-28", department: "", process: "" })
		const department = $("[data-process-dashboard-department] select")
		department.value = "Sales"
		department.dispatchEvent(new Event("change"))
		await flush()
		expect(getProcessDashboard).toHaveBeenLastCalledWith({ from_date: "2026-02-01", to_date: "2026-02-28", department: "Sales", process: "" })
		const calls = getProcessDashboard.mock.calls.length
		live["EYP Audit Finding"]()
		await flush()
		expect(getProcessDashboard).toHaveBeenCalledTimes(calls + 1)
	})

	it("switches to a custom From/To range starting at the month", async () => {
		await render()
		$("[data-process-dashboard-custom]").click()
		await flush()
		expect($("[data-process-dashboard-month]")).toBeNull()
		const [from, to] = container.querySelectorAll("[data-process-dashboard-from], [data-process-dashboard-to]")
		expect([from.value, to.value]).toEqual(["2026-11-01", "2026-11-30"])
		from.value = "2026-09-15"
		from.dispatchEvent(new Event("input"))
		await flush()
		expect(getProcessDashboard).toHaveBeenLastCalledWith({ from_date: "2026-09-15", to_date: "2026-11-30", department: "", process: "" })
	})
})
