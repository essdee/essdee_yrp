export function majorColour(row) {
	const major = row?.item_keys?.major_colour
	if (major) return major
	let combination = row?.set_combination
	if (typeof combination === "string") {
		try {
			combination = JSON.parse(combination)
		} catch {
			return ""
		}
	}
	return combination?.major_colour || ""
}

export function attributeDisplay(row, attribute) {
	const value = row?.attributes?.[attribute]
	const major = attribute === "Colour" && value ? majorColour(row) : ""
	return major && major !== value ? `${value} (${major})` : value
}
