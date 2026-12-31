import { expect, it, vi } from "vitest"
import { createServerListResource } from "@/components/list/server-resource"
import { stockEntriesList } from "./stock-entries"

vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))

it("requests and displays the exact stock entry count beyond the default cap", async () => {
	const count = vi.fn().mockResolvedValue(5042)
	const api = vi.fn().mockResolvedValue(Array.from({ length: 50 }, (_, index) => ({ name: `ENTRY-${index}` })))
	const resource = createServerListResource({ ...stockEntriesList, tabs: [{ key: "all", api, count }] })
	await resource.load({ tab: "all", filters: {}, sort: stockEntriesList.sort, pageLength: 50 })
	expect(count.mock.calls[0][0]).toEqual({ filters: [], limit: 0 })
	expect(resource.state).toMatchObject({ total: 5042, isApproximate: false })
})
