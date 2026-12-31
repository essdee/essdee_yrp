import { beforeEach, describe, expect, it, vi } from "vitest"
import { call } from "@/api/client"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import { fetchLinkTitle, getLinkTitle, getSearchArgs, hasLinkTitle, PAGE_LENGTH, searchLink, setLinkTitle, validateLink } from "./link-search"

vi.mock("@/api/client", () => ({ call: vi.fn() }))

describe("link search args, as desk set_custom_query", () => {
	it("sends doctype, text and the desk page length", () => {
		expect(getSearchArgs({ doctype: "Customer", txt: "ram" })).toEqual({ doctype: "Customer", txt: "ram", page_length: PAGE_LENGTH })
	})

	it("reads every get_query shape", () => {
		const base = { doctype: "Address" }
		expect(getSearchArgs({ ...base, getQuery: { filters: { link_name: "C1" } } }).filters).toEqual({ link_name: "C1" })
		expect(getSearchArgs({ ...base, getQuery: { link_name: "C1" } }).filters).toEqual({ link_name: "C1" })
	})

	it("sends the query key that names the server's fixed filters", () => {
		expect(getSearchArgs({ doctype: "Item Group", queryKey: "leaf" }).query_key).toBe("leaf")
		expect(getSearchArgs({ doctype: "Item Group" })).not.toHaveProperty("query_key")
	})

	it("builds dependent filters from current values and drops empty ones", () => {
		const getQuery = (values) => ({ filters: { default_sales_partner: values.sales_partner } })
		expect(getSearchArgs({ doctype: "Customer", getQuery, values: { sales_partner: "SP1" } }).filters).toEqual({ default_sales_partner: "SP1" })
		expect(getSearchArgs({ doctype: "Customer", getQuery, values: {} })).not.toHaveProperty("filters")
	})

	it("adds static filters on top of get_query", () => {
		const args = getSearchArgs({ doctype: "Warehouse", getQuery: { company: "C" }, filters: { is_group: 0 } })
		expect(args.filters).toEqual({ company: "C", is_group: 0 })
		expect(getSearchArgs({ doctype: "Item", filters: [["disabled", "=", 0]] }).filters).toEqual([["disabled", "=", 0]])
	})
})

describe("link requests", () => {
	beforeEach(() => call.mockReset())

	it("searches through the partner search_link with GET", async () => {
		call.mockResolvedValue([{ value: "C1" }])
		const args = getSearchArgs({ doctype: "Customer", txt: "c" })
		expect(await searchLink(args)).toEqual([{ value: "C1" }])
		expect(call).toHaveBeenCalledWith("essdee_yrp_partner.api.common.search_link", args, { httpMethod: "GET", signal: undefined })
	})

	it("validates through the partner validate_link with the same key and filters", async () => {
		call.mockResolvedValueOnce({ name: "C1" }).mockResolvedValueOnce({})
		const args = getSearchArgs({ doctype: "Customer", txt: "x", queryKey: "k", filters: { territory: "T" } })
		expect(await validateLink(args, "c1")).toBe("C1")
		expect(call.mock.calls[0][0]).toBe("essdee_yrp_partner.api.common.validate_link")
		expect(call.mock.calls[0][1]).toEqual({ doctype: "Customer", query_key: "k", filters: { territory: "T" }, value: "c1" })
		expect(await validateLink(args, "nope")).toBe("")
		expect(await validateLink(args, "")).toBe("")
		expect(call).toHaveBeenCalledTimes(2)
	})

	it("validates a custom search by an exact match among its results", async () => {
		const search = vi.fn(async () => [{ value: "T1" }, { value: "T10" }])
		expect(await validateLink({}, "T1", { search })).toBe("T1")
		expect(await validateLink({}, "T", { search })).toBe("")
		expect(call).not.toHaveBeenCalled()
	})
})

describe("link titles, as desk show_title_field_in_link", () => {
	beforeEach(() => {
		call.mockReset()
		setActivePinia(createPinia())
	})

	it("shows titles for the doctypes the boot lists", () => {
		useBootStore().linkTitleDoctypes = ["Sales Person"]
		expect(hasLinkTitle("Sales Person")).toBe(true)
		expect(hasLinkTitle("Customer")).toBe(false)
	})

	it("reads a title from the server once and keeps it", async () => {
		call.mockResolvedValue("Amit Kumar")
		expect(await fetchLinkTitle("Sales Person", "SP-T1")).toBe("Amit Kumar")
		expect(await fetchLinkTitle("Sales Person", "SP-T1")).toBe("Amit Kumar")
		expect(call).toHaveBeenCalledTimes(1)
		expect(call).toHaveBeenCalledWith("essdee_yrp_partner.api.common.get_link_title", { doctype: "Sales Person", value: "SP-T1" }, expect.objectContaining({ httpMethod: "GET" }))
		expect(getLinkTitle("Sales Person", "SP-T1")).toBe("Amit Kumar")
	})

	it("keeps a selected option's title and ignores an empty one", () => {
		setLinkTitle("YRP Retailer", "RET-T1", "Kanha Hosiery")
		setLinkTitle("YRP Retailer", "RET-T2", "")
		expect(getLinkTitle("YRP Retailer", "RET-T1")).toBe("Kanha Hosiery")
		expect(getLinkTitle("YRP Retailer", "RET-T2")).toBeUndefined()
	})
})

it("adds exclusions without replacing the existing name scope", () => {
	for (const filters of [{ name: ["in", ["C1", "C2"]] }, [["name", "in", ["C1", "C2"]]]]) {
		expect(getSearchArgs({ doctype: "Customer", filters, excludedValues: ["C1"] }).filters).toEqual([
			["name", "in", ["C1", "C2"]], ["name", "not in", ["C1"]],
		])
	}
})
