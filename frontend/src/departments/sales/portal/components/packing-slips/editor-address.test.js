// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import PackingSlipEditorPage from "@/pages/packing-slips/PackingSlipEditorPage.vue"
import { getDeliverTo } from "@/components/order-process/api"
vi.mock("vue-router", () => ({ useRoute: () => ({ params: { name: "PS-A" } }), useRouter: () => ({}) }))
vi.mock("@/api/packing-slips", () => ({ getTransportSuggestions: vi.fn(async () => []), getPackingSlipEditor: vi.fn(async () => { throw new Error("Test skips unrelated initial load") }) }))
vi.mock("@/components/order-process/api", () => ({ getDeliverTo: vi.fn() }))
it("the packing editor keeps B's delivery preview when A resolves late", async () => {
	const app = createApp(PackingSlipEditorPage).use(createPinia())
	app.mount(document.createElement("div")); await nextTick()
	const state = app._instance.setupState
	let resolveA
	getDeliverTo.mockImplementationOnce(() => new Promise((resolve) => { resolveA = resolve })).mockResolvedValueOnce("Address B")
	const first = state.setAddress("A")
	await state.setAddress("B")
	resolveA("Address A"); await first
	expect(state.header.address).toBe("B")
	expect(state.header.deliverTo).toBe("Address B")
	app.unmount()
})
