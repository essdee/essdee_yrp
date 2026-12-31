import { cloneItem, getTotalBoxes, initializePackedItem, itemKey } from "@/components/order-process/process"

/** Fusion PackingSlipEditorView required header fields, in order, with their inline messages. */
export const REQUIRED_HEADER = [
	["address", "Select a delivery address"],
	["deliverTo", "Delivery address details are required"],
	["transport", "Select a transport"],
	["priceList", "Select a price list"],
	["dispatchLocation", "Select a dispatch location"],
	["packingTeam", "Select a packing team"],
]

export function getHeaderErrors(header) {
	return Object.fromEntries(REQUIRED_HEADER.filter(([field]) => !header[field]).map(([field, message]) => [field, message]))
}

/** Fusion save(): the first item check that fails, as `[title, message]`, or null. */
export function getItemError(items) {
	for (const item of items) {
		const quantities = Object.values(item.qty ?? {}).map(Number)
		if (quantities.some((quantity) => !Number.isInteger(quantity) || quantity < 0) || !quantities.some((quantity) => quantity > 0)) {
			return ["Invalid Quantity", `Enter a positive whole-number quantity for ${item.item_name}.`]
		}
		if (!Number.isInteger(Number(item.multiplier)) || Number(item.multiplier) <= 0) {
			return ["Invalid Multiplier", `Enter a positive whole-number multiplier for ${item.item_name}.`]
		}
		if (!Number.isInteger(Number(item.carton)) || Number(item.carton) < 0) {
			return ["Invalid Cartons", `Enter a valid carton quantity for ${item.item_name}.`]
		}
	}
	return null
}

/** Fusion addItem: an available order line joins under its own client key, so it can sit beside the slip's line. */
export function toAddedItem(source) {
	const item = initializePackedItem(source)
	item._available_key = itemKey(source)
	item._client_key = `available-${itemKey(source)}`
	item.carton_nos = []
	item.carton = 0
	item.split = false
	return item
}

export function getEditorTotalBoxes(items) {
	return items.reduce((total, item) => total + getTotalBoxes(item) * Number(item.multiplier || 1), 0)
}

export function snapshot(items) {
	return {
		quantities: Object.fromEntries(items.map((item) => {
			const quantities = cloneItem(item.qty ?? {})
			if (item.rows && !item.is_additional) {
				for (const label of Object.keys(quantities)) if (!item.rows[label]) delete quantities[label]
			}
			return [itemKey(item), quantities]
		})),
		multipliers: Object.fromEntries(items.map((item) => [itemKey(item), Number(item.multiplier || 1)])),
	}
}
