// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import ListFilters from "@/components/list/ListFilters.vue"
import { toReportFilters } from "@/components/report/view"
import { salesComparisonReport } from "./agent"

vi.mock("@/components/ui/Dialog.vue", () => ({ default: { template: "<div><slot /><slot name='actions' /></div>" } }))
vi.mock("@/components/list/FilterControl.vue", () => ({ default: { template: "<div />" } }))

it("Clear removes party, item and scheme filters while retaining both periods and grouping", async () => {
	const root = document.createElement("div")
	document.body.append(root)
	const replace = vi.fn()
	const retained = {
		period_1: ["2026-10-01", "2026-10-15"],
		period_2: ["2024-04-01", "2024-04-30"],
		itemwise: "1",
		group_by: "Customer",
	}
	const app = createApp(ListFilters, {
		drawer: true,
		filters: salesComparisonReport.filters,
		values: { ...retained, sales_partners: ["Partner"], customer: ["Customer"], item_list: ["Item"], include_scheme_items: "1" },
		onReplace: replace,
	})
	try {
		app.mount(root)
		root.querySelector("[data-filter-button]").click()
		await nextTick()
		Array.from(root.querySelectorAll("button")).find((button) => button.textContent.trim() === "Clear").click()
		await nextTick()
		root.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
		expect(replace).toHaveBeenCalledWith(retained)
		expect(toReportFilters(salesComparisonReport.filters, replace.mock.calls[0][0])).toEqual({
			itemwise: 1, group_by: "Customer",
			period_1_start: "2026-10-01", period_1_end: "2026-10-15",
			period_2_start: "2024-04-01", period_2_end: "2024-04-30",
		})
	} finally {
		app.unmount()
		root.remove()
	}
})
