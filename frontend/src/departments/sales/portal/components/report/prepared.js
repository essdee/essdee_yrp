/** Restore saved backend filters, including date ranges and renamed fields, without today's defaults. */
export function fromReportFilters(filters, saved) {
	return Object.fromEntries(filters.filter((filter) => !filter.local).map((filter) => {
		let value = filter.reportFields
			? filter.reportFields.map((field) => saved[field] ?? "")
			: saved[filter.reportField ?? filter.fieldname]
		if (filter.type === "check") value = Number(value) ? "1" : undefined
		return [filter.fieldname, value]
	}))
}
