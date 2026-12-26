import { getProductCells } from "@/components/orders/editor"

export const QUANTITY_LABEL = "Quantity"

/** Fusion itemKey: an order line, or the client key of an additional item. */
export function itemKey(item) {
	return item._client_key || item.key
}

export function getTotalBoxes(item) {
	return Object.values(item.qty ?? {}).reduce((total, value) => total + Math.max(0, Number(value) || 0), 0)
}

/** Fusion groupItemsByCustomer, in first-appearance order. */
export function groupItemsByCustomer(items) {
	const groups = new Map()
	for (const item of items ?? []) {
		if (!groups.has(item.customer)) {
			groups.set(item.customer, {
				customer: item.customer,
				customerName: item.customer_name || item.customer,
				salesPartner: item.sales_partner || "",
				city: item.city || "",
				items: [],
			})
		}
		groups.get(item.customer).items.push(item)
	}
	return [...groups.values()]
}

export function groupItemsByOrder(items) {
	const groups = new Map()
	for (const item of items ?? []) {
		if (!groups.has(item.order)) {
			groups.set(item.order, {
				order: item.order,
				orderDate: item.order_date,
				orderType: item.order_type,
				priceList: item.price_list,
				transport: item.transport,
				comment: item.comment,
				items: [],
			})
		}
		groups.get(item.order).items.push(item)
	}
	return [...groups.values()]
}

/** Fusion matchesFindQuery: any text value contains the query, case-insensitive. */
export function matchesQuery(value, query) {
	const needle = String(query ?? "").trim().toLowerCase()
	if (!needle) return true
	const parts = []
	const collect = (entry) => {
		if (entry == null) return
		if (typeof entry === "object") Object.values(entry).forEach(collect)
		else parts.push(String(entry).toLowerCase())
	}
	collect(value)
	return parts.some((part) => part.includes(needle))
}

export function cloneItem(item) {
	return structuredClone(JSON.parse(JSON.stringify(item)))
}

/** Fusion initializePackedItem. */
export function initializePackedItem(source) {
	const item = cloneItem(source)
	item.carton = Number(item.carton || 0)
	item.split = Boolean(item.split)
	item.carton_nos = [...(item.carton_nos ?? [])]
	return item
}

/** Fusion OrderProcessPacking validateForm. */
export function validateForm(form, packedItems) {
	if (!packedItems.length) return "Add an item to the packing slip."
	if (form.standingInstructionsDisplay && !form.instructionRead) return "Read and confirm the standing instructions."
	if (!form.address || !form.deliverTo) return "Select a delivery address."
	if (!form.dispatchLocation) return "Select a dispatch location."
	if (!form.transport) return "Select a transport."
	if (!form.priceList) return "Select a price list."
	if (!form.packingTeam) return "Select a packing team."
	return validatePackedQuantities(packedItems)
}

/** Fusion validatePackedQuantities. */
export function validatePackedQuantities(items) {
	for (const item of items) {
		let hasQuantity = false
		for (const [key, value] of Object.entries(item.qty ?? {})) {
			const quantity = Number(value || 0)
			if (!Number.isInteger(quantity) || quantity < 0) return `${item.item_name}: ${key} must be a non-negative whole number.`
			if (quantity > 0) hasQuantity = true
		}
		if (!hasQuantity) return `${item.item_name}: enter at least one quantity.`
		if (!Number.isInteger(Number(item.multiplier)) || Number(item.multiplier) <= 0) {
			return `${item.item_name}: multiplier must be a positive whole number.`
		}
		if (!Number.isInteger(Number(item.carton)) || Number(item.carton) < 0) {
			return `${item.item_name}: cartons must be a non-negative whole number.`
		}
	}
	return null
}

/** Fusion calculateCartonAssignments: sets `carton_nos`, returns the first error or null. */
export function calculateCartonAssignments(items) {
	for (const item of items) item.carton_nos = []
	const single = items.filter((item) => !item.split)
	const split = items.filter((item) => item.split)
	let cartonNumber = 1
	let totalCartons = 0
	let previousCount = -1
	let processed = 0
	for (const item of single) {
		const count = Number(item.carton || 0)
		const boxes = getTotalBoxes(item) * Number(item.multiplier || 1)
		if (!Number.isInteger(count) || count < 0) return `${item.item_name}: enter a valid carton quantity.`
		if (count > boxes) return `${item.item_name}: carton quantity cannot exceed packed boxes.`
		if (previousCount === 0 && count > 0 && count !== 1) {
			return `${item.item_name}: enter one carton after an item sharing the previous carton.`
		}
		if (count === 0) item.carton_nos.push(cartonNumber)
		for (let index = 0; index < count; index += 1) item.carton_nos.push(cartonNumber++)
		totalCartons += count
		processed += 1
		if (processed === single.length) cartonNumber -= 1
		previousCount = count
	}
	for (const item of split) {
		if (!totalCartons) return `${item.item_name}: enter cartons on the other items before splitting evenly.`
		if (getTotalBoxes(item) * Number(item.multiplier || 1) < totalCartons) {
			return `${item.item_name}: packed boxes are insufficient for an even carton split.`
		}
		item.carton = 0
		item.carton_nos = Array.from({ length: totalCartons }, (_, index) => index + 1)
	}
	if (cartonNumber !== totalCartons) return "The carton split-up cannot be calculated for the entered carton data."
	return null
}

export async function loadPackingProducts(items, getProduct) {
	const products = await Promise.all([...new Set(items.map((item) => item.product).filter(Boolean))].map((product) => getProduct(product).catch(() => null)))
	for (const item of items) {
		const product = products.find((entry) => entry?.product === item.product)
		if (!product) continue
		const defaults = Object.fromEntries(Object.entries(product.attribute_values ?? {}).filter(([, values]) => values.length === 1).map(([key, values]) => [key, values[0]]))
		const cells = getProductCells(product, { ...defaults, ...item.attributes })
		item.items = { ...item.items, ...Object.fromEntries(cells.map((cell) => [cell.label, cell.item_code])) }
	}
}

export function packingQuantityKeys(item, original = item.qty ?? {}) {
	return Object.keys({ ...original, ...item.items })
}

export function makePackingSlipRequest(form, packedItems, originalQuantities) {
	return {
		customer: form.customer,
		address: form.address,
		price_list: form.priceList,
		transport: form.transport,
		dispatch_location: form.dispatchLocation,
		packing_team: form.packingTeam || null,
		comments: form.comments,
		disable_carton: form.disableCarton ? 1 : 0,
		instruction_acknowledged: form.instructionRead ? 1 : 0,
		schemes: (form.schemes ?? []).map((scheme) => ({ scheme })),
		transport_acknowledge: form.transportAcknowledge ? 1 : 0,
		...(form.finalizedDiscounts ? { finalized_discounts: form.finalizedDiscounts } : {}),
		...(form.customNamingSeries ? { custom_naming_series: form.customNamingSeries } : {}),
		items: packedItems.map((item) => {
			const allowed = packingQuantityKeys(item, originalQuantities[itemKey(item)])
			return {
				order: item.order || "",
				is_additional: item.is_additional ? 1 : 0,
				product: item.product,
				attributes: item.attributes,
				item_name: item.item_name,
				rows: item.rows ?? {},
				qty: Object.fromEntries(allowed.map((key) => [key, Number(item.qty?.[key] ?? 0)])),
				multiplier: Number(item.multiplier),
				carton: Number(item.carton || 0),
				split: Boolean(item.split),
			}
		}),
	}
}

/** Additional order items (OrderItemsEditor lines) as packed items with no order. */
export function toAdditionalItems(lines, customer, createdAt = Date.now()) {
	return lines.map((line, index) =>
		initializePackedItem({
			_client_key: `additional-${createdAt}-${index}`,
			key: `additional-${createdAt}-${index}`,
			customer,
			order: "",
			is_additional: 1,
			product: line.product,
			item_name: line.product_name,
			size_type: line.size_type,
			uom: line.uom || "Box",
			attributes: line.attributes ?? {},
			primary_attribute: line.primary_attribute,
			primary_attribute_values: line.primary_attribute_values,
			qty: { ...line.qty },
			items: {},
			rows: {},
			multiplier: Number(line.multiplier) || 1,
			carton: 0,
			split: false,
		}),
	)
}

/** Fusion address select: the Deliver To text of `address`, ignored once another address is chosen. */
export async function setDeliverTo(form, address, getDeliverTo) {
	form.address = address || ""
	form.deliverTo = ""
	if (!form.address) return
	const deliverTo = await getDeliverTo(form.address).catch(() => "")
	if (form.address === address) form.deliverTo = deliverTo || ""
}
