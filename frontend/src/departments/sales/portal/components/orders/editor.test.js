import { describe, expect, it } from "vitest"
import itemDialogSource from "./OrderItemDialog.vue?raw"
import itemsEditorSource from "./OrderItemsEditor.vue?raw"
import {
	canEditItems,
	canEditOrder,
	fromOrder,
	getHeaderMode,
	getQuantityLabel,
	getTotalBoxes,
	localDateTime,
	newOrderForm,
	openStreetMapLink,
	formatCoordinates,
	toGrid,
	toPayload,
	validateItem,
	validateOrder,
} from "./editor"

const NEW = { isNew: true, isEaseEdit: false }
const EDIT = { isNew: false, isEaseEdit: true }
const line = (qty, multiplier = 1) => ({ key: "l1", product: "P", product_name: "Vest", size_type: "T", uom: "Box", qty, multiplier, comment: "c", sources: {} })

describe("order editor validation", () => {
	it("reports the Fusion messages in rule order", () => {
		const form = { ...newOrderForm(), posting_date: "", uom: "" }
		expect(Object.values(validateOrder(form))).toEqual([
			"Select a valid order date.",
			"Select an order type.",
			"Select a customer.",
			"Select a price list.",
			"Select a transport.",
			"Select a UOM.",
			"Add at least one order item.",
		])
		const complete = { ...form, posting_date: "2026-10-06", order_type: "Primary", customer: "C", price_list: "PL", transport: "T", uom: "Box", items: [line({ S: 1 })] }
		expect(validateOrder(complete)).toEqual({})
		expect(validateOrder({ ...complete, is_combo_order: true })).toEqual({ combo: "Select a combo for the combo order." })
		expect(validateOrder({ ...complete, is_combo_order: true, combo: "Retailer Combo 1" })).toEqual({})
	})

	it("checks item quantities, then that one is set, then the multiplier", () => {
		const cells = [{ label: "S" }, { label: "M" }]
		expect(validateItem({ cells, qty: { S: 1.5, M: 0 }, multiplier: 1 })).toEqual(["quantity-S", "Invalid quantity", "Enter a whole-number quantity for S."])
		expect(validateItem({ cells, qty: { S: 0, M: 0 }, multiplier: 1 })).toEqual(["quantity-S", "Quantity required", "Enter at least one quantity."])
		expect(validateItem({ cells, qty: { S: 2, M: 0 }, multiplier: 0 })).toEqual(["multiplier", "Invalid multiplier", "Multiplier must be a positive whole number."])
		expect(validateItem({ cells, qty: { S: 2, M: 0 }, multiplier: 3 })).toBeNull()
	})
})

describe("order editor state", () => {
	it("chooses the Fusion header buttons by route and order state", () => {
		expect(getHeaderMode(newOrderForm(), NEW)).toBe("new")
		const submitted = fromOrder({ docstatus: 1, is_open: true, canedit: false }, EDIT)
		expect(getHeaderMode(submitted, EDIT)).toBe("ease")
		expect([canEditOrder(submitted, EDIT), canEditItems(submitted, EDIT)]).toEqual([true, false])
		const draft = fromOrder({ docstatus: 0, is_open: true, canedit: true }, EDIT)
		expect(getHeaderMode(draft, EDIT)).toBe("draft")
		expect(canEditItems(draft, EDIT)).toBe(true)
		const closed = fromOrder({ docstatus: 1, is_open: false, canedit: false }, EDIT)
		expect(getHeaderMode(closed, EDIT)).toBe("closed")
		expect(canEditOrder(closed, EDIT)).toBe(false)
	})

	it("defaults the order date and time to local now", () => {
		const now = new Date(2026, 9, 6, 9, 5, 7)
		expect(localDateTime(now)).toEqual({ date: "2026-10-06", time: "09:05:07" })
		expect(newOrderForm(now)).toMatchObject({ posting_date: "2026-10-06", posting_time: "09:05:07", order_sheet_no: 0 })
	})

	it("sends only editor fields and line data, keeping each line's UOM", () => {
		const form = { ...newOrderForm(), customer: "C", uom: "Piece", items: [line({ S: 2 }, 3)], order_sheet_no: "4" }
		const payload = toPayload(form)
		expect([payload.order_sheet_no, payload.uom]).toEqual([4, "Piece"])
		expect(payload.items).toEqual([{ product: "P", uom: "Box", qty: { S: 2 }, multiplier: 3, comment: "c", sources: {} }])
		expect(payload).not.toHaveProperty("canedit")
	})

	it("hydrates and sends the combo, and only hydrates the read-only legacy fields", () => {
		const data = { is_combo_order: 1, combo: "Retailer Combo 1", agent_projection: "P1", transport_1: "Old lorry" }
		const form = fromOrder(data, EDIT)
		expect(form).toMatchObject({ is_combo_order: true, combo: "Retailer Combo 1", agent_projection: "P1", transport_1: "Old lorry" })
		expect(toPayload(form)).toMatchObject({ is_combo_order: 1, combo: "Retailer Combo 1" })
		expect(toPayload(form)).not.toHaveProperty("agent_projection")
		expect(toPayload(form)).not.toHaveProperty("transport_1")
		expect(toPayload({ ...form, is_combo_order: false })).toMatchObject({ is_combo_order: 0, combo: "" })
	})

	it("limits Add Item to the combo's templates, as Fusion's item select", () => {
		expect(itemsEditorSource).toContain(':allowed-items="allowedItems"')
		expect(itemDialogSource).toMatch(/<Select v-if="!initialItem && allowedItems.length" v-model="product" label="Item" placeholder="Select item" :options="allowedItems" \/>/)
		expect(itemDialogSource).toMatch(/<LinkInput v-else-if="!initialItem"/)
	})

	it("totals boxes before the multiplier and maps lines onto the size grid", () => {
		const items = [line({ S: 2, M: 1 }, 3), { ...line({ S: 4 }), key: "l2" }]
		expect(getTotalBoxes(items)).toBe(7)
		const grid = toGrid(items, { T: [] })
		expect(grid.groups[0]).toMatchObject({ key: "l1", qty: { S: 2, M: 1 }, multiplier: 3, comment: "c" })
		expect([getQuantityLabel("Box"), getQuantityLabel("Piece"), getQuantityLabel("")]).toEqual(["Total Boxes", "Total Pieces", "Total Boxes"])
	})

	it("formats retail visit coordinates latitude first", () => {
		expect(formatCoordinates(12.9, 77.5)).toBe("Lat: 12.9 · Lon: 77.5")
		expect(formatCoordinates(null, null)).toBe("")
		expect(openStreetMapLink(12.9, 77.5)).toBe("https://www.openstreetmap.org/?mlat=12.9&mlon=77.5#map=17/12.9/77.5")
	})
})

it("keeps secondary attribute variants distinct and supports plain quantities", async () => {
	const { getProductCells, toGrid, toPayload, newOrderForm } = await import("./editor")
	const product = { variants: [
		{ label: "S", item_code: "BLUE-S", attributes: { Colour: "Blue" } },
		{ label: "S", item_code: "RED-S", attributes: { Colour: "Red" } },
	] }
	expect(getProductCells(product, {})).toEqual([])
	expect(getProductCells(product, { Colour: "Red" }).map((cell) => cell.item_code)).toEqual(["RED-S"])
	const item = { product: "Tee", attributes: { Colour: "Red" }, primary_attribute: "Size", primary_attribute_values: ["S"], qty: { S: 2 }, multiplier: 3 }
	expect(toPayload({ ...newOrderForm(), items: [item] }).items[0].attributes).toEqual({ Colour: "Red" })
	expect(toGrid([item], {}).groups[0].attributes).toEqual({ Colour: "Red" })
	expect(getProductCells({ variants: [{ label: "Quantity", item_code: "Plain", attributes: {} }] })).toHaveLength(1)
})
