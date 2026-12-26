/** Fields the Sales Person form edits, in the server's edit list; `enabled` stands for both enabled flags. */
export const FORM_FIELDS = ["sales_person_name", "parent_sales_person", "is_group", "enabled", "hrms_id", "yrp_sales_partner", "yrp_customers"]

export function fromPerson(detail = {}) {
	return {
		sales_person_name: detail.sales_person_name ?? "",
		parent_sales_person: detail.parent_sales_person ?? "",
		is_group: detail.is_group ?? 0,
		enabled: detail.enabled ?? 1,
		hrms_id: detail.hrms_id ?? "",
		yrp_sales_partner: detail.yrp_sales_partner ?? "",
		yrp_customers: [...(detail.yrp_customers ?? [])],
	}
}

/** Only changed fields; the customers go as one whole list when they changed. */
export function getChanges(form, baseline) {
	return Object.fromEntries(FORM_FIELDS.filter((field) => JSON.stringify(form[field]) !== JSON.stringify(baseline[field])).map((field) => [field, form[field]]))
}

/** Assigned customers are the Sales Partner's own customers, as yrp's Sales Person validation requires. */
export const getCustomerQuery = (values) => ({ filters: { default_sales_partner: values.yrp_sales_partner || "" } })
