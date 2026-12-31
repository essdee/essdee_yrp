// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import { addFabricBillImages, getFabricBill, saveFabricBill, uploadFabricBillImage } from "@/api/fabric-bills"
import FabricBillDetail from "./FabricBillDetail.vue"

vi.mock("@/api/fabric-bills", () => ({
	getFabricBill: vi.fn(),
	saveFabricBill: vi.fn(),
	addFabricBillImages: vi.fn(),
	uploadFabricBillImage: vi.fn(),
	searchProcesses: vi.fn(),
	searchSuppliers: vi.fn(),
}))
let app

afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
	vi.clearAllMocks()
})

const BILL = { name: "FB-1", lots: ["L1", "L2"], process_name: "Cutting", supplier: "S-1", supplier_name: "Knit Co", status: "Unclosed", work_order: "", images: ["/private/files/a.png"], comments: "first", creation: "2026-12-03 10:00:00", can_write: true }

async function settle() {
	for (let step = 0; step < 6; step++) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

async function mountDetail(bill) {
	getFabricBill.mockResolvedValue(bill)
	const routes = [
		{ path: "/fabric-bills", name: "fabric-bills", component: { render: () => null } },
		{ path: "/fabric-bills/:name", name: "fabric-bill-detail", component: FabricBillDetail },
		{ path: "/fabric-bills/:name/edit", name: "fabric-bill-edit", component: { render: () => null } },
	]
	const router = createRouter({ history: createMemoryHistory(), routes })
	await router.push(`/fabric-bills/${bill.name}`)
	app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
	app.mount(document.createElement("div"))
	await settle()
	return document.body
}

it("shows an Unclosed bill with Add images, editable comments and Edit", async () => {
	const body = await mountDetail(BILL)
	expect(body.querySelector("[data-fabric-bill-detail]").dataset.fabricBillDetail).toBe("Unclosed")
	expect(body.textContent).toContain("L1, L2")
	expect(body.querySelector("[data-fabric-bill-supplier]").textContent).toBe("Knit CoS-1")
	expect(body.querySelector("[data-fabric-bill-add-images]")).not.toBeNull()
	expect(body.querySelector("[data-fabric-bill-camera-input]").getAttribute("capture")).toBe("environment")
	expect(body.querySelector("[data-fabric-bill-gallery-input]").hasAttribute("capture")).toBe(false)
	expect(body.querySelector("[data-fabric-bill-gallery-input]").multiple).toBe(true)
	expect(body.querySelector("textarea").value).toBe("first")
	expect(body.querySelector("[data-fabric-bill-edit]")).not.toBeNull()
	expect(body.querySelector("[data-fabric-bill-work-order]")).toBeNull()
	expect(body.textContent).not.toContain("Work Order")
})

it("adds picked images to the bill through upload and add_images", async () => {
	const body = await mountDetail(BILL)
	uploadFabricBillImage.mockResolvedValueOnce("/private/files/b.png").mockResolvedValueOnce("/private/files/c.png")
	addFabricBillImages.mockResolvedValue({ ...BILL, images: [...BILL.images, "/private/files/b.png", "/private/files/c.png"] })
	const input = body.querySelector("[data-fabric-bill-gallery-input]")
	const files = [new File(["a"], "b.png", { type: "image/png" }), new File(["b"], "c.png", { type: "image/png" })]
	Object.defineProperty(input, "files", { value: files, configurable: true })
	input.dispatchEvent(new Event("change"))
	await settle()
	expect(uploadFabricBillImage).toHaveBeenCalledTimes(2)
	expect(uploadFabricBillImage.mock.calls[0][1]).toBe("FB-1")
	expect(addFabricBillImages).toHaveBeenCalledWith("FB-1", ["/private/files/b.png", "/private/files/c.png"])
	expect(body.querySelectorAll("[data-fabric-bill-detail] li img")).toHaveLength(3)
})

it("saves comments with every other value of the bill", async () => {
	const body = await mountDetail(BILL)
	saveFabricBill.mockResolvedValue({ ...BILL, comments: "changed" })
	const textarea = body.querySelector("textarea")
	textarea.value = "changed"
	textarea.dispatchEvent(new Event("input"))
	await settle()
	body.querySelector("[data-fabric-bill-save-comments]").click()
	await settle()
	expect(saveFabricBill).toHaveBeenCalledWith({ name: "FB-1", lots: ["L1", "L2"], processName: "Cutting", supplier: "S-1", images: BILL.images, comments: "changed" })
})

it("shows a Closed bill read-only: no Add images, no comment edit, no Edit", async () => {
	const body = await mountDetail({ ...BILL, status: "Closed", work_order: "WO-1", work_order_status: "Submitted", can_write: false })
	expect(body.querySelector("[data-fabric-bill-add-images]")).toBeNull()
	expect(body.querySelector("[data-fabric-bill-camera-input]")).toBeNull()
	expect(body.querySelector("textarea")).toBeNull()
	expect(body.querySelector("[data-fabric-bill-edit]")).toBeNull()
	expect(body.querySelector("[data-fabric-bill-comments-text]").textContent).toBe("first")
	expect(body.querySelector("[data-fabric-bill-work-order]").textContent).toContain("WO-1")
})
