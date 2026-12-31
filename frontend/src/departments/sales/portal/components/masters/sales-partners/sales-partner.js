import { formatNumber } from "@/components/list/format"

/** Fields the Sales Partner form edits, in the server's edit list. */
export const FORM_FIELDS = ["partner_name", "partner_type", "territory", "commission_rate", "custom_default_price_list"]
export const DISCOUNTS = "customer_default_discounts"
export const DISCOUNT_TYPES = ["Actual", "Based on Percentage"]
export const REQUIRED_FIELDS = { partner_name: "Enter the sales partner name", territory: "Select a territory" }

export function newDiscount() {
	return { discount_type: "Based on Percentage", discount_name: "", discount_percentage: 0, discount_amount: 0 }
}

export function fromPartner(detail = {}) {
	return {
		...Object.fromEntries(FORM_FIELDS.map((field) => [field, detail[field] ?? ""])),
		commission_rate: detail.commission_rate ?? 0,
		[DISCOUNTS]: (detail[DISCOUNTS] ?? []).map((row) => ({ ...newDiscount(), ...row })),
	}
}

/** Only changed fields; the discount rows go as one whole list when any of them changed. */
export function getChanges(form, baseline) {
	const changes = Object.fromEntries(FORM_FIELDS.filter((field) => form[field] !== baseline[field]).map((field) => [field, form[field]]))
	if (JSON.stringify(form[DISCOUNTS]) !== JSON.stringify(baseline[DISCOUNTS])) changes[DISCOUNTS] = form[DISCOUNTS]
	return changes
}

export function validatePartner(form) {
	return Object.fromEntries(Object.entries(REQUIRED_FIELDS).filter(([field]) => !String(form[field] ?? "").trim()))
}

const field = (label, value) => ({ label, value })

export function getPartnerFields(doc) {
	return [
		field("Sales Partner", doc.partner_name),
		field("Type", doc.partner_type),
		field("Territory", doc.territory),
		field("Commission %", formatNumber(doc.commission_rate)),
		field("Price List", doc.custom_default_price_list),
	]
}

export function getDiscountText(row) {
	return row.discount_type === "Actual" ? formatNumber(row.discount_amount) : `${formatNumber(row.discount_percentage)}%`
}
