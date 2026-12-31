import { describe, expect, it } from "vitest"
import { productDraft, productStatus } from "./salesman-product"

describe("Salesman Product draft", () => {
	it("displays dispatched products as Pending", () => {
		expect(productStatus("Dispatched")).toBe("Pending")
		expect(productStatus("Delivered")).toBe("Delivered")
	})
	it("keeps the source date and quantities without copying lifecycle fields or mutating the detail", () => {
		const detail = {
			doc: { name: "SMP-source", status: "Delivered", docstatus: 1, posting_date: "2026-10-01", target_type: "Customer", customer: "Customer", product_type: "Sample", price_list: "Prices", remarks: "Samples", delivered_at: "2026-10-02" },
			editor_items: [{ product: "Bloomer", qty: { "45 cm": 2 }, attributes: {} }],
		}
		const draft = productDraft(detail)
		expect(draft.posting_date).toBe("2026-10-01")
		expect(draft.items[0].qty).toEqual({ "45 cm": 2 })
		expect(draft).not.toHaveProperty("name")
		expect(draft).not.toHaveProperty("status")
		expect(draft).not.toHaveProperty("delivered_at")
		draft.items[0].qty["45 cm"] = 3
		expect(detail.editor_items[0].qty["45 cm"]).toBe(2)
	})
})
