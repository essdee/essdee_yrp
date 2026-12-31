import { getProductCells } from "@/components/orders/editor"
import { shiftToday } from "@/config/reports/dates"

const HEADER = {
	type: "Return",
	customer_receipt_type: "Taxed Invoice",
	customer: "",
	sales_person: "",
	warehouse: "",
	transport: "",
	lr_number: "",
	lr_date: "",
	lr_amount: 0,
	ewaybill_no: "",
	no_of_cartons: 0,
	comments: "",
	received_date: "",
	opened_at: "",
	verified_by: "",
	customer_doc_no: "",
	customer_doc_date: "",
}
// Fusion entered these as dates (FDateInput); a stored datetime reads back as its date.
const DATES = ["received_date", "opened_at", "lr_date", "customer_doc_date"]
/** The dates a return may carry: from a year back to today (the server refuses others). */
export const DATE_RANGE = () => ({ min: shiftToday({ years: -1 }), max: shiftToday() })

/** Fusion ReturnGoodsCreateDialog validateForm, in its order and words. */
const REQUIRED = [
	["customer", "Please select a customer"],
	["warehouse", "Please select a warehouse"],
	["received_date", "Please select received date"],
	["verified_by", "Please select verified by"],
	["transport", "Please select transport"],
	["lr_number", "Please enter LR number"],
	["lr_date", "Please select LR date"],
	["opened_at", "Please select opened at date"],
]

/** A blank form, or a saved Draft (`get_return_goods_form`) with its lines keyed for the editor. */
export function emptyForm(saved = null, products = {}) {
	const form = { ...HEADER, deductions: [], items: [] }
	if (!saved) return form
	for (const key of Object.keys(HEADER)) if (saved[key] != null) form[key] = saved[key]
	for (const key of DATES) form[key] = saved[key] ? String(saved[key]).slice(0, 10) : ""
	form.deductions = saved.deductions.map((row) => ({ ...row }))
	form.items = saved.items.map((line) => ({
		...line,
		qty: { ...Object.fromEntries(getProductCells(products[line.product], line.attributes).map((cell) => [cell.label, 0])), ...line.qty },
	}))
	return form
}

export function getLineTotal(line) {
	return Object.values(line.qty ?? {}).reduce((total, value) => total + (Number(value) || 0), 0)
}

/** Fusion's Total Boxes / Total Pieces under the item tables: lines in the box UOM, and the rest. */
export function getFormTotals(lines, boxUom) {
	const totals = { boxes: 0, pieces: 0 }
	for (const line of lines) totals[line.uom === boxUom ? "boxes" : "pieces"] += getLineTotal(line)
	return totals
}

export function validateForm(form) {
	const salesperson = form.type === "Salesperson Return"
	const required = salesperson ? [["sales_person", "Please select a sales person"], ["received_date", "Please select received date"]] : REQUIRED
	const missing = required.find(([field]) => !form[field])
	if (missing) return missing[1]
	if (!salesperson && !(Number(form.no_of_cartons) > 0)) return "Please enter valid number of cartons"
	if (!form.items.length) return "Please add at least one item"
	for (const line of form.items) {
		if (!salesperson && !(Number(line.carton_no) > 0)) return `Please enter valid carton no for ${line.product_name}`
		const invalid = Object.entries(line.qty).find(([, value]) => Number.isNaN(Number(value)) || Number(value) < 0)
		if (invalid) return `Invalid quantity for ${line.product_name} — ${invalid[0]}`
		if (!getLineTotal(line)) return `Please enter quantity for ${line.product_name}`
	}
	return ""
}

/** The form as `create_return_goods` takes it: only sizes with a quantity, dates in Frappe's format. */
export function toPayload(form) {
	return {
		...form,
		received_date: form.received_date || null,
		opened_at: form.opened_at || null,
		lr_amount: Number(form.lr_amount) || 0,
		no_of_cartons: form.type === "Salesperson Return" ? 0 : Number(form.no_of_cartons) || 0,
		customer: form.type === "Salesperson Return" ? null : form.customer,
		deductions: form.type === "Salesperson Return" ? [] : form.deductions,
		items: form.items.map((line) => ({
			product: line.product,
			attributes: line.attributes,
			uom: form.type === "Salesperson Return" ? "Pieces" : line.uom,
			carton_no: form.type === "Salesperson Return" ? 0 : Number(line.carton_no),
			comment: line.comment,
			qty: Object.fromEntries(Object.entries(line.qty).filter(([, value]) => Number(value) > 0).map(([label, value]) => [label, Number(value)])),
		})),
	}
}
