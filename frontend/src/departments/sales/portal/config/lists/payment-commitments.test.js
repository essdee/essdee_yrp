import { describe, expect, it, vi } from "vitest"
import { getServerArgs, isUnpaged, parseListQuery } from "@/components/list/query"
import { toFrappeFilters, validateFilters } from "@/components/list/filters"
import { paymentCommitments as config } from "./payment-commitments"

vi.mock("@/api/orders", () => ({ paymentCommitmentsApi: { api: vi.fn(async () => []), count: vi.fn() } }))
import { paymentCommitmentsApi } from "@/api/orders"

describe("Fusion payment commitment list contract", () => {
	it("loads the legacy capped first page without pagination or a server search", async () => {
		const args = getServerArgs(config, parseListQuery(config, {}), { page: 2, search: "Customer" })
		await config.tabs[0].api(args, {})
		expect(isUnpaged(config, "all")).toBe(true)
		expect(paymentCommitmentsApi.api).toHaveBeenLastCalledWith({ filters: [], order_by: "creation desc", start: 0, page_length: 200 }, {})
	})

	it("matches raw amounts and nested payment entries only within loaded rows, using a substring", () => {
		const rows = [
			{ name: "APC-1", customer: "KANHIYA HOSIERY (NEW)", commitment_amount: 200000, payment_entries: [{ payment_entry: "PE-42" }] },
			{ name: "APC-2", customer: "Other", commitment_amount: 50000 },
		]
		for (const query of ["  kanhiya hosiery ", "200000", "pe-42"]) expect(config.searchRows(rows, query)).toEqual([rows[0]])
		expect(config.searchRows(rows, "khnew")).toEqual([])
		expect(config.searchRows(rows, "missing")).toEqual([])
		expect(config.searchRows(rows, "")).toEqual(rows)
	})

	it("passes reversed commitment boundaries through to the same empty SQL range as Fusion", () => {
		const values = { commitment_date: ["2026-10-10", "2026-10-01"] }
		expect(validateFilters(config.filters, values)).toBe("")
		expect(toFrappeFilters(config, values)).toEqual([["commitment_date", "between", values.commitment_date]])
	})
})
