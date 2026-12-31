import { describe, expect, it } from "vitest"
import { pickupManifestsList as config } from "./pickup-manifests"

describe("Fusion manifest search", () => {
	const rows = [
		{ name: "PUM-01336", creation: "2026-10-15 16:32:29.657012", modified: "2026-10-16 12:34:56.123456", vehicle_no: "TN42AJ1950", warehouse_dispatched_date: "2026-10-15", total_no_of_cartons: 4, docstatus: 1, status: "Dispatched" },
		{ name: "PUM-01327", creation: "2026-10-12 09:35:50", modified: "2026-10-12 10:00:00", total_no_of_cartons: 0, docstatus: 0, status: "Draft" },
	]
	it("searches legacy raw values and day-first timestamps, without fuzzy matching", () => {
		for (const query of [" pum-01336 ", "tn42aj1950", "15/10/2026", "16/10/2026", "12:34:56", "2026-10-15", "dispatched"]) {
			expect(config.searchRows(rows, query)).toEqual([rows[0]])
		}
		for (const query of ["15-10-2026", "PUM01336", "LOCAL-NO-MATCH", "0.657012"]) {
			expect(config.searchRows(rows, query)).toEqual([])
		}
		expect(config.searchRows(rows, "")).toEqual(rows)
	})
})
