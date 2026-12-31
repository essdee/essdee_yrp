// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { importFixedAssets } from "@/api/audit"
import FixedAssetUploadDialog from "./FixedAssetUploadDialog.vue"

vi.mock("@/api/audit", () => ({ importFixedAssets: vi.fn() }))
const replace = vi.fn()
vi.mock("vue-router", () => ({ useRouter: () => ({ replace }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()]) },
}))

let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Upload assets", () => {
	it("uploads the chosen .xlsx and lists created, updated and skipped rows", async () => {
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetUploadDialog).use(createPinia())
		app.mount(container)
		await flush()
		expect($("[data-fixed-asset-upload-submit]").disabled).toBe(true)
		importFixedAssets.mockResolvedValue({
			created: 3,
			updated: 1,
			skipped: [{ sheet: "Machines", row: 5, asset_code: "ZZ-LOC-FA-M-New", reason: "New asset code" }],
		})
		const input = $("[data-fixed-asset-file]")
		expect(input.accept).toContain(".xlsx")
		const file = new File(["x"], "far.xlsx")
		Object.defineProperty(input, "files", { value: [file] })
		input.dispatchEvent(new Event("change"))
		await flush()
		$("[data-fixed-asset-upload-submit]").click()
		await flush()
		expect(importFixedAssets).toHaveBeenCalledWith(file)
		expect($("[data-fixed-asset-upload-count=created]").textContent).toContain("3")
		expect($("[data-fixed-asset-upload-count=skipped]").textContent).toContain("1")
		expect($("[data-fixed-asset-skipped]").textContent).toContain("ZZ-LOC-FA-M-New · Machines row 5 · New asset code")
	})
})
