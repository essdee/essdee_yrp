// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { computed, createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import { deleteFixedAsset, getFixedAsset } from "@/api/audit"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import FixedAssetDetailDialog from "./FixedAssetDetailDialog.vue"

const closeDialog = vi.fn()
vi.mock("@/api/audit", () => ({
	getFixedAsset: vi.fn(),
	createFixedAsset: vi.fn(),
	updateFixedAsset: vi.fn(),
	deleteFixedAsset: vi.fn(),
	uploadFixedAssetImage: vi.fn(),
	deleteFixedAssetImage: vi.fn(),
}))
vi.mock("@/utils/download", () => ({ saveFile: vi.fn() }))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
vi.mock("vue-router", () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: vi.fn() }) }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: vi.fn() }))
vi.mock("./fixed-assets", () => ({ useAssetMovementUpdates: vi.fn(), useAssetRegisterUpdates: vi.fn() }))
vi.mock("@/composables/useRouteDocument", () => ({ useRouteDocument: () => ({ name: computed(() => "ZZ-FA-1"), isOpen: ref(true), close: closeDialog }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))

const ASSET = {
	name: "ZZ-FA-1",
	asset_code: "ZZ-FA-1",
	asset_name: "ZZ Office Chair",
	asset_type: "Furniture And Fittings",
	location: "ZZ Fabric Store",
	make: "",
	qty: 4,
	condition: "Repair",
	description: "ZZ Revolving",
	last_verification: "EYP-AV-2026-0001",
	last_verification_title: "Dec 2026",
	last_result: "Moved",
	location_history: [
		{ user: "zz@genie.test", user_name: "ZZ Auditor", on: "2026-12-11 10:15:00", from_location: "ZZ Cutting Floor", to_location: "ZZ Fabric Store" },
	],
}
let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)
const $$ = (selector) => [...container.querySelectorAll(selector)]

async function render(data) {
	getFixedAsset.mockResolvedValue(data)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(FixedAssetDetailDialog).use(createPinia())
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Fixed asset detail", () => {
	it("shows the asset's fields, condition, latest verification and location history", async () => {
		await render(ASSET)
		expect(getFixedAsset).toHaveBeenCalledWith("ZZ-FA-1")
		expect($("[data-title]").dataset.title).toBe("Fixed Asset · ZZ-FA-1")
		expect($("[data-fixed-asset-name]").textContent).toBe("ZZ Office Chair")
		expect($("[data-fixed-asset-condition]").textContent.trim()).toBe("Repair")
		expect($("[data-fixed-asset-last-verified]").textContent).toContain("Dec 2026 · Moved")
		expect($("[data-fixed-asset-field=location]").textContent).toContain("ZZ Fabric Store")
		expect($("[data-fixed-asset-field=qty]").textContent).toContain("4")
		expect($("[data-fixed-asset-field=make]").textContent).toContain("-")
		expect($("[data-fixed-asset-description]").textContent).toBe("ZZ Revolving")
		const [move] = $$("[data-fixed-asset-move]")
		expect(move.textContent).toContain("ZZ Cutting Floor")
		expect(move.textContent).toContain("ZZ Fabric Store")
		expect(move.textContent).toContain("ZZ Auditor")
		expect(useDoctypeUpdates).toHaveBeenCalledWith("EYP Fixed Asset", expect.any(Function), { name: expect.any(Function) })
	})

	it("shows value, vendor and invoice only when the server sends them", async () => {
		await render({ ...ASSET, location_history: [] })
		expect($("[data-fixed-asset-field=asset_value]")).toBeNull()
		expect($("[data-fixed-asset-field=vendor]")).toBeNull()
		expect($("[data-fixed-asset-history]").textContent).toContain("No location changes")
		app.unmount()
		container.remove()
		await render({ ...ASSET, asset_value: 1500, vendor: "ZZ Vendor", invoice_no: "INV-1", invoice_date: "2019-03-12", voucher_no: "VOU-1" })
		expect($("[data-fixed-asset-field=asset_value]").textContent).toContain("1,500")
		expect($("[data-fixed-asset-field=vendor]").textContent).toContain("ZZ Vendor")
		expect($("[data-fixed-asset-field=invoice_no]").textContent).toContain("INV-1")
		expect($("[data-fixed-asset-field=voucher_no]").textContent).toContain("VOU-1")
	})

	it("renders the asset thumbnail, opens the viewer dialog on click, and shows Edit only for managers", async () => {
		await render({ ...ASSET, image: "/private/files/chair.jpg" })
		const thumb = $("[data-fixed-asset-thumbnail]")
		expect(thumb.querySelector("img").getAttribute("src")).toBe("/private/files/chair.jpg")
		expect($("[data-fixed-asset-edit]")).toBeNull()
		thumb.click()
		await flush()
		expect($("[data-asset-photo-viewer-img]").getAttribute("src")).toBe("/private/files/chair.jpg")
		expect($("[data-asset-photo-download]")).not.toBeNull()
	})

	it("shows Delete button ONLY for System Manager and requires inline confirmation before calling deleteFixedAsset", async () => {
		await render({ ...ASSET, can_delete_asset: false })
		expect($("[data-fixed-asset-delete]")).toBeNull()
		app.unmount()
		container.remove()

		deleteFixedAsset.mockResolvedValue({ deleted: true, name: "ZZ-FA-1", asset_code: "ZZ-FA-1" })
		await render({ ...ASSET, can_delete_asset: true })
		const delBtn = $("[data-fixed-asset-delete]")
		expect(delBtn).not.toBeNull()
		expect($("[data-fixed-asset-delete-confirm-bar]")).toBeNull()

		delBtn.click()
		await flush()
		expect($("[data-fixed-asset-delete-confirm-bar]")).not.toBeNull()
		expect(deleteFixedAsset).not.toHaveBeenCalled()

		// Cancel dismisses confirmation without deleting
		$("[data-fixed-asset-delete-cancel]").click()
		await flush()
		expect($("[data-fixed-asset-delete-confirm-bar]")).toBeNull()
		expect(deleteFixedAsset).not.toHaveBeenCalled()

		// Confirm calls deleteFixedAsset and closes dialog
		$("[data-fixed-asset-delete]").click()
		await flush()
		$("[data-fixed-asset-delete-confirm]").click()
		await flush()
		expect(deleteFixedAsset).toHaveBeenCalledWith("ZZ-FA-1")
		expect(closeDialog).toHaveBeenCalledTimes(1)
	})
})
