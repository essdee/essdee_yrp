import { describe, expect, it } from "vitest"
import { applyChildren, applyRows, createCrc, getEditorError, getOutputRows, getRoundedValue, recomputeRowValues, toSaveRows } from "./crc"

const DETAIL = { attributes: ["Colour"], primary_attribute: "Size", attribute_values: { Colour: ["Black", "White"], Size: ["S", "M"] }, pieces_per_box: 1 }

function fill(crc) {
	Object.assign(crc.sales_ratio[0].qty, { S: 80, M: 20 })
	Object.assign(crc.current_order[0].qty, { S: 900, M: 100 })
	Object.assign(crc.order_received[0].qty, { S: 50, M: 50 })
	Object.assign(crc.stock[0].qty, { S: 0, M: 100 })
	return crc
}

describe("Cutting Ratio math (Fusion useCrcCalculation)", () => {
	it("builds one entry per attribute combination with a column per size", () => {
		const crc = createCrc(DETAIL)
		expect(crc.sales_ratio.map((entry) => entry.attributes)).toEqual([["Black"], ["White"]])
		expect(crc.stock_pcs[1].qty).toEqual({ S: 0, M: 0 })
		expect(createCrc({ attributes: [], primary_attribute: null, attribute_values: {} }).sales_ratio[0].qty).toEqual({ default: 0 })
	})

	it("rows follow the item's own variant combinations when the server lists them", () => {
		const crc = createCrc({ ...DETAIL, combinations: [["Black"]] })
		expect(crc.sales_ratio.map((entry) => entry.attributes)).toEqual([["Black"]])
	})

	it("eventual stock is plan quantity plus stock pieces, split by the sales ratio", () => {
		const crc = fill(createCrc(DETAIL))
		recomputeRowValues(crc, { calculation_based_on: "Sales", plan_qty: 100, pcs_per_box: 1 }, 0)
		expect(crc.evantual_stock_pcs[0]).toMatchObject({ qty: { S: 160, M: 40 }, total: 200 })
		// 160/40 less stock 0/100 leaves 160/-60; the -60 excess goes to the positive size: 100/0.
		expect(crc.cutting_ratio[0]).toMatchObject({ qty: { S: 100, M: 0 }, total: 100 })
		expect(crc.cutting_ratio_rounded_100[0].qty).toEqual({ S: 100, M: 0 })
		expect(crc.stock_qty_after_lot[0].qty).toEqual({ S: 100, M: 100 })
	})

	it("uses the chosen basis and the pieces per box", () => {
		const crc = fill(createCrc(DETAIL))
		recomputeRowValues(crc, { calculation_based_on: "Order", plan_qty: 0, pcs_per_box: 10 }, 0)
		expect(crc.stock_pcs[0].qty).toEqual({ S: 0, M: 1000 })
		expect(crc.req_ratio[0].qty).toEqual({ S: 0.9, M: 0.1 })
		expect(crc.evantual_stock_pcs[0].qty).toEqual({ S: 900, M: 100 })
	})

	it("under-process stock adds to the stock total, and manual rounding replaces the output", () => {
		const crc = fill(createCrc(DETAIL))
		crc.stock_pcs[0].childrens.push({ attributes: ["Black"], qty: { S: 30, M: 0 }, total: 0, lot: "L1" })
		Object.assign(crc.manually_rounded[0].qty, { S: 200, M: 0 })
		const header = { calculation_based_on: "Sales", plan_qty: 100, pcs_per_box: 1, is_manually_round: true }
		recomputeRowValues(crc, header, 0)
		expect(crc.stock_tot_pcs[0]).toMatchObject({ qty: { S: 30, M: 100 }, total: 130 })
		expect(crc.stock_qty_after_lot[0].qty).toEqual({ S: 230, M: 100 })
		expect(getOutputRows(crc, header)[0].total).toBe(200)
	})

	it("keeps the legacy exact-half rounding", () => {
		expect(getRoundedValue(150, 100)).toBe(100)
		expect(getRoundedValue(151, 100)).toBe(200)
		expect(getRoundedValue(-60, 100)).toBe(-100)
	})

	it("saves and reloads each combination's measures and under-process stock by attributes", () => {
		const crc = fill(createCrc(DETAIL))
		crc.stock_pcs[0].childrens.push({ attributes: ["Black"], qty: { S: 5, M: 0 }, total: 5, lot: "L1" })
		const rows = toSaveRows(crc)
		expect(rows[0]).toMatchObject({ attributes: ["Black"], sales_ratio: { S: 80, M: 20 }, children: [{ lot: "L1", qty: { S: 5, M: 0 } }] })
		const again = createCrc(DETAIL)
		applyRows(again, [...rows].reverse(), ["sales_ratio", "stock"])
		applyChildren(again, rows)
		expect(again.sales_ratio[0].qty).toEqual({ S: 80, M: 20 })
		expect(again.stock_pcs[0].childrens).toMatchObject([{ lot: "L1", qty: { S: 5, M: 0 } }])
		expect(again.stock_pcs[1].childrens).toEqual([])
	})

	it("checks the header in Fusion's order and words", () => {
		expect(getEditorError({})).toBe("Please select an Item")
		expect(getEditorError({ item: "T" })).toBe("Please pick a Start Date")
		expect(getEditorError({ item: "T", start_date: "2026-01-02" })).toBe("Please pick an End Date")
		expect(getEditorError({ item: "T", start_date: "2026-01-02", end_date: "2026-01-01" })).toBe("End Date cannot be before Start Date")
		expect(getEditorError({ item: "T", start_date: "2026-01-01", end_date: "2026-01-01" })).toBe("")
	})
})
