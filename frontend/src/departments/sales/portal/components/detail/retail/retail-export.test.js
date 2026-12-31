import { describe, expect, it } from "vitest"
import { retailOrdersList } from "@/config/lists/retail-orders"
import { retailSummariesList } from "@/config/lists/retail-summaries"
import { toTable } from "@/utils/export"
import { getRetailOrderFields } from "./fields"

describe("legacy retail XLSX dates", () => {
	for (const config of [retailOrdersList, retailSummariesList]) {
		it(`preserves raw dates and blank cells for ${config.key}`, () => {
			const row = { creation: "2026-10-13 19:00:43.425373", from_date: "2026-10-13", to_date: "2026-10-15", orders: 8, docstatus: 1 }
			const table = toTable(config.export.columns, [row, {}])
			for (const column of config.columns.filter((column) => ["date", "datetime"].includes(column.type))) {
				const index = config.columns.indexOf(column)
				expect(table.rows[0][index]).toBe(row[column.fieldname])
				expect(table.rows[1][index]).toBeNull()
				expect(table.columns[index].type).toBe("data")
			}
			expect(config.columns.find((column) => column.fieldname === "creation").type).toBe("datetime")
			if (config === retailSummariesList) expect(table.rows[0].slice(-2)).toEqual([8, "Submitted"])
		})
	}
})

it("shows the creation timestamp in retail order details, as Fusion does", () => {
	const doc = { creation: "2026-10-13 18:20:45.171292", order_date: "2026-10-12" }
	expect(getRetailOrderFields(doc, {}, () => null).find((field) => field.label === "Date"))
		.toEqual({ label: "Date", type: "datetime", value: doc.creation })
})
