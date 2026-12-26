// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import { getSizeMetadata } from "@/api/items"
import { getApprovalPreview } from "@/api/return-goods"
import ApprovalPreviewDialog from "./ApprovalPreviewDialog.vue"

vi.mock("@/api/items", () => ({ getSizeMetadata: vi.fn() }))
vi.mock("@/api/return-goods", async (original) => ({ ...(await original()), getApprovalPreview: vi.fn() }))
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
let app

afterEach(() => app?.unmount())

it("uses the shared catalogue to render a disabled historical type in approval", async () => {
	getSizeMetadata.mockResolvedValue({ size_types: { Kids: [{ slot: "size1", label: "45 cm", show: false }] }, size_ranges: {} })
	getApprovalPreview.mockResolvedValue({
		name: "RG-1", deductions: [], items: [{ quantity: 8, billing_qty: 40, billing_uom: "Pieces" }],
		grid: { size_types: {}, groups: [{ key: "kids", product_name: "Flame Thermal Kids Set", size_type: "Kids", uom: "Box", qty: { "45 cm": 8 }, billing: { "45 cm": 40 }, amount: { "45 cm": 7200 } }] },
	})
	const open = ref(false)
	app = createApp({ render: () => h(ApprovalPreviewDialog, { name: "RG-1", open: open.value }) }).use(createPinia())
	app.mount(document.createElement("div"))
	open.value = true
	for (let i = 0; i < 8; i++) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
	expect(document.querySelector("[data-grid-section] thead").textContent).toContain("45 cm")
	expect(document.querySelector("[data-grid-section]").textContent).toContain("Flame Thermal Kids Set")
	expect(getSizeMetadata).toHaveBeenCalledTimes(1)
})
