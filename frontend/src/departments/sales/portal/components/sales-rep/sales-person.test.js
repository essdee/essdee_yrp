import { describe, expect, it } from "vitest"
import { fromPerson, getChanges, getCustomerQuery } from "./sales-person"

describe("sales person form", () => {
	const detail = { sales_person_name: "Ravi", parent_sales_person: "Sales Team", is_group: 0, enabled: 1, hrms_id: "E-1", yrp_sales_partner: "SP", yrp_customers: ["C-1"] }

	it("sends only changed fields, and the customers as one whole list", () => {
		const baseline = fromPerson(detail)
		const form = fromPerson(detail)
		expect(getChanges(form, baseline)).toEqual({})
		form.enabled = 0
		form.yrp_customers.push("C-2")
		expect(getChanges(form, baseline)).toEqual({ enabled: 0, yrp_customers: ["C-1", "C-2"] })
		expect(baseline.yrp_customers).toEqual(["C-1"])
	})

	it("starts a new person enabled, and searches customers of the chosen partner only", () => {
		expect(fromPerson()).toMatchObject({ enabled: 1, is_group: 0, yrp_customers: [] })
		expect(getCustomerQuery({ yrp_sales_partner: "SP" })).toEqual({ filters: { default_sales_partner: "SP" } })
	})
})
