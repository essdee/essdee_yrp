import { formatNumber } from "@/components/list/format"
import { getBoxesPerCarton } from "@/config/lists/products"

/** Fields of a new template; the Master Template fills the rest on the server. */
export const CREATE_FIELDS = [
	"yrp_item_master_template",
	"item_name",
	"item_group",
	"gst_hsn_code",
	"custom_brand1",
	"custom_display_name",
	"custom_size_range",
	"custom_pieces_per_box",
	"custom_box_per_carton",
]
export const EDIT_FIELDS = [
	"item_name",
	"custom_display_name",
	"custom_name1",
	"custom_brand1",
	"item_group",
	"gst_hsn_code",
	"custom_size_range",
	"custom_pieces_per_box",
	"custom_box_per_carton",
	"custom_deprecated",
	"disabled",
]
const REQUIRED = {
	yrp_item_master_template: "Select a YRP Item Master Template",
	item_name: "Enter the item name",
	item_group: "Select an item group",
	custom_size_range: "Select a size range",
}

export function newTemplateForm() {
	return { ...Object.fromEntries([...CREATE_FIELDS, ...EDIT_FIELDS].map((field) => [field, ""])), custom_pieces_per_box: 0, custom_box_per_carton: 0, custom_deprecated: 0, disabled: 0 }
}

export function fromTemplate(detail) {
	return { ...newTemplateForm(), ...Object.fromEntries(EDIT_FIELDS.map((field) => [field, detail[field] ?? ""])) }
}

/** Create sends the create fields; edit sends only what changed. */
export function getPayload(form, baseline, isNew) {
	const fields = isNew ? CREATE_FIELDS : EDIT_FIELDS
	return Object.fromEntries(fields.filter((field) => isNew ? form[field] !== "" : form[field] !== baseline[field]).map((field) => [field, form[field]]))
}

/** Create payloads include default numeric values; only user changes make the form dirty. */
export function hasTemplateChanges(form, baseline, isNew) {
	return (isNew ? CREATE_FIELDS : EDIT_FIELDS).some((field) => form[field] !== baseline[field])
}

/** The first problem with the form, using the server's rule that box and carton counts are positive. */
export function validateTemplate(form, isNew) {
	const missing = Object.entries(REQUIRED).find(([field]) => (isNew || field !== "yrp_item_master_template") && !String(form[field] ?? "").trim())
	if (missing) return missing[1]
	if (!(Number(form.custom_pieces_per_box) > 0) || !(Number(form.custom_box_per_carton) > 0)) return "Pieces per box and boxes per carton must be greater than zero"
	return ""
}

export function getPiecesPerCarton(form) {
	return (Number(form.custom_pieces_per_box) || 0) * (Number(form.custom_box_per_carton) || 0)
}

export function getTemplateFields(doc) {
	return [
		{ label: "Item Name", value: doc.item_name, strong: true },
		{ label: "Size Range", value: doc.size_range || doc.custom_size_range },
		{ label: "Pcs/Box", value: Number(doc.custom_pieces_per_box) ? formatNumber(doc.custom_pieces_per_box) : "" },
		{ label: "Box/Carton", value: getBoxesPerCarton({ custom_pieces_per_carton: doc.pieces_per_carton, custom_pieces_per_box: doc.custom_pieces_per_box }) },
	]
}

export function getCategorization(doc) {
	return [{ label: "Item Type", value: doc.yrp_item_type || "-" }, ...doc.categories.map((row) => ({ label: row.label || row.category, value: row.value || "-" }))]
}
