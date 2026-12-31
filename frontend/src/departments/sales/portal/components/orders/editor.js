export const ORDER_TYPES = [
	{ label: "Primary (Wholesale)", value: "Primary" },
	{ label: "Secondary (Retail)", value: "Secondary" },
]

/** Fusion OrderEditorView rule order; the toast shows the first failing message. */
export const REQUIRED_RULES = [
	["posting_date", "Select a valid order date."],
	["order_type", "Select an order type."],
	["customer", "Select a customer."],
	["price_list", "Select a price list."],
	["transport", "Select a transport."],
	["uom", "Select a UOM."],
]
export const ITEMS_REQUIRED = "Add at least one order item."
export const COMBO_REQUIRED = "Select a combo for the combo order."
const LOCATION_FIELDS = {
	retail_order_posting_date: null,
	retail_order_latitude: null,
	retail_order_location_address: null,
	retail_order_longitude: null,
	can_view_retail_order_location: false,
}

export function localDateTime(now = new Date()) {
	const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString()
	return { date: local.slice(0, 10), time: local.slice(11, 19) }
}

export function newOrderForm(now = new Date()) {
	const { date, time } = localDateTime(now)
	return {
		order_name: null,
		customer: "",
		customer_name: "",
		price_list: "",
		order_type: "",
		retail_order: "",
		retail_order_summary: "",
		...LOCATION_FIELDS,
		posting_date: date,
		posting_time: time,
		uom: "",
		transport: "",
		transport_1: "",
		comments: "",
		internal_comment: "",
		order_sheet_no: 0,
		sales_person: "",
		is_combo_order: false,
		combo: "",
		agent_projection: "",
		items: [],
		size_types: {},
		canedit: true,
		is_open: false,
		docstatus: 0,
		is_internal_user: false,
		order_status: null,
		commitment_level_label: "",
		commitment_date: null,
		commitment_amount: null,
		created_at: null,
		created_by: null,
		last_mod: null,
		last_mod_by: null,
	}
}

/** Server order (get_order) mapped onto the form; the ease-edit route edits only open orders. */
export function fromOrder(data, { isEaseEdit }) {
	const form = { ...newOrderForm(), ...LOCATION_FIELDS }
	for (const key of Object.keys(form)) {
		if (data[key] !== undefined && data[key] !== null) form[key] = data[key]
	}
	form.order_sheet_no = Number(data.order_sheet_no || 0)
	form.is_combo_order = Boolean(data.is_combo_order)
	form.canedit = isEaseEdit ? Boolean(data.is_open) : Boolean(data.canedit)
	return form
}

export function clearRetailLocation(form) {
	Object.assign(form, LOCATION_FIELDS)
}

/** Errors in rule order; an empty object means the order can be saved. */
export function validateOrder(form) {
	const errors = {}
	for (const [field, message] of REQUIRED_RULES) {
		if (form[field] === null || form[field] === undefined || form[field] === "") errors[field] = message
	}
	if (!form.items?.length) errors.items = ITEMS_REQUIRED
	if (form.is_combo_order && !form.combo) errors.combo = COMBO_REQUIRED
	return errors
}

/** Header buttons (Fusion OrderEditorView :679-715). */
export function getHeaderMode(form, { isNew, isEaseEdit }) {
	if (isNew) return "new"
	if (isEaseEdit && form.is_open && Number(form.docstatus) !== 0) return "ease"
	if (form.canedit) return "draft"
	return "closed"
}

export function canEditOrder(form, { isNew, isEaseEdit }) {
	return Boolean(form.canedit || isNew || (isEaseEdit && form.is_open))
}

export function canEditItems(form, mode) {
	return canEditOrder(form, mode) && Number(form.docstatus) === 0
}

export function toPayload(form) {
	return {
		customer: form.customer,
		last_mod: form.last_mod,
		posting_date: form.posting_date,
		posting_time: form.posting_time,
		order_type: form.order_type,
		price_list: form.price_list,
		order_sheet_no: Number(form.order_sheet_no || 0),
		transport: form.transport,
		sales_person: form.sales_person,
		comments: form.comments,
		internal_comment: form.internal_comment,
		retail_order: form.retail_order,
		retail_order_summary: form.retail_order_summary,
		is_combo_order: form.is_combo_order ? 1 : 0,
		combo: form.is_combo_order ? form.combo : "",
		uom: form.uom,
		items: form.items.map(({ product, uom, qty, multiplier, comment, sources, attributes }) => ({
			product,
			uom,
			qty,
			multiplier,
			comment,
			sources,
			attributes,
		})),
	}
}

export function getQuantityLabel(uom) {
	return /^(piece|pieces|pcs)$/i.test(uom ?? "") ? "Total Pieces" : "Total Boxes"
}

/** Boxes before the multiplier, as Fusion's footer and dialog total show them. */
export function getBaseBoxes(qty = {}) {
	return Object.values(qty).reduce((total, value) => total + (Number(value) || 0), 0)
}

export function getTotalBoxes(items) {
	return items.reduce((total, item) => total + getBaseBoxes(item.qty), 0)
}

/** Editor lines in the ItemSizeGrid shape; `multiplier` feeds the "Mult." column. */
export function toGrid(items, sizeTypes) {
	return {
		size_types: sizeTypes,
		groups: items.map((item) => ({
			key: item.key,
			product_name: item.product_name,
			size_type: item.size_type,
			uom: item.uom,
			attributes: item.attributes ?? {},
			primary_attribute: item.primary_attribute,
			primary_attribute_values: item.primary_attribute_values,
			sizes: item.available_values ?? [],
			qty: item.qty,
			comment: item.comment,
			multiplier: Number(item.multiplier) || 1,
			lot: item.lot,
		})),
	}
}

/** Item dialog validation order (OrderItemEditorDialog :98-133): [field, title, message] or null. */
export function validateItem({ cells, qty, multiplier }) {
	let hasQuantity = false
	for (const cell of cells) {
		const quantity = Number(qty[cell.label])
		if (!Number.isInteger(quantity) || quantity < 0) {
			return [`quantity-${cell.label}`, "Invalid quantity", `Enter a whole-number quantity for ${cell.label}.`]
		}
		if (quantity > 0) hasQuantity = true
	}
	if (!hasQuantity) return [`quantity-${cells[0]?.label}`, "Quantity required", "Enter at least one quantity."]
	if (!Number.isInteger(Number(multiplier)) || Number(multiplier) <= 0) {
		return ["multiplier", "Invalid multiplier", "Multiplier must be a positive whole number."]
	}
	return null
}

export function formatCoordinates(latitude, longitude) {
	return latitude == null || longitude == null ? "" : `Lat: ${latitude} · Lon: ${longitude}`
}

export function openStreetMapEmbedUrl(latitude, longitude) {
	if (latitude == null || longitude == null) return ""
	const offset = 0.008
	const bbox = [longitude - offset, latitude - offset, longitude + offset, latitude + offset].join(",")
	return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${encodeURIComponent(`${latitude},${longitude}`)}`
}

export function openStreetMapLink(latitude, longitude) {
	if (latitude == null || longitude == null) return ""
	const [lat, lon] = [encodeURIComponent(latitude), encodeURIComponent(longitude)]
	return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`
}

/** Resolve the selected secondary attributes without ever collapsing variants sharing a size. */
export function getProductCells(product, attributes = {}) {
	if (!product) return []
	if (!product.variants) return product.cells ?? []
	return product.variants.filter((variant) => Object.entries(variant.attributes).every(([key, value]) => attributes[key] === value))
}
