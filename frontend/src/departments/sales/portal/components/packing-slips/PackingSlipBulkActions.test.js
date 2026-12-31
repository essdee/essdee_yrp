// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp } from "vue"
import { createPinia } from "pinia"
import PackingSlipBulkActions from "./PackingSlipBulkActions.vue"
import { useToastStore } from "@/stores/toast"
vi.mock("@/api/packing-slips", () => ({ requestInvoices: vi.fn(async () => ({ results: [{ ps: "PS-1", queued: true }, { ps: "PS-2", queued: false, reason: "No longer eligible" }] })), createPickupManifest: vi.fn() }))
vi.mock("@/permissions", () => ({ can: () => true }))
vi.mock("./PackingSlipSummaryDialog.vue", () => ({ default: { render: () => null } }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { render: () => null } }))
let app
afterEach(() => app?.unmount())
it("reports actual queued and skipped rows and retains skipped selection", async () => {
	const done = vi.fn()
	const pinia = createPinia()
	app = createApp(PackingSlipBulkActions, { rows: [{ name: "PS-1" }, { name: "PS-2" }], tab: "packing_completed", onDone: done }).use(pinia)
	app.mount(document.createElement("div"))
	const toast = useToastStore(pinia); const warn = vi.spyOn(toast, "warn")
	const state = app._instance.setupState
	state.confirm("invoice"); await state.run()
	expect(warn).toHaveBeenCalledWith("Some packing slips were skipped", expect.stringContaining("1 packing slips queued; 1 skipped. PS-2: No longer eligible"))
	expect(done).toHaveBeenCalledWith({ retained: ["PS-2"] })
})
