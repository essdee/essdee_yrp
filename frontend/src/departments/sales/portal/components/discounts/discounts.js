export const DISCOUNT_TYPES = [
	{ label: "Actual", value: "Actual" },
	{ label: "Based on Percentage", value: "Based on Percentage" },
]
export const FREIGHT_NAME = "Special Discount"

/** Fusion "Add Discount": a blank Actual row the user names. */
export function newDiscountRow() {
	return { discount_name: "", discount_type: "Actual", discount_percentage: 0, discount_amount: 0, per_carton: 0, source: "Manual" }
}

/** Fusion dialog hydrate: freight per carton from the Freight row, else the suggestion; the table leaves out Freight and Scheme rows. */
export function splitDiscounts(rows, suggestedPerCarton, defaultSource = "Manual") {
	const list = rows ?? []
	const freight = list.find((row) => row.source === "Freight")
	return {
		freightPerCarton: Number(freight?.per_carton || suggestedPerCarton || 0),
		rows: list
			.filter((row) => !["Freight", "Scheme"].includes(row.source))
			.map((row) => ({
				discount_name: row.discount_name || "",
				discount_type: row.discount_type || "Actual",
				discount_percentage: Number(row.discount_percentage) || 0,
				discount_amount: Number(row.discount_amount) || 0,
				per_carton: 0,
				source: row.source || defaultSource,
			})),
	}
}

/** Fusion confirm/save: a Freight "Special Discount" row first when freight applies, then the named rows,
 * each keeping only its percentage or its amount. */
export function buildDiscountRows(rows, { applyFreight, freightPerCarton }) {
	const output = []
	if (applyFreight && Number(freightPerCarton) > 0) {
		output.push({
			discount_type: "Actual",
			discount_name: FREIGHT_NAME,
			discount_percentage: 0,
			discount_amount: 0,
			per_carton: Number(freightPerCarton),
			source: "Freight",
		})
	}
	for (const row of rows) {
		const name = row.discount_name?.trim()
		if (!name) continue
		const percentage = row.discount_type === "Based on Percentage"
		output.push({
			discount_name: name,
			discount_type: row.discount_type || "Actual",
			discount_percentage: percentage ? Number(row.discount_percentage) || 0 : 0,
			discount_amount: percentage ? 0 : Number(row.discount_amount) || 0,
			per_carton: 0,
			source: row.source || "Manual",
		})
	}
	return output
}

/** Freight per carton must be > 0 when freight applies and the transporter is not Freight Not Mandatory. */
export function getFreightError({ applyFreight, requireFreight, freightPerCarton }) {
	if (!applyFreight || !requireFreight || Number(freightPerCarton) > 0) return null
	return ["Freight Required", "Enter Freight per Carton greater than 0. This transporter is not marked Freight Not Mandatory."]
}

/** Moves a row up (-1) or down (+1); the ends stay put. */
export function moveDiscountRow(rows, index, offset) {
	const target = index + offset
	if (target < 0 || target >= rows.length) return rows
	const next = [...rows]
	next.splice(target, 0, ...next.splice(index, 1))
	return next
}
