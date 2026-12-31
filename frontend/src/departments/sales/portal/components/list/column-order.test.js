// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { ref } from "vue"
import { useBootStore } from "@/stores/boot"
import { applyOrder, getUnits, moveUnit, useColumnOrder } from "./column-order"

const columns = ["item", "size1", "size2", "total"].map((fieldname) => ({ fieldname, label: fieldname }))
const header = [{ fieldname: "item" }, { label: "Kids", children: [{ fieldname: "size1" }, { fieldname: "size2" }] }, { fieldname: "total" }]
const fields = (list) => list.map((column) => column.fieldname)

describe("column order", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		useBootStore().user = "a@example.com"
	})
	afterEach(() => localStorage.clear())

	it("moves a size header group as one unit", () => {
		expect(getUnits(columns, header).map((unit) => [unit.id, unit.leaves])).toEqual([
			["item", ["item"]],
			["group:size1", ["size1", "size2"]],
			["total", ["total"]],
		])
		expect(moveUnit(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"])
		expect(moveUnit(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"])
		expect(moveUnit(["a", "b"], "a", "x")).toEqual(["a", "b"])
	})

	it("keeps a new column at its own place and drops columns that are gone", () => {
		expect(applyOrder(["a", "b", "new", "c"], ["c", "gone", "a", "b"])).toEqual(["c", "a", "new", "b"])
	})

	it("reorders, saves per user and table, and resets", () => {
		const order = useColumnOrder("report:x", ref(columns), ref(header))
		order.move("group:size1", "item")
		expect(fields(order.columns.value)).toEqual(["size1", "size2", "item", "total"])
		expect(order.header.value.map((node) => node.fieldname ?? node.label)).toEqual(["Kids", "item", "total"])
		expect(JSON.parse(localStorage.getItem("partner:columns:a@example.com:report:x"))).toEqual(["group:size1", "item", "total"])

		const again = useColumnOrder("report:x", ref(columns), ref(header))
		expect([fields(again.columns.value), again.isCustomized.value]).toEqual([["size1", "size2", "item", "total"], true])
		useBootStore().user = "b@example.com"
		expect(fields(again.columns.value)).toEqual(["item", "size1", "size2", "total"])

		useBootStore().user = "a@example.com"
		again.reset()
		expect([fields(again.columns.value), again.isCustomized.value, localStorage.length]).toEqual([["item", "size1", "size2", "total"], false, 0])
	})

	it("orders plain list columns", () => {
		const order = useColumnOrder("list:y", ref(columns))
		order.move("total", "item")
		expect([fields(order.columns.value), order.header.value]).toEqual([["total", "item", "size1", "size2"], []])
	})
})
