import { expect, it } from "vitest"
import { salesRepWorkspace } from "./sales-rep"
import { getSharedReportFilters } from "./tabs"

it("preserves hierarchy filters but resets Visit Details controls when leaving and returning", () => {
	const visits = salesRepWorkspace.tabs.find((tab) => tab.key === "visit_details")
	const summary = salesRepWorkspace.tabs.find((tab) => tab.key === "summary")
	const common = { dates: "2026-10-01..2026-10-15", sales_partner: "partner", customer: "customer", retailer: "retailer", sales_person: "person" }
	const query = { ...common, itemwise: "1", group_by: "retailer", item_columns: "Item Type", item_group_by: "item" }
	const away = getSharedReportFilters(visits, summary, query)
	expect(away).toEqual(common)
	expect(getSharedReportFilters(summary, visits, away)).toEqual(common)
	expect(getSharedReportFilters(visits, visits, query)).toEqual(query)
})
