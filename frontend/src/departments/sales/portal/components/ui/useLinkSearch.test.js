import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { effectScope, reactive } from "vue"
import { call } from "@/api/client"
import { SEARCH_DELAY } from "./link-search"
import { useLinkSearch } from "./useLinkSearch"

vi.mock("@/api/client", () => ({ call: vi.fn() }))

function setup(props) {
	const scope = effectScope()
	const control = scope.run(() => useLinkSearch(reactive({ doctype: "Customer", filters: null, getQuery: null, values: {}, search: null, ...props })))
	return { scope, control }
}

const searches = () => call.mock.calls.filter(([method]) => method === "essdee_yrp_partner.api.common.search_link")

describe("useLinkSearch, as the desk Link field", () => {
	beforeEach(() => {
		vi.useFakeTimers()
		call.mockReset()
		call.mockImplementation(async (method, args) => [{ value: `${args.txt || "all"}-1` }])
	})
	afterEach(() => vi.useRealTimers())

	it("asks nothing on mount and searches at once on open", async () => {
		const { control } = setup()
		expect(call).not.toHaveBeenCalled()
		await control.run("")
		expect(searches()).toHaveLength(1)
		expect(control.options.value).toEqual([{ value: "all-1" }])
	})

	it("debounces typing by the desk delay and sends only the last text", async () => {
		const { control } = setup()
		control.type("r")
		control.type("ra")
		control.type("ram")
		await vi.advanceTimersByTimeAsync(SEARCH_DELAY - 1)
		expect(call).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(1)
		expect(searches().map(([, args]) => args.txt)).toEqual(["ram"])
	})

	it("passes dependent filters from the current values", async () => {
		const values = reactive({ sales_partner: "" })
		const { control } = setup({ values, getQuery: (current) => ({ default_sales_partner: current.sales_partner }) })
		await control.run("")
		values.sales_partner = "SP1"
		await control.run("")
		expect(searches().map(([, args]) => args.filters)).toEqual([undefined, { default_sales_partner: "SP1" }])
	})

	it("sends the control's query key", async () => {
		const { control } = setup({ doctype: "Item Group", queryKey: "leaf" })
		await control.run("")
		expect(searches()[0][1]).toMatchObject({ doctype: "Item Group", query_key: "leaf" })
	})

	it("shows cached results at once while it asks again", async () => {
		const { control } = setup()
		await control.run("ram")
		control.options.value = []
		const pending = control.run("ram")
		expect(control.options.value).toEqual([{ value: "ram-1" }])
		await pending
	})

	it("cancels a pending typed search when it validates", async () => {
		call.mockImplementation(async (method) => (method === "essdee_yrp_partner.api.common.validate_link" ? { name: "C1" } : []))
		const { control } = setup()
		control.type("c1")
		expect(await control.validate("c1")).toBe("C1")
		await vi.advanceTimersByTimeAsync(SEARCH_DELAY)
		expect(searches()).toHaveLength(0)
	})

	it("stops its timer when the control goes away", async () => {
		const { scope, control } = setup()
		control.type("x")
		scope.stop()
		await vi.advanceTimersByTimeAsync(SEARCH_DELAY)
		expect(call).not.toHaveBeenCalled()
	})
})

it("excludes picks from custom results but still validates them", async () => {
	const picked = reactive(["C1"])
	const search = vi.fn(async () => [{ value: "C1" }, { value: "C2" }])
	const scope = effectScope()
	const control = scope.run(() => useLinkSearch({ doctype: "Customer", search }, picked))
	await control.run("")
	expect(control.options.value).toEqual([{ value: "C2" }])
	expect(await control.validate("C1")).toBe("C1")
	picked.splice(0)
	await control.run("")
	expect(control.options.value).toEqual([{ value: "C1" }, { value: "C2" }])
	scope.stop()
})
