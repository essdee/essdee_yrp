import { expect, it } from "vitest"
import { paymentCommitments } from "@/config/lists/payment-commitments"
import { toTable } from "@/utils/export"

it("exports legacy commitment dates, text amounts and missing values", () => {
	expect(paymentCommitments.export.formats).toEqual(["xlsx", "pdf"])
	const row = { customer: "GAYATRI HOSIERY", sales_partner: "ATAL MARKETING (UP EAST)", commitment_date: "2026-10-25", commitment_amount: 50000, processed_amount: 0, commitment_status: "Pending", last_payment_date: "2026-10-09", order: "ORD-058362", creation: "2026-10-15 16:33:28.512495" }
	const table = toTable(paymentCommitments.export.columns, [row, { ...row, last_payment_date: null }])
	expect(table.rows[0]).toEqual([1, "GAYATRI HOSIERY", "ATAL MARKETING (UP EAST)", "25-10-2026", "50000", "0", "Pending", "09-10-2026", "ORD-058362", "15-10-2026 (16:33)"])
	expect(table.rows[1][7]).toBe("---")
	expect(table.columns.slice(1).every((column) => column.type === "data")).toBe(true)
})
