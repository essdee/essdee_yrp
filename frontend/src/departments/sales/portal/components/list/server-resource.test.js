import { beforeEach, describe, expect, it, vi } from "vitest"
import { notifyError } from "@/api/notify"
import { COUNT_UPPER_BOUND, createServerListResource } from "./server-resource"

vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))

const config = {
	tabs: [{ key: "all", api: vi.fn(), count: vi.fn() }],
	filters: [{ fieldname: "customer", type: "link" }],
	columns: [],
	sort: { fieldname: "creation", order: "desc" },
}
const [tab] = config.tabs
const query = { tab: "all", filters: { customer: "ZZ Customer" }, sort: { fieldname: "creation", order: "desc" }, pageLength: 50 }
const fullPage = Array.from({ length: 50 }, (_, index) => ({ name: `R-${index}` }))

describe("server list resource", () => {
	beforeEach(() => {
		tab.api.mockReset()
		tab.count.mockReset()
		notifyError.mockReset()
	})

	it("reads a page, then counts the same filters through the count twin", async () => {
		tab.api.mockResolvedValue([{ name: "A" }])
		tab.count.mockResolvedValue(120)
		const resource = createServerListResource(config)
		await resource.load(query, { page: 3 })
		expect(tab.api.mock.calls[0][0]).toEqual({
			filters: [["customer", "=", "ZZ Customer"]],
			order_by: "creation desc",
			start: 100,
			page_length: 50,
		})
		expect(tab.count.mock.calls[0][0]).toEqual({ filters: [["customer", "=", "ZZ Customer"]], limit: COUNT_UPPER_BOUND })
		expect(resource.state).toMatchObject({ rows: [{ name: "A" }], total: 120, isApproximate: false, counts: { all: 120 }, isLoading: false })
	})

	it("takes the count from a first page that holds the whole list, without the count twin", async () => {
		tab.api.mockResolvedValue([{ name: "A" }, { name: "B" }])
		const resource = createServerListResource(config)
		await resource.load(query)
		expect(tab.count).not.toHaveBeenCalled()
		expect(resource.state).toMatchObject({ total: 2, isApproximate: false, counts: { all: 2 }, isCounting: false })

		tab.api.mockResolvedValue(fullPage)
		const unpaged = createServerListResource({ ...config, tabs: [{ ...tab, unpaged: true }] })
		await unpaged.load(query)
		expect(tab.api.mock.calls.at(-1)[0]).toMatchObject({ start: 0, page_length: 0 })
		expect(tab.count).not.toHaveBeenCalled()
		expect(unpaged.state.total).toBe(50)
	})

	it("counts a short page after the first, which says nothing about earlier pages", async () => {
		tab.api.mockResolvedValue([{ name: "A" }])
		tab.count.mockResolvedValue(51)
		const resource = createServerListResource(config)
		await resource.load(query, { page: 2 })
		expect(tab.count).toHaveBeenCalledOnce()
		expect(resource.state.total).toBe(51)
	})

	it("counts again only when the filters change, not on another page", async () => {
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockResolvedValue(3)
		const resource = createServerListResource(config)
		await resource.load(query, { page: 1 })
		await resource.load(query, { page: 2 })
		expect(tab.count).toHaveBeenCalledTimes(1)
		await resource.load({ ...query, filters: { customer: "ZZ Other" } }, { page: 1 })
		expect(tab.count).toHaveBeenCalledTimes(2)
	})

	it("counts again on a reload, e.g. after an order left the tab", async () => {
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0)
		const resource = createServerListResource(config)
		await resource.load(query)
		await resource.load(query, { recount: true })
		expect(tab.count).toHaveBeenCalledTimes(2)
		expect(resource.state).toMatchObject({ total: 0, counts: { all: 0 } })
	})

	it("recounts each packing page after an exact count without changing the requested page or filters", async () => {
		tab.api.mockResolvedValueOnce(fullPage).mockResolvedValueOnce([{ name: "LAST" }])
		tab.count.mockResolvedValueOnce(501).mockResolvedValueOnce(8793).mockResolvedValueOnce(501)
		const resource = createServerListResource({ ...config, countUpperBound: 501, recountOnLoad: true })
		await resource.load(query)
		await resource.loadExactCount()
		expect(resource.state).toMatchObject({ total: 8793, isApproximate: false })
		await resource.load(query, { page: 176 })
		expect(tab.api.mock.calls.at(-1)[0]).toMatchObject({
			start: 8750,
			filters: [["customer", "=", "ZZ Customer"]],
		})
		expect(tab.count.mock.calls.at(-1)[0]).toEqual({
			filters: [["customer", "=", "ZZ Customer"]],
			limit: 501,
		})
		expect(resource.state).toMatchObject({ total: 500, isApproximate: true, rows: [{ name: "LAST" }] })
	})

	it("reads a count at the upper bound as the desk estimate", async () => {
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockResolvedValue(COUNT_UPPER_BOUND)
		const resource = createServerListResource(config)
		await resource.load(query)
		expect(resource.state).toMatchObject({ total: COUNT_UPPER_BOUND - 1, isApproximate: true })
	})

	it("uses a list's own count bound: 501 reads 500+, 0 counts exactly", async () => {
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockResolvedValueOnce(501).mockResolvedValueOnce(2103)
		const capped = createServerListResource({ ...config, countUpperBound: 501 })
		await capped.load(query)
		expect(tab.count.mock.calls[0][0].limit).toBe(501)
		expect(capped.state).toMatchObject({ total: 500, isApproximate: true })

		const exact = createServerListResource({ ...config, countUpperBound: 0 })
		await exact.load(query)
		expect(tab.count.mock.calls[1][0].limit).toBe(0)
		expect(exact.state).toMatchObject({ total: 2103, isApproximate: false })
	})

	it("loads the exact count of the same filters on request, only while the count is estimated", async () => {
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockResolvedValueOnce(COUNT_UPPER_BOUND).mockResolvedValueOnce(4321)
		const resource = createServerListResource(config)
		await resource.load(query, { page: 2 })
		await resource.loadExactCount()
		expect(tab.count.mock.calls[1][0]).toEqual({ filters: [["customer", "=", "ZZ Customer"]], limit: 0 })
		expect(resource.state).toMatchObject({ total: 4321, isApproximate: false, counts: { all: 4321 } })
		await resource.loadExactCount()
		expect(tab.count).toHaveBeenCalledTimes(2)
	})

	it("ignores an aborted response and keeps the newest one", async () => {
		let release
		tab.api.mockImplementationOnce(() => new Promise((resolve) => (release = resolve))).mockResolvedValueOnce([{ name: "new" }])
		tab.count.mockResolvedValue(1)
		const resource = createServerListResource(config)
		const first = resource.load(query)
		await resource.load(query, { page: 2 })
		release([{ name: "old" }])
		await first
		expect(resource.state.rows).toEqual([{ name: "new" }])
		expect(tab.count).toHaveBeenCalledTimes(1)
	})

	it("keeps and toasts the error of a failed load", async () => {
		tab.api.mockRejectedValueOnce(new Error("boom")).mockResolvedValue(fullPage)
		tab.count.mockResolvedValue(2)
		const resource = createServerListResource(config)
		await resource.load(query)
		expect(resource.state.error.message).toBe("boom")
		await resource.load(query)
		expect(resource.state).toMatchObject({ error: null, total: 2, isLoading: false })
		expect(notifyError.mock.calls.map(([error]) => error.message)).toEqual(["boom"])
	})

	it("only toasts a failed first count, keeps the rows, and counts again next time", async () => {
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockRejectedValueOnce(new Error("count")).mockResolvedValue(2)
		const resource = createServerListResource(config)
		await resource.load(query)
		expect(resource.state).toMatchObject({ error: null, rows: fullPage, total: null, isCounting: false })
		await resource.load(query, { page: 2 })
		expect(resource.state).toMatchObject({ error: null, total: 2 })
		expect(notifyError.mock.calls.map(([error]) => error.message)).toEqual(["count"])
	})

	it("only toasts a failed exact count, and keeps the rows and the estimate", async () => {
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockResolvedValueOnce(COUNT_UPPER_BOUND).mockRejectedValueOnce(new Error("timeout"))
		const resource = createServerListResource(config)
		await resource.load(query)
		await resource.loadExactCount()
		expect(resource.state).toMatchObject({ error: null, rows: fullPage, total: COUNT_UPPER_BOUND - 1, isApproximate: true, isCounting: false })
		expect(notifyError.mock.calls.map(([error]) => error.message)).toEqual(["timeout"])
		await resource.load(query, { page: 2 })
		expect(tab.count).toHaveBeenCalledTimes(2)
	})

	it("starts one exact count at a time", async () => {
		let release
		tab.api.mockResolvedValue(fullPage)
		tab.count.mockResolvedValueOnce(COUNT_UPPER_BOUND).mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
		const resource = createServerListResource(config)
		await resource.load(query)
		const counting = resource.loadExactCount()
		expect(resource.state.isCounting).toBe(true)
		await resource.loadExactCount()
		expect(tab.count).toHaveBeenCalledTimes(2)
		release(5000)
		await counting
		expect(resource.state).toMatchObject({ total: 5000, isApproximate: false, isCounting: false })
	})
})

it("passes server search to both endpoints and recounts when it changes", async () => {
	const searched = { ...config, serverSearch: true, tabs: [{ key: "all", api: vi.fn(async () => fullPage), count: vi.fn(async () => 1) }] }
	const [endpoint] = searched.tabs
	const resource = createServerListResource(searched)
	await resource.load(query, { search: "customer" })
	expect(endpoint.api.mock.calls[0][0]).toMatchObject({ search: "customer", page_length: 50, start: 0 })
	expect(endpoint.count.mock.calls[0][0]).toMatchObject({ search: "customer" })
	await resource.load(query, { search: "city" })
	expect(endpoint.count).toHaveBeenCalledTimes(2)
	expect(endpoint.count.mock.calls[1][0]).toMatchObject({ search: "city" })
})
