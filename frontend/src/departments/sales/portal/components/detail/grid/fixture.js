const slots = (start) => Array.from({ length: 10 }, (_, index) => ({ slot: `size${index + 1}`, label: `${start + index * 5} cm` }))

function group(product, sizeType, qty, extra = {}) {
	const total = Object.values(qty).reduce((sum, value) => sum + value, 0)
	return { key: product, product, product_name: product, size_type: sizeType, uom: "Box", attributes: {}, qty, delivered: {}, cancelled: {}, pending: qty, total, rows: {}, links: {}, ...extra }
}

/** Spec 2.5: three Products of three size types, Box rows. */
export const gridFixture = {
	size_types: {
		"75 - 120": slots(75),
		"45 - 90": slots(45),
		"Free Size": [{ slot: "size1", label: "Free Size" }],
	},
	groups: [
		group("AISHWARYA PLAIN", "75 - 120", { "75 cm": 2, "80 cm": 3, "110 cm": 1 }, { pieces: 60, delivered: { "75 cm": 2 }, cancelled: { "80 cm": 1 }, pending: { "80 cm": 2, "110 cm": 1 } }),
		group("Aarav T-Shirt", "45 - 90", { "60 cm": 4, "75 cm": 2 }, { pieces: 30 }),
		group("4Way Leggings", "Free Size", { "Free Size": 5 }, { pieces: 25 }),
	],
}
