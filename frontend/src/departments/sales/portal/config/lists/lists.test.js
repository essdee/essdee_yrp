import { describe, expect, it } from "vitest"
import { RETAIL_STATES } from "@/components/detail/retail/retail"
import { categoryFilter } from "@/components/list/category-filter"
import { toFrappeFilters } from "@/components/list/filters"
import { getCardModel, getIndicatorColor } from "@/components/list/format"
import { getServerArgs, parseListQuery } from "@/components/list/query"
import { listConfigs, pageLists } from "."
import { getBoxesPerCarton } from "./products"

describe("masters lists", () => {
	it("reads customers through the masters list API and its count twin, enabled by default", () => {
		const customers = listConfigs.customers
		expect(Object.keys(customers.tabs[0])).toEqual(["key", "label", "api", "count"])
		expect(toFrappeFilters(customers, { name: "C-1", default_sales_partner: "P", disabled: "Enabled" })).toEqual([
			["name", "=", "C-1"],
			["default_sales_partner", "=", "P"],
			["disabled", "=", 0],
		])
		expect(toFrappeFilters(customers, { disabled: "Disabled" })).toEqual([["disabled", "=", 1]])
		expect(toFrappeFilters(customers, { customer_name: "Ravi", city: "Tirup", customer_group: "Retail" })).toEqual([
			["customer_name", "like", "%Ravi%"],
			["city", "like", "%Tirup%"],
			["customer_group", "=", "Retail"],
		])
		expect([customers.sort, customers.pageLengths, customers.detailRoute]).toEqual([{ fieldname: "creation", order: "asc" }, [50], "customers-detail"])
	})

	it("keeps the Fusion customer columns with expanded customer filters", () => {
		const customers = listConfigs.customers
		expect(customers.filterBar).toBe(true)
		expect(customers.serverSearch).toBeUndefined()
		expect(customers.searchFields).toEqual(["customer_name", "name", "default_sales_partner", "city"])
		expect(customers.filters.map((filter) => filter.fieldname)).toEqual(["name", "customer_name", "city", "customer_group", "default_sales_partner", "disabled"])
		expect(customers.columns.map((column) => [column.label, column.width])).toEqual([["S.No", 70], ["Customer Name", 340], ["Sales Partner", 240], ["City", 180]])
	})

	it("sends category values and size range to the templates API; the fixed item type is no filter", () => {
		expect(getBoxesPerCarton({ custom_pieces_per_carton: 360, custom_pieces_per_box: 5 })).toBe("72")
		expect(getBoxesPerCarton({ custom_pieces_per_carton: 100, custom_pieces_per_box: 3 })).toBe("33.33")
		expect(getBoxesPerCarton({ custom_pieces_per_carton: 0, custom_pieces_per_box: 5 })).toBe("-")
		const products = listConfigs.products
		expect([products.countUpperBound, products.footerCount]).toEqual([0, "item_name"])
		expect(toFrappeFilters(products, { yrp_item_type: ["Apparel"], categories: { Season: ["S1"] }, custom_size_range: "R1" })).toEqual([
			["categories", "=", { Season: ["S1"] }],
			["custom_size_range", "=", "R1"],
		])
		const value = { Season: ["S1", "S2"] }
		expect(categoryFilter.parse(categoryFilter.serialize(value))).toEqual(value)
		expect(categoryFilter.parse("not json")).toBeUndefined()
		expect(categoryFilter.format(value)).toBe("Season: S1, S2")
	})

	it("shows the exact customer count in the pager and footer, as Fusion", () => {
		const customers = listConfigs.customers
		expect([customers.countUpperBound, customers.footerCount]).toEqual([0, "customer_name"])
	})

	it("sends the selected item tags as one server filter", () => {
		expect(toFrappeFilters(listConfigs.products, { tags: ["Kids", "Summer"] })).toEqual([["tags", "in", ["Kids", "Summer"]]])
	})

	it("reads sales partners through the masters list API behind the Sales Partners tab policy", () => {
		const partners = listConfigs["sales-partners"]
		expect(Object.keys(partners.tabs[0])).toEqual(["key", "label", "api", "count"])
		expect(partners.access).toEqual({ policy: "components.masterTabs.salesPartners" })
		expect(partners.rowRoute({ name: "SP" })).toEqual({ name: "sales-partners-detail", params: { name: "SP" } })
	})

	it("filters price lists by status and opens the price grid page", () => {
		const priceLists = listConfigs["price-lists"]
		expect(toFrappeFilters(priceLists, { enabled: "Enabled" })).toEqual([["enabled", "=", 1]])
		expect(priceLists.rowRoute({ name: "PL" })).toEqual({ name: "masters", query: { tab: "prices", price_list: "PL" } })
	})
})

describe("agent lists", () => {
	it("reads retail orders through their API; the server filters by state", () => {
		const orders = listConfigs["retail-orders"]
		expect(Object.keys(orders.tabs[0])).toEqual(["key", "label", "api", "count"])
		expect(toFrappeFilters(orders, { customer: "C", sales_partner: "SP", state: "In Summary" })).toEqual([
			["sales_partner", "=", "SP"],
			["customer", "=", "C"],
			["state", "=", "In Summary"],
		])
		expect(orders.filters.find((filter) => filter.fieldname === "state").options).toEqual(RETAIL_STATES)
	})

	it("reads retail summaries with their order count through their API", () => {
		const summaries = listConfigs["retail-summaries"]
		expect(Object.keys(summaries.tabs[0])).toEqual(["key", "label", "api", "count"])
		expect(toFrappeFilters(summaries, { docstatus: "Cancelled" })).toEqual([["docstatus", "=", 2]])
		expect(summaries.columns.find((column) => column.fieldname === "orders").type).toBe("int")
		expect(summaries.filterTitle).toBe("Retail Summary Filters")
	})

	it.each(["retail-orders", "retail-summaries"])("%s searches its loaded page while retaining the exact count", (key) => {
		const config = listConfigs[key]
		const args = getServerArgs(config, parseListQuery(config, {}), { page: 2, search: " Hosiery " })
		expect(args).toMatchObject({ start: 200, page_length: 200, order_by: "modified desc" })
		expect(args.search).toBeUndefined()
		expect(config.preserveIndex).toBe(true)
		expect([config.layout, config.countUpperBound]).toEqual([undefined, 0])
		const name = config.columns.find((column) => column.fieldname === "name")
		expect(name.link).toBe(true)
		expect(config.columns.filter((column) => column.align === "right")).toEqual([])
		expect(config.columns.find((column) => column.type === "customer").customerField).toBe("customer")
	})

	it("colours each retail summary status by its docstatus", () => {
		const status = listConfigs["retail-summaries"].columns.find((column) => column.fieldname === "docstatus")
		expect([0, 1, 2].map((docstatus) => getIndicatorColor(status, docstatus))).toEqual(["orange", "green", "red"])
	})
})

describe("list registry", () => {
	it("keeps every list inside a workspace; delivery notes and invoices have none", () => {
		expect(pageLists).toEqual([])
		expect(Object.keys(listConfigs)).not.toEqual(expect.arrayContaining(["delivery-notes"]))
		expect(Object.keys(listConfigs)).not.toContain("invoices")
		expect(listConfigs["packing-slips"].doctype).toBe("YRP Delivery Note")
	})
})

describe("LR Entry Report list", () => {
	const lr = listConfigs["lr-entries"]

	it("offers Fusion's XLSX and PDF exports for the searched page", () => {
		expect(lr.export.formats).toEqual(["xlsx", "pdf"])
		expect(lr.export.searched).toBe(true)
		expect(lr.export.pdfColumns.find((column) => column.fieldname === "grand_total").exportType).toBe("currency")
		expect(lr.export.details({
			posting_date: ["2024-04-01", "2024-04-30"], sales_partner: "Partner", customer: "Customer",
		}, 2)).toEqual([
			["Date", "01-04-2024 to 30-04-2024"], ["Sales Partner", "Partner"], ["Customer", "Customer"], ["Page", "2"],
		])
	})

	it("pages 200 invoices at a time from the server, as Fusion", () => {
		expect(lr.pageLengths).toEqual([200])
		expect(Object.keys(lr.tabs[0])).toEqual(["key", "label", "api", "count"])
	})

	it("sends the date range, sales partner and customer as server filters", () => {
		expect(toFrappeFilters(lr, { posting_date: ["2026-01-01", "2026-01-31"], sales_partner: "P", customer: "C" })).toEqual([
			["posting_date", "between", ["2026-01-01", "2026-01-31"]],
			["sales_partner", "=", "P"],
			["customer", "=", "C"],
		])
		expect(toFrappeFilters(lr, { customer: "C" })).toEqual([])
	})
})
