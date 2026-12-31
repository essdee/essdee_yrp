// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import ListFilters from "@/components/list/ListFilters.vue"
import { toReportFilters } from "@/components/report/view"
import { accountsSurveyReport } from "./agent"
import { customerPointsReport } from "./agent-points"

vi.mock("@/components/ui/Dialog.vue", () => ({ default: { props: ["open"], template: "<div v-if='open'><slot /><slot name='actions' /></div>" } }))
vi.mock("@/components/list/FilterControl.vue", () => ({ default: { template: "<div />" } }))

let app
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })

it.each([
	["survey", accountsSurveyReport, { financial_year: "2024-2025" }, { financial_year: "2024-2025" }],
	["customer points", customerPointsReport, { dates: ["2026-08-01", "2026-08-31"] }, { from_date: "2026-08-01", to_date: "2026-08-31" }],
])("Clear keeps the %s period in the HTTP report filters", async (_name, config, period, expected) => {
	const root = document.createElement("div")
	document.body.append(root)
	const replace = vi.fn()
	app = createApp(ListFilters, {
		drawer: true,
		filters: config.filters.filter((filter) => !filter.toolbar),
		values: { ...period, sales_partner: "ATAL MARKETING (UP EAST)", customer: config === accountsSurveyReport ? ["GAYATRI HOSIERY"] : "GAYATRI HOSIERY" },
		onReplace: replace,
	})
	app.mount(root)
	root.querySelector("[data-filter-button]").click()
	await nextTick()
	Array.from(root.querySelectorAll("button")).find((button) => button.textContent.trim() === "Clear").click()
	await nextTick()
	root.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
	expect(replace).toHaveBeenCalledOnce()
	expect(toReportFilters(config.filters, replace.mock.calls[0][0])).toEqual(expected)
})
