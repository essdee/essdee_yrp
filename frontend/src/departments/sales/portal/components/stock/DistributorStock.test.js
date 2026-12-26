// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import { call } from "@/api/client"
import DistributorStock from "./DistributorStock.vue"

vi.mock("@/api/client", () => ({ call: vi.fn(async () => []) }))
vi.mock("@/api/distributor-stock", () => ({ getDistributorStock: async () => [
	{ customer: "C1", customer_name: "First Distributor", grid: { quantity: 12 } },
	{ customer: "C2", customer_name: "Second Distributor", grid: { quantity: 8 } },
] }))
vi.mock("@/components/detail/grid/ItemSizeGridSection.vue", () => ({ default: { template: "<div />" } }))
let app
let root
let header
const flush = async () => { await new Promise((resolve) => setTimeout(resolve, 20)); await nextTick() }
afterEach(() => { app?.unmount(); root?.remove(); header?.remove(); vi.clearAllMocks() })

it("searches the shared customer endpoint within snapshot customers", async () => {
	header = document.createElement("div")
	header.setAttribute("data-workspace-header-slot", "")
	root = document.createElement("div")
	document.body.append(header, root)
	app = createApp(DistributorStock).use(createPinia())
	app.mount(root)
	await flush()
	header.querySelector("input").focus()
	await flush()
	expect(call).toHaveBeenCalledWith("essdee_yrp_partner.api.common.search_link", {
		doctype: "Customer", txt: "", page_length: 10, filters: { name: ["in", ["C1", "C2"]] },
	}, expect.anything())
})
