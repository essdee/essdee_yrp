import { describe, expect, it } from "vitest"
import { fromPartner, getChanges, getDiscountText, validatePartner } from "./sales-partner"

describe("sales partner form", () => {
	const detail = { partner_name: "Agent", territory: "India", commission_rate: 2, customer_default_discounts: [{ discount_type: "Actual", discount_amount: 50 }] }

	it("sends changed fields, and the discount rows whole when one changed", () => {
		const baseline = fromPartner(detail)
		const form = fromPartner(detail)
		expect(getChanges(form, baseline)).toEqual({})
		form.commission_rate = 3
		form.customer_default_discounts[0].discount_amount = 60
		expect(getChanges(form, baseline)).toEqual({ commission_rate: 3, customer_default_discounts: [expect.objectContaining({ discount_amount: 60 })] })
	})

	it("needs a name and territory, and shows an amount or a percent discount", () => {
		expect(Object.keys(validatePartner(fromPartner()))).toEqual(["partner_name", "territory"])
		expect(getDiscountText({ discount_type: "Actual", discount_amount: 50 })).toBe("50")
		expect(getDiscountText({ discount_type: "Based on Percentage", discount_percentage: 2.5 })).toBe("2.5%")
	})
})
