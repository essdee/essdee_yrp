import { describe, expect, it } from "vitest"
import { movementColumns, movementTotals, sortMovements } from "./movement"

describe("Fusion stock movement sorting", () => {
	const rows = [
		{ key: "a", dc_number: "DC10", attributes: { Colour: "Red", Stage: "Finished" }, qty: { S: 2 }, total: 2, multiplier: 3 },
		{ key: "b", dc_number: "dc2", attributes: { Colour: "Blue" }, qty: { S: 10 }, total: 10, multiplier: 2 },
		{ key: "c", dc_number: "", attributes: {}, qty: {}, total: 0 },
	]
	it.each([
		["dc_number", "asc", ["b", "a", "c"]], ["dc_number", "desc", ["a", "b", "c"]],
		["attribute:Colour", "asc", ["b", "a", "c"]], ["qty:S", "asc", ["c", "a", "b"]],
		["total", "desc", ["b", "a", "c"]], ["multiplier", "asc", ["c", "b", "a"]],
	])("sorts %s %s", (key, direction, expected) => expect(sortMovements(rows, key, direction).map((row) => row.key)).toEqual(expected))
	it("preserves input and tied source order", () => {
		expect(sortMovements(rows, "unknown", "desc")).toEqual(rows)
		expect(rows.map((row) => row.key)).toEqual(["a", "b", "c"])
	})
	it("provides metadata, secondary attribute, quantity, multiplier and total controls", () => {
		const data = { columns: [{ fieldname: "dc_number", label: "DC No" }], groups: rows }
		expect(movementColumns(data, "outward").map((column) => column.key)).toEqual(["dc_number", "attribute:Colour", "qty:S", "multiplier", "total"])
		expect(movementColumns(data, "inward").some((column) => column.key === "multiplier")).toBe(false)
		expect(movementColumns({ groups: [{ qty: { Quantity: 4 } }] }, "consume")[0].label).toBe("Quantity")
	})
})

it("keeps catalogue size order and sizes with no movement", () => {
	const columns = movementColumns({ groups: [{ primary_attribute_values: ["S", "M", "L"], qty: { L: 2, S: 1 } }] }, "inward")
	expect(columns.map((column) => column.key)).toEqual(["qty:S", "qty:M", "qty:L", "total"])
})

describe("stock movement totals", () => {
	const headers = movementColumns({ columns: [{ fieldname: "dc_number", label: "DC No" }], groups: [{ qty: { S: 1, M: 1 } }] }, "outward")
	const rows = [
		{ dc_number: "DC1", qty: { S: 0.1, M: 4 }, multiplier: 3, total: 12.3 },
		{ dc_number: "DC2", qty: { S: 0.2 }, multiplier: 2, total: 0.4 },
		{ dc_number: "DC3", qty: {}, total: 0 },
	]
	it("sums quantity and total columns, labels the first column and leaves the rest blank", () => {
		expect(movementTotals(rows, headers)).toEqual({ dc_number: "Total", "qty:S": 0.3, "qty:M": 4, multiplier: "", total: 12.7 })
	})
	it("totals zero rows as zero", () => {
		expect(movementTotals([], headers)).toEqual({ dc_number: "Total", "qty:S": 0, "qty:M": 0, multiplier: "", total: 0 })
	})
})
