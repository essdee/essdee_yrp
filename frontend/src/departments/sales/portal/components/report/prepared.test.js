import { expect, it } from "vitest"
import { fromReportFilters } from "./prepared"

it("restores saved date ranges, renamed filters, lists and false checks without defaults", () => {
	const filters = [
		{ fieldname: "dates", reportFields: ["from_date", "to_date"], default: ["today", "today"] },
		{ fieldname: "party", reportField: "customer" },
		{ fieldname: "statuses" },
		{ fieldname: "include", type: "check", default: "1" },
		{ fieldname: "missing", default: "default" },
		{ fieldname: "local", local: true },
	]
	expect(fromReportFilters(filters, { from_date: "2025-01-01", to_date: "2025-01-31", customer: "A", statuses: ["Open"], include: 0 })).toEqual({
		dates: ["2025-01-01", "2025-01-31"], party: "A", statuses: ["Open"], include: undefined, missing: undefined,
	})
})
