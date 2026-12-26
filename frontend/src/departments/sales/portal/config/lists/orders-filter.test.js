import { afterEach, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { toFrappeFilters, validateFilters } from "@/components/list/filters"
import { ordersList } from "./orders"

afterEach(() => vi.unstubAllGlobals())

it("searches the order transport filter through the permitted order lookup", async () => {
	setActivePinia(createPinia())
	const choices = [{ value: "DELHIVERY LIMITED", label: "DELHIVERY LIMITED" }]
	vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers(), json: async () => ({ message: choices }) }))
	const filter = ordersList.filters.find((field) => field.fieldname === "transport")
	expect(await filter.search("DELHI")).toEqual(choices)
	const [url, init] = fetch.mock.calls[0]
	expect(url).toBe("/api/method/essdee_yrp_partner.api.orders.search_transports?txt=DELHI")
	expect(init.method).toBe("GET")
})

it("preserves Fusion's midnight entry-date boundary instead of expanding the last day", () => {
	expect(toFrappeFilters(ordersList, { creation: ["2024-04-01", "2024-04-30"] })).toEqual([
		["creation", ">=", "2024-04-01"], ["creation", "<=", "2024-04-30"],
	])
	expect(toFrappeFilters(ordersList, { creation: ["", "2024-04-30"] })).toEqual([["creation", "<=", "2024-04-30"]])
	expect(toFrappeFilters(ordersList, { creation: ["2024-04-01", ""] })).toEqual([["creation", ">=", "2024-04-01"]])
})

it("sends reversed order dates unchanged, while other date ranges still reject them", () => {
	const creation = ["2026-10-15", "2026-10-01"]
	expect(validateFilters(ordersList.filters, { creation })).toBe("")
	expect(toFrappeFilters(ordersList, { creation })).toEqual([["creation", ">=", creation[0]], ["creation", "<=", creation[1]]])
	expect(validateFilters([{ fieldname: "creation", type: "date-range" }], { creation })).toBe("Invalid Date Filters")
})
