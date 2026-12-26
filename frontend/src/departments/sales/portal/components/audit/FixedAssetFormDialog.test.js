// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { createFixedAsset, uploadFixedAssetImage } from "@/api/audit"
import FixedAssetFormDialog from "./FixedAssetFormDialog.vue"

vi.mock("@/api/audit", () => ({
	createFixedAsset: vi.fn(),
	updateFixedAsset: vi.fn(),
	uploadFixedAssetImage: vi.fn(),
	deleteFixedAssetImage: vi.fn(),
}))
vi.mock("@/permissions", () => ({ can: () => true }))
vi.mock("vue-router", () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: vi.fn() }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))
vi.mock("@/components/ui/LinkInput.vue", () => ({
	default: {
		props: ["modelValue", "doctype", "label"],
		emits: ["update:modelValue"],
		setup: (props, { emit, attrs }) => () =>
			h("input", { ...attrs, value: props.modelValue, onInput: (e) => emit("update:modelValue", e.target.value) }),
	},
}))

let app, container

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("FixedAssetFormDialog photo picker", () => {
	it("offers both Camera (capture=environment) and Gallery (no capture) with hidden non-sr-only inputs", async () => {
		container = document.createElement("div")
		document.body.append(container)
		app = createApp({ render: () => h(FixedAssetFormDialog, { modelValue: true }) }).use(createPinia())
		app.mount(container)
		await nextTick()

		const camInput = container.querySelector("[data-asset-form-photo-camera-input]")
		const galInput = container.querySelector("[data-asset-form-photo-input]")
		const camBtn = container.querySelector("[data-asset-form-photo-camera]")
		const galBtn = container.querySelector("[data-asset-form-photo-gallery]")

		expect(camBtn).not.toBeNull()
		expect(galBtn).not.toBeNull()
		expect([camInput.accept, camInput.getAttribute("capture")]).toEqual(["image/*", "environment"])
		expect([galInput.accept, galInput.hasAttribute("capture")]).toEqual(["image/*", false])
		expect(camInput.classList.contains("hidden")).toBe(true)
		expect(camInput.classList.contains("sr-only")).toBe(false)
		expect(galInput.classList.contains("hidden")).toBe(true)
		expect(galInput.classList.contains("sr-only")).toBe(false)

		const camSpy = vi.spyOn(camInput, "click")
		const galSpy = vi.spyOn(galInput, "click")
		camBtn.click()
		galBtn.click()
		expect(camSpy).toHaveBeenCalledTimes(1)
		expect(galSpy).toHaveBeenCalledTimes(1)
	})

	it("creates the asset then immediately uploads the queued Thumbnail via uploadFixedAssetImage, retrying only upload on failure", async () => {
		const flush = async () => {
			for (let i = 0; i < 6; i++) await nextTick()
		}
		const onSaved = vi.fn()
		container = document.createElement("div")
		document.body.append(container)
		app = createApp({ render: () => h(FixedAssetFormDialog, { modelValue: true, onSaved }) }).use(createPinia())
		app.mount(container)
		await flush()

		const setVal = (sel, val) => {
			const el = container.querySelector(sel)
			el.value = val
			el.dispatchEvent(new Event("input"))
		}
		setVal("[data-asset-form-type]", "Plant & Machinery")
		setVal("[data-asset-form-location]", "HO Office")
		setVal("[data-asset-form-name]", "Dell Laptop")

		const galInput = container.querySelector("[data-asset-form-photo-input]")
		const thumbFile = new File(["thumb-bytes"], "laptop-thumb.jpg", { type: "image/jpeg" })
		Object.defineProperty(galInput, "files", { value: [thumbFile], configurable: true })
		galInput.dispatchEvent(new Event("change"))
		await flush()
		expect(container.querySelector("[data-asset-form-photo-name]").textContent).toContain("laptop-thumb.jpg")

		// First attempt: asset creation succeeds, thumbnail upload fails -> surfaces error cleanly without losing asset
		createFixedAsset.mockResolvedValueOnce({ name: "HO-FA-IT-001", asset_code: "HO-FA-IT-001", asset_name: "Dell Laptop", image: "" })
		uploadFixedAssetImage.mockRejectedValueOnce(new Error("Upload timeout"))
		container.querySelector("[data-asset-form-submit]").click()
		await flush()
		expect(createFixedAsset).toHaveBeenCalledTimes(1)
		expect(uploadFixedAssetImage).toHaveBeenCalledWith("HO-FA-IT-001", thumbFile)
		expect(container.querySelector("[data-asset-form-error]").textContent).toContain("Upload timeout")
		expect(onSaved).not.toHaveBeenCalled()

		// Retry -> does NOT duplicate createFixedAsset; retries uploadFixedAssetImage and emits saved with persisted image!
		const withImage = { name: "HO-FA-IT-001", asset_code: "HO-FA-IT-001", asset_name: "Dell Laptop", image: "/private/files/laptop-thumb.jpg" }
		uploadFixedAssetImage.mockResolvedValueOnce(withImage)
		container.querySelector("[data-asset-form-submit]").click()
		await flush()
		expect(createFixedAsset).toHaveBeenCalledTimes(1)
		expect(uploadFixedAssetImage).toHaveBeenCalledTimes(2)
		expect(onSaved).toHaveBeenCalledWith(withImage)
	})
})
