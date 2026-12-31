import { describe, expect, it } from "vitest"
import { applyAssignment, buildRequest, cartonTotal, clampMoveQuantity, getSaveError, itemKeys, itemTotal, loadCartons, returnItem } from "./cartons"
import { getWorkflowActions } from "./workflow"

const sizeTypes = { Kids: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }] }
const editor = (overrides = {}) => ({
	no_of_carton: 2,
	size_types: sizeTypes,
	items: [
		{ key: "a", item_name: "Tee", size_type: "Kids", qty: { S: 4, M: 2 } },
		{ key: "b", item_name: "Cap", size_type: null, qty: { default: 3 } },
	],
	cartons: {},
	...overrides,
})

describe("carton editor", () => {
	it("clamps entered quantities like Fusion without rounding fractional moves", () => {
		expect(clampMoveQuantity(-1, 10)).toBe(0)
		expect(clampMoveQuantity(11, 10)).toBe(10)
		expect(clampMoveQuantity(1.5, 10)).toBe(1.5)
		expect(clampMoveQuantity("", 10)).toBe(0)
		const state = loadCartons(editor({ cartons: { 1: [{ key: "a", qty: { S: 3 } }] } }))
		const item = state.remaining[0]
		const quantity = clampMoveQuantity(11, item.qty.S)
		expect(quantity).toBe(1)
		expect(applyAssignment(state, { item, targetCarton: "2", quantities: { S: quantity } }, sizeTypes)).toBeNull()
		expect(state.cartons[1].items[0].qty.S).toBe(1)
	})

	it("offers the product sizes rather than every slot in its size type", () => {
		const data = editor()
		data.items[0].primary_attribute_values = ["S"]
		data.items[0].qty = { S: 4 }
		const state = loadCartons(data)
		const item = state.remaining[0]
		expect(itemKeys(item, sizeTypes)).toEqual(["S"])
		expect(applyAssignment(state, { item, targetCarton: "1", quantities: { S: 4 } }, sizeTypes)).toBeNull()
		expect(buildRequest(state.cartons)[1][0].qty).toEqual({ S: 4 })
		returnItem(state, 0, 0, sizeTypes)
		expect(item.qty).toEqual({ S: 4 })
		expect(itemKeys(state.remaining[1], sizeTypes)).toEqual(["default"])
	})

	it("starts with the slip's cartons and takes saved cartons out of the available items", () => {
		const state = loadCartons(editor({ cartons: { 1: [{ key: "a", qty: { S: 4 } }], 3: [{ key: "b", qty: { default: 1 } }] } }))
		expect(state.cartons.map((carton) => carton.number)).toEqual([1, 2, 3])
		expect(state.remaining.map((item) => itemTotal(item, sizeTypes))).toEqual([2, 2])
		expect(cartonTotal(state.cartons[0], sizeTypes)).toBe(4)
		expect(loadCartons(editor({ no_of_carton: 0 })).cartons).toHaveLength(1)
	})

	it("checks an assignment in Fusion order", () => {
		const state = loadCartons(editor())
		const item = state.remaining[0]
		const move = (targetCarton, quantities) => applyAssignment(state, { item, targetCarton, quantities }, sizeTypes)
		expect(move("9", { S: 1 })).toEqual(["Carton Required", "Select a carton."])
		expect(move("1", { S: 5 })).toEqual(["Invalid Quantity", "S quantity cannot exceed 4."])
		expect(move("1", { S: -1 })).toEqual(["Invalid Quantity", "S quantity cannot exceed 4."])
		expect(move("1", { S: 0, M: 0 })).toEqual(["Quantity Required", "Enter at least one quantity to move."])
		expect(move("1", { S: 3 })).toBeNull()
		expect(move("1", { S: 1, M: 1 })).toBeNull()
		expect(state.cartons[0].items).toEqual([{ ...item, qty: { S: 4, M: 1 } }])
		expect(item.qty).toEqual({ S: 0, M: 1 })
	})

	it("moves between cartons and returns a whole line", () => {
		const state = loadCartons(editor({ cartons: { 1: [{ key: "b", qty: { default: 3 } }] } }))
		const source = state.cartons[0].items[0]
		const problem = applyAssignment(state, { item: source, targetCarton: "2", quantities: { default: 3 }, source: { type: "carton", cartonIndex: 0, itemIndex: 0 } }, sizeTypes)
		expect(problem).toBeNull()
		expect(state.cartons.map((carton) => carton.items.length)).toEqual([0, 1])
		returnItem(state, 1, 0, sizeTypes)
		expect(state.cartons[1].items).toEqual([])
		expect(state.remaining[1].qty).toEqual({ default: 3 })
	})

	it("blocks a save with quantities left or an empty carton, then builds the Fusion request", () => {
		const state = loadCartons(editor())
		expect(getSaveError(state, sizeTypes)).toEqual(["Items Remaining", "Move every packing-slip quantity into a carton before saving."])
		applyAssignment(state, { item: state.remaining[0], targetCarton: "1", quantities: { S: 4, M: 2 } }, sizeTypes)
		applyAssignment(state, { item: state.remaining[1], targetCarton: "1", quantities: { default: 3 } }, sizeTypes)
		expect(getSaveError(state, sizeTypes)).toEqual(["Empty Carton", "Carton 2 has no items."])
		expect(buildRequest(state.cartons)).toEqual({ 1: [{ key: "a", qty: { S: 4, M: 2 } }, { key: "b", qty: { default: 3 } }], 2: [] })
	})
})

describe("carton actions", () => {
	const allow = (key) => key.endsWith("editCarton")
	it("shows Edit Carton on Draft and Packing Completed slips with cartons enabled", () => {
		expect(getWorkflowActions({ status: "Draft" }, allow)).toEqual(["editCarton"])
		expect(getWorkflowActions({ status: "Packing Completed" }, allow)).toEqual(["editCarton"])
		expect(getWorkflowActions({ status: "Packing Initiated" }, allow)).toEqual([])
		expect(getWorkflowActions({ status: "Draft", disable_carton_slip: 1 }, allow)).toEqual([])
		expect(getWorkflowActions({ status: "Draft" }, () => false)).toEqual([])
	})
})
