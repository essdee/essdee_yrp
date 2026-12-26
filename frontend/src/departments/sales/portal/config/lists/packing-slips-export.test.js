import { describe, expect, it, vi } from "vitest"
import { packingSlipsList } from "./packing-slips"
import { toTable } from "@/utils/export"

vi.mock("@/api/reports", () => ({ downloadList: vi.fn() }))

describe("Fusion packing slip spreadsheet timestamps", () => {
	it("preserves timestamp text and microseconds in every lifecycle column", () => {
		const fields = ["ps_date", "packing_initiated_at", "packing_completed_at", "invoice_created_at", "invoice_submitted_at", "invoice_cancelled_at", "manifested_at", "dispatched_at", "delivered_at"]
		const timestamp = "2026-10-15 17:25:11.125615"
		const row = Object.fromEntries(fields.map((field) => [field, timestamp]))
		const table = toTable(packingSlipsList.export.columns, [row, {}])
		for (const field of fields) {
			const index = packingSlipsList.export.columns.findIndex((column) => column.fieldname === field)
			expect(table.rows[0][index]).toBe(timestamp)
			expect(table.rows[1][index]).toBeNull()
		}
	})
})
