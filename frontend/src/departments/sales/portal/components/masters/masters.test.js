import { describe, expect, it } from "vitest"
import { fromCustomer, getChanges, getLinkedForm, getNewValues, newCustomerForm, validateCustomer } from "./customers/customer"
import { fromPriceList, toPriceListValues } from "./prices/price-list"
import { fromGroup, fromScheme, getInvalidWeightages, isDirty, newGroupRow, newScheme, searchRows, toGroupValues, toSchemeValues } from "./schemes/scheme"
import { fromTemplate, getPayload, getPiecesPerCarton, getTemplateFields, hasTemplateChanges, newTemplateForm, validateTemplate } from "./templates/template"

describe("customer form", () => {
	it("sends every filled field on create and only changes on edit", () => {
		const form = { ...newCustomerForm(), customer_name: "ZZ" }
		expect(getNewValues(form)).toMatchObject({ customer_name: "ZZ", customer_type: "Company", gst_category: "Unregistered", cd_days: 0 })
		expect(getNewValues(form)).not.toHaveProperty("city")
		const baseline = fromCustomer({ customer_name: "ZZ", city: "A" })
		expect(getChanges({ ...baseline, city: "B" }, baseline)).toEqual({ city: "B" })
	})

	it("requires name, type and GST category", () => {
		expect(Object.keys(validateCustomer({ customer_name: " ", customer_type: "", gst_category: "X" }))).toEqual(["customer_name", "customer_type"])
	})

	it("keeps only server fields in address and contact forms", () => {
		expect(getLinkedForm("Address")).toMatchObject({ address_type: "Billing", country: "India", address_line1: "" })
		expect(getLinkedForm("Contact", { first_name: "A", full_name: "A B", user: "u" })).toEqual({ first_name: "A", last_name: "", designation: "", mobile_no: "", email_id: "" })
	})
})

describe("template form", () => {
	it("leaves untouched and saved new forms without an unsaved-changes warning", () => {
		const baseline = newTemplateForm()
		expect(hasTemplateChanges({ ...baseline }, baseline, true)).toBe(false)
		const edited = { ...baseline, item_name: "Local audit item" }
		expect(hasTemplateChanges(edited, baseline, true)).toBe(true)
		expect(hasTemplateChanges(edited, { ...edited }, true)).toBe(false)
	})

	it("creates with the create fields and edits only changes", () => {
		const form = { ...newTemplateForm(), yrp_item_master_template: "M", item_name: "T", custom_pieces_per_box: 5 }
		expect(getPayload(form, {}, true)).toEqual({ yrp_item_master_template: "M", item_name: "T", custom_pieces_per_box: 5, custom_box_per_carton: 0 })
		const baseline = fromTemplate({ item_name: "T", custom_size_range: "R" })
		expect(getPayload({ ...baseline, item_name: "U" }, baseline, false)).toEqual({ item_name: "U" })
	})

	it("validates the master template on create and positive packing counts", () => {
		const form = { ...newTemplateForm(), item_name: "T", item_group: "G", custom_size_range: "R", custom_pieces_per_box: 5, custom_box_per_carton: 2 }
		expect(validateTemplate(form, true)).toBe("Select a YRP Item Master Template")
		expect(validateTemplate(form, false)).toBe("")
		expect(validateTemplate({ ...form, custom_box_per_carton: 0 }, false)).toMatch(/greater than zero/)
		expect(getPiecesPerCarton(form)).toBe(10)
	})

	it("keeps the Fusion item header to its four fields", () => {
		expect(getTemplateFields({ item_name: "T", custom_pieces_per_box: 12, pieces_per_carton: 144 }).map((field) => field.label)).toEqual(["Item Name", "Size Range", "Pcs/Box", "Box/Carton"])
	})

})

describe("price list form", () => {
	it("maps the use to the flags and sends only changes on edit", () => {
		expect(toPriceListValues(fromPriceList(null), null)).toEqual({
			price_list_name: "",
			currency: "INR",
			selling: 1,
			buying: 0,
			enabled: 1,
		})
		const saved = { price_list_name: "P", currency: "INR", selling: 1, buying: 0, enabled: 1 }
		expect(toPriceListValues({ ...fromPriceList(saved), used_for: "Buying" }, saved)).toEqual({ selling: 0, buying: 1 })
		const dual = { ...saved, buying: 1 }
		expect(toPriceListValues(fromPriceList(dual), dual)).toEqual({})
	})
})

describe("scheme forms", () => {
	const loaded = {
		name: "Winter",
		type: "Carton Target",
		disabled: 0,
		allow_in_packing_slip: 1,
		valid_from: null,
		valid_to: "2026-12-31",
		display_text: "Winter offer",
		description: null,
		sales_partners: ["P"],
		item_groups: [{ ...newGroupRow("G"), points_per_carton: 600 }],
		permissions: { can_edit: true },
		modified: "x",
	}

	it("edits a copy and sends dates as null and rates as numbers", () => {
		const form = fromScheme(loaded)
		form.item_groups[0].points_per_carton = "720"
		expect(loaded.item_groups[0].points_per_carton).toBe(600)
		const values = toSchemeValues(form, false)
		expect(values).not.toHaveProperty("scheme_name")
		expect(values).toMatchObject({ valid_from: null, valid_to: "2026-12-31", sales_partners: ["P"], description: "" })
		expect(values.item_groups[0]).toEqual({ ...newGroupRow("G"), points_per_carton: 720 })
		expect(toSchemeValues({ ...newScheme(), scheme_name: " New " }, true).scheme_name).toBe("New")
	})

	it("tracks unsaved changes against the loaded record", () => {
		const form = fromScheme(loaded)
		expect(isDirty(form, fromScheme(loaded))).toBe(false)
		form.sales_partners.push("Q")
		expect(isDirty(form, fromScheme(loaded))).toBe(true)
	})

	it("sends only item and weightage and names weightages outside 0.5 to 1", () => {
		const form = fromGroup({ name: "G", disabled: 0, description: null, items: [{ item: "T", item_name: "Tee", variant_of: null, weightage: 1 }] })
		form.items.push({ item: "T-M", item_name: "", variant_of: "", weightage: "0.75" })
		expect(toGroupValues(form, false)).toEqual({ disabled: 0, description: "", items: [{ item: "T", weightage: 1 }, { item: "T-M", weightage: 0.75 }] })
		expect(toGroupValues({ ...form, group_name: " G2 " }, true).group_name).toBe("G2")
		expect(getInvalidWeightages([{ item: "A", weightage: 0.4 }, { item: "B", weightage: 0.5 }, { item: "C", weightage: "" }])).toEqual(["A", "C"])
	})

	it("searches the loaded rows fuzzily", () => {
		const rows = [{ name: "Winter Dhamaka 2026", type: "Carton Target" }, { name: "Hamic", type: "Points Per Unit" }]
		expect(searchRows(rows, "wdham", ["name"]).map((row) => row.name)).toEqual([])
		expect(searchRows(rows, "dham 2026", ["name"]).map((row) => row.name)).toEqual(["Winter Dhamaka 2026"])
		expect(searchRows(rows, "points", ["name", "type"]).map((row) => row.name)).toEqual(["Hamic"])
	})
})
