import { matchesFuzzy } from "@/components/list/fuzzy"

export const SCHEME_TYPES = ["Coupon", "Points Per Unit", "Carton Target", "All Item", "Retailer Points Scheme"]
export const RATE_FIELDS = [
	{ fieldname: "group_name_in_scheme", label: "Name In Scheme", type: "text" },
	{ fieldname: "groupkey", label: "Group Key", type: "text" },
	{ fieldname: "units_per_coupon", label: "Units / Coupon", type: "number" },
	{ fieldname: "points_per_unit", label: "Points / Unit", type: "number" },
	{ fieldname: "points_per_carton", label: "Points / Carton", type: "number" },
	{ fieldname: "points_per_box", label: "Points / Box", type: "number" },
]
/** Legacy Item Group rule: "Item Weight Can Be Between 0.5 to 1". */
export const WEIGHTAGE = { min: 0.5, max: 1, step: 0.05 }

/** The two record kinds the Schemes window manages, by the `view` in the URL. */
export const VIEWS = {
	schemes: { label: "Schemes", singular: "Scheme" },
	groups: { label: "Item Groups", singular: "Scheme Item Group" },
}

export function newScheme() {
	return {
		scheme_name: "",
		type: "Carton Target",
		disabled: 0,
		allow_in_packing_slip: 0,
		valid_from: "",
		valid_to: "",
		display_text: "",
		description: "",
		sales_partners: [],
		item_groups: [],
	}
}

export function newGroupRow(group) {
	return { scheme_item_group: group, group_name_in_scheme: "---", groupkey: "", units_per_coupon: 0, points_per_unit: 0, points_per_carton: 0, points_per_box: 0 }
}

/** The editable copy of a loaded scheme: empty dates as "", rows copied so edits never touch the loaded record. */
export function fromScheme(scheme) {
	if (!scheme) return newScheme()
	return {
		...Object.fromEntries(Object.keys(newScheme()).map((field) => [field, scheme[field] ?? ""])),
		scheme_name: scheme.name,
		disabled: scheme.disabled ? 1 : 0,
		allow_in_packing_slip: scheme.allow_in_packing_slip ? 1 : 0,
		sales_partners: [...scheme.sales_partners],
		item_groups: scheme.item_groups.map((row) => ({ ...row })),
	}
}

/** API values: the name only on create, dates "" as null, numbers as numbers. */
export function toSchemeValues(form, isNew) {
	const { scheme_name: name, ...values } = form
	const result = {
		...values,
		valid_from: values.valid_from || null,
		valid_to: values.valid_to || null,
		disabled: values.disabled ? 1 : 0,
		allow_in_packing_slip: values.allow_in_packing_slip ? 1 : 0,
		item_groups: values.item_groups.map((row) => ({
			...row,
			...Object.fromEntries(RATE_FIELDS.filter((field) => field.type === "number").map(({ fieldname }) => [fieldname, Number(row[fieldname]) || 0])),
		})),
	}
	return isNew ? { scheme_name: name.trim(), ...result } : result
}

export function fromGroup(group) {
	if (!group) return { group_name: "", disabled: 0, description: "", items: [] }
	return { group_name: group.name, disabled: group.disabled ? 1 : 0, description: group.description ?? "", items: group.items.map((row) => ({ ...row })) }
}

export function toGroupValues(form, isNew) {
	const values = {
		disabled: form.disabled ? 1 : 0,
		description: form.description,
		items: form.items.map((row) => ({ item: row.item, weightage: Number(row.weightage) })),
	}
	return isNew ? { group_name: form.group_name.trim(), ...values } : values
}

/** Items whose weightage is outside the legacy range, so Save can name them before the server refuses. */
export function getInvalidWeightages(items) {
	return items.filter((row) => !(Number(row.weightage) >= WEIGHTAGE.min && Number(row.weightage) <= WEIGHTAGE.max)).map((row) => row.item)
}

/** Fusion list search: fuzzy over the loaded rows only. */
export function searchRows(rows, query, fields) {
	return rows.filter((row) => matchesFuzzy(fields.map((field) => row[field]), query))
}

/** True when the form differs from what was loaded (or from an empty new form). */
export function isDirty(form, baseline) {
	return JSON.stringify(form) !== JSON.stringify(baseline)
}
