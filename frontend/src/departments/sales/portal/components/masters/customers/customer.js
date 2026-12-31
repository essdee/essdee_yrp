import { formatNumber } from "@/components/list/format"

export const CUSTOMER_TYPES = ["Company", "Individual", "Partnership"]
export const GST_CATEGORIES = [
	"Registered Regular",
	"Registered Composition",
	"Unregistered",
	"SEZ",
	"Overseas",
	"Deemed Export",
	"UIN Holders",
	"Tax Deductor",
	"Tax Collector",
	"Input Service Distributor",
]
export const ADDRESS_TYPES = ["Billing", "Shipping", "Office", "Shop", "Warehouse", "Other"]

/** Fields the form edits, in the server's edit list; the sales partner is offered only when allowed. */
export const FORM_FIELDS = [
	"customer_name",
	"customer_type",
	"gst_category",
	"customer_group",
	"territory",
	"default_sales_partner",
	"city",
	"transport",
	"goods_destination",
	"default_price_list",
	"payment_terms",
	"terms_and_condition",
	"cd_days",
	"standing_instruction",
	"gstin",
	"pan",
	"tax_category",
	"exempt_from_sales_tax",
]
export const REQUIRED_FIELDS = { customer_name: "Enter the customer name", customer_type: "Select a customer type", gst_category: "Select a GST category" }

export function newCustomerForm() {
	return { ...Object.fromEntries(FORM_FIELDS.map((field) => [field, ""])), customer_type: "Company", gst_category: "Unregistered", cd_days: 0, exempt_from_sales_tax: 0 }
}

export function fromCustomer(detail) {
	return Object.fromEntries(FORM_FIELDS.map((field) => [field, detail[field] ?? ""]))
}

/** Only the fields that differ from the loaded customer, so a save never sends what the user may not edit. */
export function getChanges(form, baseline) {
	return Object.fromEntries(FORM_FIELDS.filter((field) => form[field] !== baseline[field]).map((field) => [field, form[field]]))
}

/** A new customer sends every filled field, defaults included. */
export function getNewValues(form) {
	return Object.fromEntries(FORM_FIELDS.filter((field) => form[field] !== "" && form[field] !== null).map((field) => [field, form[field]]))
}

export function validateCustomer(form) {
	return Object.fromEntries(Object.entries(REQUIRED_FIELDS).filter(([field]) => !String(form[field] ?? "").trim()))
}

const field = (label, value, extra = {}) => ({ label, value, ...extra })

/** FieldGrid sections of the customer detail dialog. */
export function getCustomerSections(doc) {
	return [
		{
			key: "overview",
			title: "Overview",
			fields: [
				field("Customer Name", doc.customer_name, { strong: true }),
				field("Type", doc.customer_type),
				field("Customer Group", doc.customer_group),
				field("Territory", doc.territory),
				field("Sales Partner", doc.default_sales_partner),
				field("City", doc.city),
				field("Transport", doc.transport),
				field("Goods Destination", doc.goods_destination),
			],
		},
		{
			key: "tax",
			title: "Tax",
			fields: [
				field("GST Category", doc.gst_category),
				field("GSTIN", doc.gstin),
				field("PAN", doc.pan),
				field("Tax Category", doc.tax_category),
			],
		},
		{
			key: "selling",
			title: "Selling",
			fields: [
				field("Price List", doc.default_price_list),
				field("Payment Terms", doc.payment_terms),
				field("Terms and Condition", doc.terms_and_condition),
				field("CD Days", doc.cd_days ? formatNumber(doc.cd_days) : ""),
				field("Dispatch Channels", doc.dispatch_channels.join(", ")),
				field("Standing Instruction", doc.standing_instruction, { wide: true }),
			],
		},
	]
}

export function getAddressText(address) {
	return [address.address_line1, address.address_line2, address.city, address.state, address.pincode].filter(Boolean).join(", ")
}

export const ADDRESS_FIELDS = ["address_title", "address_type", "address_line1", "address_line2", "city", "state", "country", "pincode", "phone", "email_id", "gstin"]
export const CONTACT_FIELDS = ["first_name", "last_name", "designation", "mobile_no", "email_id"]

/** A blank or loaded Address/Contact form, keeping only the fields the server accepts. */
export function getLinkedForm(doctype, record = {}) {
	const fields = doctype === "Address" ? ADDRESS_FIELDS : CONTACT_FIELDS
	const defaults = doctype === "Address" ? { address_type: "Billing", country: "India" } : {}
	return Object.fromEntries(fields.map((name) => [name, record[name] ?? defaults[name] ?? ""]))
}
