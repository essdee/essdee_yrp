import { describe, expect, it } from "vitest"
import { getStatusColor } from "@/config/status"
import { getRetailOrderBadge, getRetailOrderFields, getRetailSummaryFields, ORDER_QUANTITY_SETS, SUMMARY_ORDER_COLUMNS, SUMMARY_QUANTITY_SETS } from "./fields"

describe("retail detail fields", () => {
	it("keeps Form Status separate from document state", () => {
		const fields = getRetailOrderFields({ form_status: "Pending", state: "In Summary" }, {}, () => ({}))
		expect(fields.find((field) => field.label === "Form Status").value).toBe("Pending")
	})

	it("shows the order and dealer quantities of a retail order, and the summary's demand rows", () => {
		expect(ORDER_QUANTITY_SETS.map((set) => [set.key, Boolean(set.hideEmpty)])).toEqual([["qty", false], ["dealer_qty", true], ["summarized_quantity", true]])
		expect(SUMMARY_QUANTITY_SETS.map((set) => set.key)).toEqual(["qty", "customer_stock", "company", "ordered"])
		expect(SUMMARY_ORDER_COLUMNS.map((column) => column.key)).toEqual(["retail_order", "retailer"])
	})
	it("shows the server-derived order state as the badge", () => {
		expect(getRetailOrderBadge({ state: "In Summary" })).toEqual({
			label: "In Summary",
			color: getStatusColor("YRP Retail Order", "In Summary"),
		})
	})

	it("labels order links by their names and routes the summary", () => {
		const doc = { retailer: "R-1", customer: "C-1", sales_person: "SP-1", summary: "S-1", notes: "" }
		const names = { retailer_name: "Shop", customer_name: "Distributor", sales_partner: "Agent" }
		const fields = getRetailOrderFields(doc, names, (summary) => ({ name: "summary", summary }))
		const value = (label) => fields.find((field) => field.label === label)
		expect(value("Retailer").value).toBe("Shop")
		expect(value("Sales Person").value).toBe("SP-1")
		expect(value("Summary Ref").to).toEqual({ name: "summary", summary: "S-1" })
		expect(value("Comments")).toBeUndefined()
	})

	it("maps the summary docstatus to its status", () => {
		const status = getRetailSummaryFields({ docstatus: 1 }, {}).find((field) => field.label === "Status")
		expect([status.value, status.color]).toEqual(["Submitted", "green"])
	})
})
