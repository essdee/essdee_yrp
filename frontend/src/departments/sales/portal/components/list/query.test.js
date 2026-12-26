import { describe, expect, it } from "vitest"
import { ordersList } from "@/config/lists/orders"
import { lists } from "@/config/lists"
import { toFrappeFilters } from "./filters"
import {
	getServerArgs,
	parseListQuery,
	toListQuery,
	validateListConfig,
} from "./query"

const config = lists.find((list) => list.key === "orders")

describe("list url state", () => {
	it("falls back to defaults for an empty or invalid query", () => {
		const defaults = { tab: "pending", filters: {}, sort: { fieldname: "modified", order: "desc" }, pageLength: 200 }
		expect(parseListQuery(config, {})).toEqual(defaults)
		expect(parseListQuery(config, { tab: "bogus", sort: "customer:up", limit: "7", status: "x" })).toEqual(defaults)
	})

	it("round-trips tab, filters and the fixed Fusion order sort", () => {
		const query = {
			tab: "all",
			customer: "CUST-1",
			name: "SO-1",
			creation: "2026-01-01..2026-01-31",
		}
		const state = parseListQuery(config, query)
		expect(state).toEqual({
			tab: "all",
			filters: { customer: "CUST-1", name: "SO-1", creation: ["2026-01-01", "2026-01-31"] },
			sort: { fieldname: "modified", order: "desc" },
			pageLength: 200,
		})
		expect(toListQuery(config, state)).toEqual(query)
	})

	it("drops empty values and defaults from the url", () => {
		const state = {
			tab: "pending",
			filters: { customer: "", name: "  ", creation: ["", ""], order_type: "Primary" },
			sort: { fieldname: "modified", order: "desc" },
			pageLength: 200,
		}
		expect(toListQuery(config, state)).toEqual({ order_type: "Primary" })
	})

	it("keeps an open-ended date range", () => {
		const state = parseListQuery(config, { creation: "2026-02-01.." })
		expect(state.filters.creation).toEqual(["2026-02-01", ""])
		expect(toListQuery(config, state)).toEqual({ creation: "2026-02-01.." })
	})

	it("rejects filters that collide with reserved query keys", () => {
		const bad = { ...ordersList, filters: [{ fieldname: "tab", label: "Tab", type: "data" }] }
		expect(() => validateListConfig(bad)).toThrow(/reserved/)
	})
})

describe("filters to get_list args", () => {
	it("maps each filter type to a frappe filter", () => {
		const filters = {
			name: "SO-26",
			customer: "CUST-1",
			sales_partner: "SP-1",
			order_type: "Primary",
			transport: "KPN",
			creation: ["2026-01-01", "2026-01-31"],
		}
		expect(toFrappeFilters(config, filters)).toEqual([
			["name", "=", "SO-26"],
			["customer", "=", "CUST-1"],
			["sales_partner", "=", "SP-1"],
			["order_type", "=", "Primary"],
			["transport", "=", "KPN"],
			["creation", ">=", "2026-01-01"],
			["creation", "<=", "2026-01-31"],
		])
		expect(toFrappeFilters(config, { creation: ["", "2026-01-31"] })).toEqual([["creation", "<=", "2026-01-31"]])
		expect(toFrappeFilters(lists.find((list) => list.key === "customers"), { disabled: "Enabled" })).toEqual([["disabled", "=", 0]])
	})

	it("reads each Orders tab through its own API; Pending Orders loads whole, the other tabs load bounded pages", () => {
		expect(config.tabs.map((tab) => [tab.label, typeof tab.api, typeof tab.count, Boolean(tab.unpaged)])).toEqual([
			["Draft", "function", "function", false],
			["Pending Orders", "function", "function", true],
			["All Orders", "function", "function", false],
		])
		const state = parseListQuery(config, { tab: "all" })
		expect(getServerArgs(config, state, { search: " Tiruppur " })).not.toHaveProperty("search")
		expect(getServerArgs(config, state, { page: 3 })).toMatchObject({ start: 400, page_length: 200 })
		expect(getServerArgs(config, { ...state, tab: "pending" }, { page: 3 })).toMatchObject({ start: 0, page_length: 0 })
	})

})

describe("server list args", () => {
	const config = { tabs: [{ key: "all", api: () => {} }], filters: [{ fieldname: "created", type: "date-range" }] }
	const state = { filters: { created: ["2026-01-01", ""] }, sort: { fieldname: "name", order: "asc" }, pageLength: 20 }

	it("sends public filter names and the page window, never search text", () => {
		expect(getServerArgs(config, state, { page: 2, search: "ram" })).toEqual({
			filters: [["created", ">=", "2026-01-01"]],
			order_by: "name asc",
			start: 20,
			page_length: 20,
		})
	})

	it("refuses a tab without a list API and its count twin", () => {
		expect(() => validateListConfig({ ...ordersList, tabs: [{ key: "all", api: () => {} }] })).toThrow(/count twin/)
	})
})
