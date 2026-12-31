// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import ListFilters from "@/components/list/ListFilters.vue"
import { parseFilters, serializeFilters, validateFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import { datewiseItemReturnedReport } from "./datewise-item-returned"

it("keeps Fusion's blank and reversed returned-item date bounds", () => {
	const { filters } = datewiseItemReturnedReport
	for (const period of [["", "2026-10-15"], ["2026-10-01", ""], ["", ""], ["2026-10-15", "2026-10-01"]]) {
		expect(validateFilters(filters, { period })).toBe("")
	}
	expect(toReportFilters(filters, { period: ["", "2026-10-15"] })).toEqual({ to_date: "2026-10-15" })
	expect(toReportFilters(filters, { period: ["2026-10-15", "2026-10-01"] })).toEqual({ from_date: "2026-10-15", to_date: "2026-10-01" })
})

vi.mock("@/components/ui/Dialog.vue", () => ({ default: { template: "<div><slot /><slot name='actions' /></div>" } }))
vi.mock("@/components/list/FilterControl.vue", () => ({ default: { template: "<div />" } }))

it("round-trips an explicitly empty period without restoring the default month", () => {
	const { filters } = datewiseItemReturnedReport
	const query = serializeFilters(filters, { period: ["", ""] })
	expect(query).toEqual({ period: ".." })
	expect(parseFilters(filters, query).period).toEqual(["", ""])
	expect(toReportFilters(filters, parseFilters(filters, query))).toEqual({})
	expect(parseFilters(filters, {}).period).toHaveLength(2)
	const ordinary = [{ ...filters[0], preserveEmptyRange: false }]
	expect(serializeFilters(ordinary, { period: ["", ""] })).toEqual({})
})

it("clears inherited party and item filters without changing the selected period", async () => {
	const root = document.createElement("div")
	document.body.append(root)
	const replace = vi.fn()
	const period = ["2026-10-01", "2026-10-15"]
	const app = createApp(ListFilters, {
		drawer: true,
		filters: datewiseItemReturnedReport.filters,
		values: { period, customer: ["Customer"], sales_partner: ["Agent"], item: ["Item"] },
		onReplace: replace,
	})
	try {
		app.mount(root)
		root.querySelector("[data-filter-button]").click()
		await nextTick()
		Array.from(root.querySelectorAll("button")).find((button) => button.textContent.trim() === "Clear").click()
		await nextTick()
		root.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
		expect(replace).toHaveBeenCalledWith({ period })
	} finally {
		app.unmount()
		root.remove()
	}
})
