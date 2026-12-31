import { describe, expect, it } from "vitest"
import { getServerArgs, parseListQuery } from "@/components/list/query"
import { ordersList } from "./orders"

describe("Fusion order list ordering", () => {
	it("keeps the fixed legacy order instead of offering server sort controls", () => {
		expect(ordersList.columns.some((column) => column.sortable)).toBe(false)
		const state = parseListQuery(ordersList, { tab: "all", selling_price_list: "Winter" })
		for (const page of [1, 2]) {
			expect(getServerArgs(ordersList, state, { page })).toEqual({
				filters: [["selling_price_list", "=", "Winter"]], order_by: "modified desc",
				start: (page - 1) * 200, page_length: 200,
			})
		}
	})
})
