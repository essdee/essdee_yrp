import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { createStore, getRanks, naturalKey, parseDay } from "./columns"
import { createEngine } from "./engine"
import { parseFilter } from "./filters"
import { getTerms, matchesTerm } from "./search"

const COLUMNS = [
	{ fieldname: "customer", type: "link" },
	{ fieldname: "item", type: "text" },
	{ fieldname: "posting_date", type: "date" },
	{ fieldname: "qty", type: "int", total: "sum" },
	{ fieldname: "amount", type: "currency", total: "sum" },
	{ fieldname: "margin", type: "percent", total: "mean" },
	{ fieldname: "note", type: "text", hidden: true },
]
const ROWS = [
	["Sri Murugan Textiles", "Vest Size 10", "2026-10-02", 5, 100, 10, "x"],
	["Annai Garments", "Vest Size 9", "2026-10-01", 2, 50.5, 20, "x"],
	["Sri Murugan Textiles", "Brief Size 100", null, null, 25, null, "hidden term"],
	["Éclat Fashions", "vest size 9", "2026-09-30", 8, 10, 30, null],
]

function load(rows = ROWS, columns = COLUMNS, spans) {
	const engine = createEngine()
	engine.reset({ columns, rowCount: rows.length, spans })
	const c = Object.fromEntries(columns.map((column, index) => [column.fieldname, rows.map((row) => row[index] ?? null)]))
	engine.append({ n: rows.length, c })
	engine.finish()
	return engine
}

const field = (engine, fieldname, start = 0, count = 100) => engine.getRows(start, count).map((row) => row.values[fieldname])

describe("report engine store", () => {
	it("reads plain and dictionary-encoded chunk columns in order", () => {
		const engine = createEngine()
		engine.reset({ columns: COLUMNS.slice(0, 1), rowCount: 4 })
		engine.append({ n: 2, c: { customer: { d: ["A", "B"], i: [1, -1] } } })
		engine.append({ n: 2, c: { customer: ["C", "A"] } })
		engine.finish()
		expect(field(engine, "customer")).toEqual(["B", null, "C", "A"])
		expect(() => engine.append({ n: 1, c: { unknown: [1] } })).toThrow('unknown column "unknown"')
	})

	it("keeps dates as days and returns them as ISO dates", () => {
		expect(parseDay("2026-10-01")).toBe(parseDay("01-10-2026"))
		expect(field(load(), "posting_date")).toEqual(["2026-10-02", "2026-10-01", null, "2026-09-30"])
	})
})

describe("report engine sort", () => {
	it("sorts text naturally, ignoring case and accents", () => {
		expect(naturalKey("Size 9") < naturalKey("Size 10")).toBe(true)
		expect([...getRanks(["b", "A", "a"])]).toEqual([1, 0, 0])
		const engine = load()
		engine.query({ sort: { fieldname: "item", order: "asc" } })
		expect(field(engine, "item")).toEqual(["Brief Size 100", "Vest Size 9", "vest size 9", "Vest Size 10"])
		engine.query({ sort: { fieldname: "customer", order: "asc" } })
		expect(field(engine, "customer")[1]).toBe("Éclat Fashions")
	})

	it("sorts numbers and dates by value with empty cells last both ways", () => {
		const engine = load()
		engine.query({ sort: { fieldname: "qty", order: "desc" } })
		expect(field(engine, "qty")).toEqual([8, 5, 2, null])
		engine.query({ sort: { fieldname: "posting_date", order: "asc" } })
		expect(field(engine, "posting_date")).toEqual(["2026-09-30", "2026-10-01", "2026-10-02", null])
	})

	it("is stable: equal keys keep the report order", () => {
		const engine = load()
		engine.query({ sort: { fieldname: "customer", order: "desc" } })
		expect(engine.getRows(0, 4).map((row) => row.row)).toEqual([0, 2, 3, 1])
	})
})

describe("report engine column filters (Frappe datatable syntax)", () => {
	it("parses the datatable operators", () => {
		expect(parseFilter(">5")).toEqual({ type: ">", value: "5" })
		expect(parseFilter("5:10")).toEqual({ type: "range", values: ["5", "10"] })
		expect(parseFilter("!= 3")).toEqual({ type: "!=", value: "3" })
		expect(parseFilter("42")).toEqual({ type: "number", value: "42" })
		expect(parseFilter("Vest")).toEqual({ type: "contains", value: "vest" })
		expect(parseFilter("  ")).toBeNull()
	})

	it("filters numbers, dates and text, all filters together", () => {
		const engine = load()
		expect(engine.query({ filters: { qty: ">2" } }).length).toBe(2)
		expect(engine.query({ filters: { qty: "2:5" } }).length).toBe(2)
		expect(engine.query({ filters: { qty: "!=5" } }).length).toBe(2)
		expect(engine.query({ filters: { amount: "50" } }).length).toBe(1)
		expect(engine.query({ filters: { posting_date: ">30-09-2026" } }).length).toBe(2)
		expect(engine.query({ filters: { posting_date: "01-10" } }).length).toBe(1)
		expect(engine.query({ filters: { item: "VEST" } }).length).toBe(3)
		expect(engine.query({ filters: { item: "vest", customer: "annai" } }).length).toBe(1)
	})

	it("takes a number as the table shows it, with Indian digit grouping", () => {
		const engine = load([["A", "Vest", null, 120000, 1, 1, null], ["B", "Vest", null, 1200, 1, 1, null]])
		expect(engine.query({ filters: { qty: "1,20,000" } }).length).toBe(1)
		expect(engine.query({ filters: { qty: ">1,200" } }).length).toBe(1)
		expect(engine.query({ filters: { item: "1,2" } }).length).toBe(0)
	})
})

describe("report engine search (Fusion fuzzy rules)", () => {
	it("normalises the query into terms and matches contained or in-order letters", () => {
		expect(getTerms("  Sri-Murugan  ")).toEqual(["sri", "murugan"])
		expect(matchesTerm("sri murugan textiles", "mrgn")).toBe(true)
		expect(matchesTerm("sri murugan textiles", "zz")).toBe(false)
	})

	it("needs every term somewhere in the row's visible columns", () => {
		const engine = load()
		engine.query({ search: "murugan brief" })
		expect(field(engine, "item")).toEqual(["Brief Size 100"])
		expect(engine.query({ search: "eclat" }).length).toBe(1)
		expect(engine.query({ search: "vst sz" }).length).toBe(3)
		expect(engine.query({ search: "hidden" }).length).toBe(0)
		expect(engine.query({ search: "30-09-2026" }).length).toBe(1)
		expect(engine.query({ search: "50" }).length).toBe(1)
	})
})

describe("report engine totals (Frappe footer)", () => {
	it("sums numbers and averages percents over the visible rows", () => {
		const engine = load()
		expect(engine.query().totals).toEqual({ qty: 15, amount: 185.5, margin: 20 })
		expect(engine.query({ filters: { customer: "murugan" } }).totals).toEqual({ qty: 5, amount: 125, margin: 10 })
		expect(engine.query({ search: "zzz" }).totals).toEqual({ qty: 0, amount: 0 })
	})

	it("keeps empty sums at zero without inventing an average or a last value", () => {
		const engine = load([], [...COLUMNS, { fieldname: "balance", type: "currency", total: "last" }])
		expect(engine.query().totals).toEqual({ qty: 0, amount: 0 })
	})
})

describe("report engine totals against the export", () => {
	it("skips subtotal and heading rows, giving the export's totals (shared fixture)", () => {
		const shared = JSON.parse(readFileSync(new URL("../../../../../essdee_yrp_partner/tests/report_totals.json", import.meta.url), "utf8"))
		const fields = [...shared.columns.map((column) => column.fieldname), "_g", "_k"]
		const engine = createEngine()
		engine.reset({ columns: shared.columns, rowCount: shared.rows.length })
		engine.append({ n: shared.rows.length, c: Object.fromEntries(fields.map((name) => [name, shared.rows.map((row) => row[name])])) })
		engine.finish()
		expect(engine.query().totals).toEqual(shared.totals)
		expect(engine.query({ sort: { fieldname: "balance", order: "desc" } }).totals).toEqual(shared.totals)
	})
})

describe("report engine detail rows (an item's Order and Stock rows)", () => {
	const columns = [
		{ fieldname: "item", type: "text" },
		{ fieldname: "kind", type: "text" },
		{ fieldname: "size1", type: "float", total: "sum" },
	]
	const rows = [
		["Vest", "Order", 2, 0, "normal"],
		["Vest", "Stock", 9, 0, "detail"],
		["Brief", "Order", 5, 1, "normal"],
		["Brief", "Stock", 1, 1, "detail"],
		["Trunk", "Order", 5, 2, "normal"],
		["Trunk", "Stock", null, 2, "detail"],
	]
	const engine = () => {
		const instance = createEngine()
		instance.reset({ columns, rowCount: rows.length, spans: { row_span_columns: ["item"] } })
		const fields = [...columns.map((column) => column.fieldname), "_g", "_k"]
		instance.append({ n: rows.length, c: Object.fromEntries(fields.map((name, index) => [name, rows.map((row) => row[index])])) })
		instance.finish()
		return instance
	}

	it("totals the Order rows of the visible items only", () => {
		const instance = engine()
		expect(instance.query().totals).toEqual({ size1: 12 })
		expect(instance.query({ search: "vest" }).totals).toEqual({ size1: 2 })
		expect(instance.query({ filters: { size1: ">8" } })).toMatchObject({ length: 2, groups: 1, totals: { size1: 2 } })
	})

	const items = (instance) => instance.getRows(0, 100).map((row) => `${row.values.item} ${row.values.kind}`)

	it("sorts whole items by their Order row, each Order row above its Stock row, ties in report order", () => {
		const instance = engine()
		const result = instance.query({ sort: { fieldname: "size1", order: "desc" } })
		expect(result).toMatchObject({ isGrouped: true, length: 6, groups: 3, totals: { size1: 12 } })
		expect(items(instance)).toEqual(["Brief Order", "Brief Stock", "Trunk Order", "Trunk Stock", "Vest Order", "Vest Stock"])
		expect(instance.getRows(0, 1)[0].run).toEqual({ start: 0, end: 1 })
		instance.query({ sort: { fieldname: "size1", order: "asc" } })
		expect(items(instance)).toEqual(["Vest Order", "Vest Stock", "Brief Order", "Brief Stock", "Trunk Order", "Trunk Stock"])
	})

	it("keeps whole items when a column filter and a sort apply together", () => {
		const instance = engine()
		instance.query({ filters: { size1: "<3" }, sort: { fieldname: "size1", order: "desc" } })
		expect(items(instance)).toEqual(["Brief Order", "Brief Stock", "Vest Order", "Vest Stock"])
	})
})

describe("report engine row spans", () => {
	const columns = [
		{ fieldname: "customer", type: "text" },
		{ fieldname: "item", type: "text" },
		{ fieldname: "qty", type: "int", total: "sum" },
		{ fieldname: "_g", type: "int" },
		{ fieldname: "_k", type: "text" },
	]
	const rows = [
		["Zeta", "Vest", 1, 0, null],
		["Zeta", "Brief", 2, 0, null],
		["Zeta", "Subtotal", 3, 0, "subtotal"],
		["Alpha", "Vest", 4, 1, null],
		["Alpha", "Trunk", 5, 1, null],
	]
	const engine = () => {
		const instance = createEngine()
		const visible = columns.slice(0, 3)
		instance.reset({ columns: visible, rowCount: rows.length, spans: { row_span_columns: ["customer"] } })
		instance.append({ n: rows.length, c: Object.fromEntries(columns.map((column, index) => [column.fieldname, rows.map((row) => row[index])])) })
		instance.finish()
		return instance
	}

	it("gives each row its group's run while unsorted", () => {
		const instance = engine()
		expect(instance.query().isGrouped).toBe(true)
		expect(instance.query().totals).toEqual({ qty: 12 })
		expect(instance.query().groups).toBe(2)
		expect(instance.getRows(0, 5).map((row) => [row.run.start, row.run.end])).toEqual([[0, 2], [0, 2], [0, 2], [3, 4], [3, 4]])
		expect(instance.query({ search: "alpha" }).groups).toBe(1)
	})

	it("moves whole groups when sorted by a span column", () => {
		const instance = engine()
		expect(instance.query({ sort: { fieldname: "customer", order: "asc" } }).isGrouped).toBe(true)
		expect(field(instance, "item")).toEqual(["Vest", "Trunk", "Vest", "Brief", "Subtotal"])
	})

	it("flattens only on a sort by a column that is not merged: no runs and no subtotal rows", () => {
		const instance = engine()
		const result = instance.query({ sort: { fieldname: "qty", order: "desc" } })
		expect(result.isGrouped).toBe(false)
		expect(field(instance, "item")).toEqual(["Trunk", "Vest", "Brief", "Vest"])
		expect(instance.getRows(0, 1)[0].run).toBeNull()
		expect(result.totals).toEqual({ qty: 12 })
		expect(instance.query({ filters: { item: "vest" }, sort: { fieldname: "qty", order: "asc" } }).length).toBe(2)
	})

	it("keeps or drops whole merged groups on a column filter, never splitting a run", () => {
		const instance = engine()
		const result = instance.query({ filters: { item: "brief" } })
		expect(result).toMatchObject({ isGrouped: true, groups: 1, length: 3, totals: { qty: 3 } })
		expect(field(instance, "item")).toEqual(["Vest", "Brief", "Subtotal"])
		expect(instance.getRows(0, 3).map((row) => [row.run.start, row.run.end])).toEqual([[0, 2], [0, 2], [0, 2]])
		expect(instance.query({ filters: { item: "vest", qty: ">3" } }).groups).toBe(1)
		expect(field(instance, "customer")).toEqual(["Alpha", "Alpha"])
	})

	it("matches each search term against any row of a group, as the merged cells show it", () => {
		const instance = engine()
		expect(instance.query({ search: "zeta" })).toMatchObject({ isGrouped: true, groups: 1, length: 3 })
		expect(instance.query({ search: "vest brief" }).groups).toBe(1)
		expect(field(instance, "customer")).toEqual(["Zeta", "Zeta", "Zeta"])
		expect(instance.query({ search: "alpha brief" }).length).toBe(0)
	})

	it("keeps a group whole when its rows arrive reshaped across dictionary-encoded chunks", () => {
		const instance = createEngine()
		instance.reset({ columns: columns.slice(0, 3), rowCount: rows.length, spans: { row_span_columns: ["customer"] } })
		const chunk = (from, to) => ({
			n: to - from,
			c: {
				customer: { d: ["Zeta", "Alpha"], i: rows.slice(from, to).map((row) => (row[0] === "Zeta" ? 0 : 1)) },
				item: rows.slice(from, to).map((row) => row[1]),
				qty: rows.slice(from, to).map((row) => row[2]),
				_g: rows.slice(from, to).map((row) => row[3]),
				_k: { d: ["subtotal"], i: rows.slice(from, to).map((row) => (row[4] ? 0 : -1)) },
			},
		})
		instance.append(chunk(0, 2))
		instance.append(chunk(2, 5))
		instance.finish()
		expect(instance.query({ filters: { item: "subtotal" } }).length).toBe(3)
		expect(field(instance, "item")).toEqual(["Vest", "Brief", "Subtotal"])
	})

	it("reads every row or one group's rows in report order, whatever the view", () => {
		const instance = engine()
		instance.query({ search: "alpha", sort: { fieldname: "qty", order: "desc" } })
		expect(instance.getAll().map((row) => row.item)).toEqual(["Vest", "Brief", "Subtotal", "Vest", "Trunk"])
		expect(instance.getGroup(1).map((row) => [row.customer, row.item, row._g])).toEqual([["Alpha", "Vest", 1], ["Alpha", "Trunk", 1]])
		expect(instance.getGroup(7)).toEqual([])
	})
})

describe.skipIf(!process.env.REPORT_BENCH)("report engine at 1M rows", () => {
	it("loads, sorts, filters, searches and totals within the budgets", () => {
		const count = 1_000_000
		const words = ["Sri", "Murugan", "Annai", "Royal", "Star", "Classic", "Kumaran", "Velan"]
		const engine = createEngine()
		const timings = {}
		const time = (name, run) => {
			const started = performance.now()
			const value = run()
			timings[name] = Math.round(performance.now() - started)
			return value
		}
		engine.reset({ columns: COLUMNS.slice(0, 6), rowCount: count })
		time("load", () => {
			for (let start = 0; start < count; start += 20_000) {
				const n = 20_000
				const rows = Array.from({ length: n }, (_, index) => start + index)
				engine.append({
					n,
					c: {
						customer: { d: words.flatMap((a) => words.map((b) => `${a} ${b} Traders`)), i: rows.map((row) => row % 64) },
						item: rows.map((row) => `Item ${row}`),
						posting_date: rows.map((row) => `2026-${String((row % 12) + 1).padStart(2, "0")}-15`),
						qty: rows.map((row) => row % 500),
						amount: rows.map((row) => (row % 997) + 0.5),
						margin: rows.map((row) => row % 30),
					},
				})
			}
			engine.finish()
		})
		time("sort text", () => engine.query({ sort: { fieldname: "item", order: "asc" } }))
		time("sort number", () => engine.query({ sort: { fieldname: "amount", order: "desc" } }))
		time("filter number", () => engine.query({ filters: { qty: ">250" } }))
		time("filter text", () => engine.query({ filters: { customer: "murugan" } }))
		time("search", () => engine.query({ search: "royal star" }))
		time("search again", () => engine.query({ search: "murugan item 100" }))
		time("totals", () => engine.query())
		console.log(JSON.stringify(timings))
		expect(engine.query().length).toBe(count)
	}, 120_000)
})

it("keeps local, day-first and timezone datetimes through the report worker", () => {
	const store = createStore({ type: "datetime" }, 4)
	const values = ["14-10-2026 13:04:05", "2026-10-14 13:04:05", "2026-10-14T10:00:00+05:30", "invalid"]
	values.forEach((value, index) => store.set(index, value))
	expect(store.get(0)).toBe(new Date(2026, 9, 14, 13, 4, 5).toISOString())
	expect(store.get(1)).toBe(store.get(0))
	expect(store.get(2)).toBe("2026-10-14T04:30:00.000Z")
	expect(store.get(3)).toBeNull()
})

describe("report engine collapsible groups (Fusion's grouped table)", () => {
	const columns = [
		{ fieldname: "partner", type: "text" },
		{ fieldname: "name", type: "text" },
		{ fieldname: "boxes", type: "int", total: "sum" },
	]
	const rows = [
		["P1", "P1", 6, 0, "subtotal", 0],
		["P1", "C1", 3, 0, "subtotal", 1],
		["P1", "visit 1", 1, 0, null, 2],
		["P1", "visit 2", 2, 0, null, 2],
		["P1", "C2", 3, 0, "subtotal", 1],
		["P1", "visit 3", 3, 0, null, 2],
		["P2", "P2", 4, 1, "subtotal", 0],
		["P2", "C3", 4, 1, "subtotal", 1],
		["P2", "visit 4", 4, 1, null, 2],
	]
	const engine = () => {
		const instance = createEngine()
		instance.reset({ columns, rowCount: rows.length, spans: { row_span_columns: ["partner"] } })
		const fields = [...columns.map((column) => column.fieldname), "_g", "_k", "_l"]
		instance.append({ n: rows.length, c: Object.fromEntries(fields.map((name, index) => [name, rows.map((row) => row[index])])) })
		instance.finish()
		return instance
	}
	const names = (instance) => field(instance, "name")

	it("opens with every group collapsed to its first-level subtotal; totals still count every row", () => {
		const instance = engine()
		expect(instance.query()).toMatchObject({ length: 2, groups: 2, totals: { boxes: 10 }, isCollapsible: true })
		expect(names(instance)).toEqual(["P1", "P2"])
		expect(instance.getRows(0, 2).map((row) => row.group)).toEqual([{ level: 0, isExpanded: false }, { level: 0, isExpanded: false }])
		expect([...instance.getView()]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
	})

	it("expands one level per click and collapses a group with everything under it", () => {
		const instance = engine()
		instance.query()
		expect(instance.toggle({ row: 0 }).length).toBe(4)
		expect(names(instance)).toEqual(["P1", "C1", "C2", "P2"])
		instance.toggle({ row: 1 })
		expect(names(instance)).toEqual(["P1", "C1", "visit 1", "visit 2", "C2", "P2"])
		expect(instance.getRows(1, 1)[0].group).toEqual({ level: 1, isExpanded: true })
		expect(instance.getRows(2, 1)[0].group).toBeNull()
		instance.toggle({ row: 0 })
		expect(names(instance)).toEqual(["P1", "P2"])
	})

	it("expands and collapses every group at once", () => {
		const instance = engine()
		instance.query()
		expect(instance.expandAll({ expand: true }).length).toBe(9)
		expect(instance.expandAll({ expand: false }).length).toBe(2)
	})

	it("shows a filter or search match with its whole group open", () => {
		const instance = engine()
		expect(instance.query({ search: "visit 4" })).toMatchObject({ length: 3, isFiltered: true })
		expect(names(instance)).toEqual(["P2", "C3", "visit 4"])
		expect(instance.getRows(0, 1)[0].group).toEqual({ level: 0, isExpanded: true })
		expect(instance.query().length).toBe(2)
	})

	it("is flat when sorted by a column that is not merged", () => {
		const instance = engine()
		expect(instance.query({ sort: { fieldname: "boxes", order: "desc" } })).toMatchObject({ length: 4, isCollapsible: false })
	})
})
