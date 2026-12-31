import { describe, expect, it } from "vitest"
import { applicable as cache } from "@/components/scheme/applicable"
import { applicable, canIgnoreSchemeItems, getPartnerQuery, hasScheme } from "@/components/scheme/applicable"
import { schemeReport, validatePeriod } from "./scheme"

describe("Scheme report (Fusion SchemeView)", () => {
	it("refuses a future end date", () => {
		expect(validatePeriod(["2026-01-01", "2026-10-10"], "2026-10-09")).toBe("Future dates are not accepted")
		expect(validatePeriod(["2026-01-01", "2026-10-09"], "2026-10-09")).toBe("")
	})

	it("keeps a reloaded URL's filters while the scheme's choices load, and the scheme picker is a component", () => {
		const byName = Object.fromEntries(schemeReport.filters.map((filter) => [filter.fieldname, filter]))
		const values = { scheme: "Cold" }
		expect(cache.Cold).toBeUndefined()
		expect(["sales_partner", "customer", "ignore_scheme_items"].map((name) => byName[name].showWhen(values))).toEqual([true, true, true])
		expect(byName.scheme.component.__asyncLoader).toBeTypeOf("function")
	})

	it("shows partner, customer and ignore filters only once the scheme's choices load", () => {
		const byName = Object.fromEntries(schemeReport.filters.map((filter) => [filter.fieldname, filter]))
		expect(hasScheme({ scheme: "" })).toBe(false)
		applicable.Winter = { sales_partners: ["North"], show_ignore_scheme_items: false }
		applicable.All = { sales_partners: [], show_ignore_scheme_items: true }
		expect(byName.sales_partner.showWhen({ scheme: "Winter" })).toBe(true)
		expect(getPartnerQuery({ scheme: "Winter" })).toEqual({ name: ["in", ["North"]] })
		expect(getPartnerQuery({ scheme: "All" })).toEqual({ name: ["in", [""]] })
		expect(canIgnoreSchemeItems({ scheme: "Winter" })).toBe(false)
		expect(canIgnoreSchemeItems({ scheme: "All" })).toBe(true)
		expect(byName.customer.getQuery({ sales_partner: ["North"] })).toEqual({ default_sales_partner: ["in", ["North"]] })
		expect(byName.customer.dependsOn).toEqual(["scheme", "sales_partner"])
		expect(byName.uom).toMatchObject({ toolbar: true, default: "Cartons" })
	})
})
