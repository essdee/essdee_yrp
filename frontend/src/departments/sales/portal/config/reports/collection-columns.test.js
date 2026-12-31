import { describe, expect, it } from "vitest"
import { parseFilters, serializeFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import { collectionBucketLabels, collectionFollowUpReport } from "./accounts"

describe("Collection Follow-Up column choices", () => {
	it("sends an explicitly cleared selection to the report", () => {
		const filters = collectionFollowUpReport.filters
		const query = serializeFilters(filters, { columns: [] })
		expect(query).toEqual({ columns: "[]" })
		expect(parseFilters(filters, query).columns).toEqual([])
		expect(toReportFilters(filters, { columns: [] })).toEqual({ columns: [] })
	})
	it("offers the legacy ageing labels including repeated splits", () => {
		expect(collectionBucketLabels("30,abc,30,60")).toEqual(["0-30 Days", "30-30 Days", "30-60 Days", "Above 60 Days"])
	})
	it("starts with the six default ageing columns selected", () => {
		const choices = collectionFollowUpReport.filters.find((filter) => filter.fieldname === "columns").default()
		expect(choices).toContain("Above 150 Days")
		expect(choices).not.toContain("Above 90 Days")
		expect(choices).toContain("City")
		expect(choices).toContain("Avg Payment Days")
	})
})
