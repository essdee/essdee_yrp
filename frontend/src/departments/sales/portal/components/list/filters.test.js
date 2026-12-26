import { describe, expect, it } from "vitest"
import {
	INVALID_DATES,
	clearDependents,
	countActiveFilters,
	getFilterChips,
	parseFilters,
	serializeFilters,
	toFilterTriples,
	validateFilters,
} from "./filters"
import { setLinkTitle } from "@/components/ui/link-search"

const range = { fieldname: "posting_date", label: "Date", type: "date-range", required: true, default: () => ["2025-10-06", "2026-10-06"], messages: { from: "Select Start Date", to: "Select End Date" } }
const items = { fieldname: "item_type", label: "Item Type", type: "multi-link", doctype: "YRP Item Category" }
const free = { fieldname: "include_free", label: "Include scheme items", type: "check" }
const partner = { fieldname: "sales_partner", label: "Sales Partner", type: "link" }
const customer = { fieldname: "customer", label: "Customer", type: "link", dependsOn: ["sales_partner"] }
const state = { fieldname: "state", label: "Status", type: "select", toFilters: (value) => [["docstatus", "=", value === "Cancelled" ? 2 : 0]] }
const filters = [range, items, free, partner, customer, state]

describe("filter values in the url", () => {
	it("applies defaults when the url has no value and keeps them out of the url (K2)", () => {
		const values = parseFilters(filters, {})
		expect(values).toEqual({ posting_date: ["2025-10-06", "2026-10-06"] })
		expect(serializeFilters(filters, values)).toEqual({})
		expect(countActiveFilters(values, filters)).toBe(0)
	})

	it("round-trips multi-link as a comma list and check as 1 (K4, K5)", () => {
		const query = { item_type: "Apparel, Kids ,", include_free: "1", posting_date: "2026-01-01..2026-01-31" }
		const values = parseFilters(filters, query)
		expect(values).toEqual({ item_type: ["Apparel", "Kids"], include_free: "1", posting_date: ["2026-01-01", "2026-01-31"] })
		expect(serializeFilters(filters, values)).toEqual({ item_type: "Apparel,Kids", include_free: "1", posting_date: "2026-01-01..2026-01-31" })
		expect(countActiveFilters(values, filters)).toBe(3)
		expect(parseFilters(filters, { include_free: "0" }).include_free).toBeUndefined()
	})

	it("round-trips link and multi-link names that hold a comma through the URL as JSON", () => {
		const values = { item_type: ["Sri Ram Traders, Erode", "Kids"], sales_partner: "Partner, West" }
		const query = serializeFilters([...filters, partner], values)
		expect(query.item_type).toBe('["Sri Ram Traders, Erode","Kids"]')
		expect(parseFilters([...filters, partner], query)).toMatchObject(values)
	})
})

describe("filter validation and dependants", () => {
	it("uses the legacy date texts for required ranges (K3)", () => {
		expect(validateFilters(filters, { posting_date: ["", "2026-01-01"] })).toBe("Select Start Date")
		expect(validateFilters(filters, { posting_date: ["2026-01-01", ""] })).toBe("Select End Date")
		expect(validateFilters(filters, { posting_date: ["2026-02-01", "2026-01-01"] })).toBe(INVALID_DATES)
		expect(validateFilters(filters, { posting_date: ["2026-01-01", "2026-02-01"] })).toBe("")
		expect(validateFilters([{ ...customer, required: true }], {})).toBe("Select Customer")
	})

	it("clears filters that depend on the changed one (K7)", () => {
		expect(clearDependents(filters, { sales_partner: "A", customer: "C1", item_type: ["X"] }, "sales_partner")).toEqual({ sales_partner: "A", item_type: ["X"] })
		expect(clearDependents(filters, { customer: "C1" }, "item_type")).toEqual({ customer: "C1" })
	})
})

describe("filter triples", () => {
	it("maps each type, with the toFilters hook winning (K4, K5, K6)", () => {
		expect(toFilterTriples(items, ["A", "B"])).toEqual([["item_type", "in", ["A", "B"]]])
		expect(toFilterTriples(free, "1")).toEqual([["include_free", "=", 1]])
		expect(toFilterTriples(partner, "P")).toEqual([["sales_partner", "=", "P"]])
		expect(toFilterTriples(state, "Cancelled")).toEqual([["docstatus", "=", 2]])
		expect(toFilterTriples(items, [])).toEqual([])
	})
})

describe("applied filter chips (K8)", () => {
	it("shows default values as fixed chips and others as removable", () => {
		const chips = getFilterChips(filters, { posting_date: ["2025-10-06", "2026-10-06"], item_type: ["A", "B"], include_free: "1", sales_partner: "" })
		expect(chips.map((chip) => [chip.text, chip.removable])).toEqual([
			["Date: 06-10-2025 -> 06-10-2026", false],
			["Item Type: A, B", true],
			["Include scheme items: Yes", true],
		])
		expect(getFilterChips(filters, { posting_date: ["2026-01-01", "2026-01-31"] })[0].removable).toBe(true)
	})

	it("shows a link chip by its known title", () => {
		setLinkTitle("Sales Person", "SP-C1", "Amit Kumar")
		const person = { fieldname: "sales_person", label: "Sales Person", type: "link", doctype: "Sales Person" }
		expect(getFilterChips([person], { sales_person: "SP-C1" })[0].text).toBe("Sales Person: Amit Kumar")
		expect(getFilterChips([person], { sales_person: "SP-C2" })[0].text).toBe("Sales Person: SP-C2")
	})

	it("lets a resettable default chip be removed, which resets it", () => {
		const resettable = filters.map((filter) => (filter.fieldname === "posting_date" ? { ...filter, resettable: true } : filter))
		expect(getFilterChips(resettable, { posting_date: ["2025-10-06", "2026-10-06"] })[0].removable).toBe(true)
	})
})
