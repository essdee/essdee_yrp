/** Fusion CartonSlipEditorView logic: quantities are boxes per size key; "default" for lines without sizes. */

const clone = (value) => JSON.parse(JSON.stringify(value))

/** Fusion's InputNumber clamps to the available quantity on blur, before Submit. */
export function clampMoveQuantity(value, available) {
	return Math.max(0, Math.min(Number(value || 0), Number(available || 0)))
}

export function itemKeys(item, sizeTypes = {}) {
	if (item.size_type && item.primary_attribute_values?.length) return item.primary_attribute_values
	return item.size_type ? (sizeTypes[item.size_type] ?? []).map((slot) => slot.label).filter(Boolean) : ["default"]
}

export function itemTotal(item, sizeTypes) {
	return itemKeys(item, sizeTypes).reduce((sum, key) => sum + Number(item.qty?.[key] || 0), 0)
}

export function cartonTotal(carton, sizeTypes) {
	return carton.items.reduce((sum, item) => sum + itemTotal(item, sizeTypes), 0)
}

function addQuantities(target, source, sizeTypes) {
	for (const key of itemKeys(target, sizeTypes)) target.qty[key] = Number(target.qty?.[key] || 0) + Number(source.qty?.[key] || 0)
}

function subtractQuantities(target, source, sizeTypes) {
	for (const key of itemKeys(target, sizeTypes)) target.qty[key] = Math.max(0, Number(target.qty?.[key] || 0) - Number(source.qty?.[key] || 0))
}

/** Remaining lines and the fixed carton list: max(slip cartons, saved cartons, highest number, 1). */
export function loadCartons(data) {
	const sizeTypes = data.size_types ?? {}
	const remaining = (data.items ?? []).map((item) => ({ ...clone(item), qty: { ...item.qty } }))
	const existing = data.cartons ?? {}
	const numbers = Object.keys(existing).map(Number).filter((number) => number > 0)
	const count = Math.max(Number(data.no_of_carton || 0), numbers.length, numbers.length ? Math.max(...numbers) : 0, 1)
	const byKey = Object.fromEntries(remaining.map((item) => [item.key, item]))
	const cartons = Array.from({ length: count }, (_, index) => {
		const number = index + 1
		const items = (existing[number] ?? existing[String(number)] ?? [])
			.filter((entry) => byKey[entry.key])
			.map((entry) => ({ ...clone(byKey[entry.key]), qty: { ...entry.qty } }))
		return { number, items }
	})
	for (const carton of cartons) for (const item of carton.items) subtractQuantities(byKey[item.key], item, sizeTypes)
	return { remaining, cartons }
}

/** Fusion confirmAssignment: the toast to show, or null after moving the quantities. */
export function applyAssignment({ cartons }, pending, sizeTypes) {
	const target = cartons.find((carton) => carton.number === Number(pending?.targetCarton))
	if (!pending || !target) return ["Carton Required", "Select a carton."]
	const moved = { ...clone(pending.item), qty: {} }
	let movedTotal = 0
	for (const key of itemKeys(pending.item, sizeTypes)) {
		const quantity = Number(pending.quantities?.[key] || 0)
		const available = Number(pending.item.qty?.[key] || 0)
		if (quantity < 0 || quantity > available) return ["Invalid Quantity", `${key} quantity cannot exceed ${available}.`]
		moved.qty[key] = quantity
		movedTotal += quantity
	}
	if (movedTotal <= 0) return ["Quantity Required", "Enter at least one quantity to move."]
	const existing = target.items.find((entry) => entry.key === moved.key)
	if (existing) addQuantities(existing, moved, sizeTypes)
	else target.items.push(moved)
	subtractQuantities(pending.item, moved, sizeTypes)
	if (pending.source?.type === "carton" && itemTotal(pending.item, sizeTypes) <= 0) {
		cartons[pending.source.cartonIndex].items.splice(pending.source.itemIndex, 1)
	}
	return null
}

/** Fusion returnItem: the whole carton line goes back to the available items. */
export function returnItem({ remaining, cartons }, cartonIndex, itemIndex, sizeTypes) {
	const item = cartons[cartonIndex].items[itemIndex]
	const source = remaining.find((entry) => entry.key === item.key)
	if (source) addQuantities(source, item, sizeTypes)
	cartons[cartonIndex].items.splice(itemIndex, 1)
}

/** Fusion requestSave checks, in order: the toast to show, or null. */
export function getSaveError({ remaining, cartons }, sizeTypes) {
	if (remaining.some((item) => itemTotal(item, sizeTypes) > 0)) {
		return ["Items Remaining", "Move every packing-slip quantity into a carton before saving."]
	}
	const empty = cartons.find((carton) => !carton.items.length)
	if (empty) return ["Empty Carton", `Carton ${empty.number} has no items.`]
	return null
}

/** Fusion buildRequest: `{cartonNo: [{key, qty}]}`. */
export function buildRequest(cartons) {
	return Object.fromEntries(cartons.map((carton) => [carton.number, carton.items.map((item) => ({ key: item.key, qty: { ...item.qty } }))]))
}
