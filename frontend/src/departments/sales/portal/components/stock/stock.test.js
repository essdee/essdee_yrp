import { describe, expect, it } from "vitest"
import { getCreatedText, getSourceChanges, getStockEntryFields, newStockEntryForm, validateStockEntry } from "./stock"

describe("Stock Entry dialog", () => {
	it("lists Fusion's facts in order with the Process pill and the customer tooltip", () => {
		const entry = {
			name: "STE-1",
			posting_date: "2026-10-08",
			process: "Outward",
			warehouse: "Stores",
			supplier: null,
			customer: "CUST-1",
			customer_name: "Ravi Traders",
			status: "Submitted",
			source_entry: null,
		}
		const fields = getStockEntryFields(entry)
		expect(fields.map((field) => field.label)).toEqual(["Entry", "Date", "Process", "Warehouse", "D.C. No", "Supplier", "Customer", "Received By", "Status", "Source Entry"])
		expect(fields[2]).toMatchObject({ type: "status", value: "Outward", color: "red" })
		expect(fields[6]).toMatchObject({ type: "customer", value: "CUST-1", customerLabel: "Ravi Traders" })
		expect(fields[8]).toMatchObject({ type: "status", value: "Submitted", color: "green" })
		expect(getStockEntryFields({ ...entry, status: "Cancelled" })[8]).toMatchObject({ type: "status", value: "Cancelled", color: "red" })
		expect(getCreatedText({ created_at: "2026-10-08 11:47:58.48", created_by: "Asha" })).toBe("Created 08-10-2026 11:47:58 AM by Asha")
	})
})

describe("New Stock Entry", () => {
	const ready = { ...newStockEntryForm(new Date(2026, 9, 8, 10, 30)), supplier: "SUP-1", warehouse: "Main", items: [{ product_name: "Vest", lot: "L1" }] }

	it("applies Fusion's rules in order: supplier or customer, warehouse, items, lot, consume comments", () => {
		expect(validateStockEntry(ready)).toBe("")
		expect(validateStockEntry({ ...ready, supplier: "" })).toBe("Select the supplier.")
		expect(validateStockEntry({ ...ready, consumed: true })).toBe("Select the customer.")
		expect(validateStockEntry({ ...ready, items: [{ product_name: "Vest", lot: "" }] })).toBe("Lot is mandatory for Vest.")
		expect(validateStockEntry({ ...ready, consumed: true, customer: "C-1" })).toBe("Enter consume comments.")
	})

	it("lists what changed since the source entry was loaded", () => {
		const source = { source_entry: "STE-9", supplier: "SUP-1", warehouse: "Main", items: ready.items }
		expect(getSourceChanges({ ...ready, source_entry: "STE-9" }, source)).toEqual([])
		expect(getSourceChanges({ ...ready, source_entry: "STE-9", warehouse: "Spare" }, source)).toEqual(["Warehouse: Main → Spare"])
		expect(getSourceChanges(ready, null)).toEqual([])
	})
})
