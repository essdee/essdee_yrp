/** Stage identifies a production variant; retain it in data, never in item presentation. */
export function isDisplayAttribute(name) {
	return String(name ?? "").trim().toLowerCase() !== "stage"
}

export function displayAttributes(attributes) {
	return Object.fromEntries(Object.entries(attributes ?? {}).filter(([name]) => isDisplayAttribute(name)))
}

export function attributeSubtitle(attributes) {
	return Object.values(displayAttributes(attributes)).join(" · ")
}

/** CRC rows store positional tuples; filter by name without changing their source positions. */
export function displayAttributeValues(values, names = []) {
	return (values ?? []).filter((_, index) => isDisplayAttribute(names[index]))
}

export function isDisplayColumn(column) {
	return !column.hidden && !(column.fieldname?.startsWith("attribute_") && !isDisplayAttribute(column.fieldname.slice(10)))
}
