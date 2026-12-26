// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { computed, createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import { cancelAssetMovement, confirmAssetGrn, getAssetMovement } from "@/api/audit"
import AssetMovementDetailDialog from "./AssetMovementDetailDialog.vue"

vi.mock("@/api/audit", () => ({
	getAssetMovement: vi.fn(),
	confirmAssetGrn: vi.fn(),
	cancelAssetMovement: vi.fn(),
	downloadAssetMovementPdf: vi.fn(),
}))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: vi.fn() }))
vi.mock("./fixed-assets", () => ({ ASSET_MOVEMENT: "EYP Asset Movement", useAssetMovementUpdates: vi.fn() }))
vi.mock("@/composables/useRouteDocument", () => ({
	useRouteDocument: () => ({ name: computed(() => "FA-DC-2026-0001"), isOpen: ref(true), close: vi.fn() }),
}))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: {
		props: ["open", "title"],
		setup: (props, { slots }) => () =>
			props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()]),
	},
}))
vi.mock("@/components/ui/LinkInput.vue", () => ({
	default: {
		props: ["modelValue", "doctype", "queryKey"],
		emits: ["update:modelValue"],
		setup: (props, { emit, attrs }) => () =>
			h("input", {
				...attrs,
				"data-link-doctype": props.doctype,
				"data-link-query-key": props.queryKey,
				value: props.modelValue,
				onInput: (e) => emit("update:modelValue", e.target.value),
			}),
	},
}))

const DC = (extra = {}) => ({
	name: "FA-DC-2026-0001",
	purpose: "Internal Transfer",
	transaction_date: "2026-12-14",
	status: "In Transit",
	source_location: "ZZ Store",
	target_location: "",
	grn_no: "",
	issued_by: "auditor@yrp.test",
	issued_by_name: "ZZ Auditor",
	receiver_name: "ZZ Receiver",
	reason: "Line shift",
	remarks: "",
	cancel_reason: "",
	cancelled_by: "",
	cancelled_by_name: "",
	cancelled_on: null,
	can_cancel: true,
	items: [
		{
			name: "ROW-1",
			asset: "ZZ-FA-1",
			asset_code: "ZZ-FA-1",
			asset_name: "ZZ Lockstitch",
			source_location: "ZZ Store",
			target_location: "",
			qty: 1,
			grn_status: "In Transit",
		},
	],
	...extra,
})

let app, container
const flush = async () => {
	for (let i = 0; i < 6; i++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)

async function render(doc = DC()) {
	getAssetMovement.mockResolvedValue(doc)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(AssetMovementDetailDialog).use(createPinia())
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Asset movement detail dialog", () => {
	it("uses a Location LinkInput for Confirm GRN and sends target_location", async () => {
		await render()
		confirmAssetGrn.mockResolvedValue(DC({ status: "Received", grn_no: "FA-GRN-2026-0001", target_location: "ZZ Cutting", can_cancel: false, items: [] }))
		const target = $("[data-dc-grn-target]")
		expect(target.getAttribute("data-link-doctype")).toBe("Location")
		expect(target.getAttribute("data-link-query-key")).toBe("asset_location")
		expect($("[data-dc-confirm-grn]").disabled).toBe(true)
		target.value = "ZZ Cutting"
		target.dispatchEvent(new Event("input"))
		await flush()
		$("[data-dc-confirm-grn]").click()
		await flush()
		expect(confirmAssetGrn).toHaveBeenCalledWith("FA-DC-2026-0001", {
			target_location: "ZZ Cutting",
			item_names: ["ROW-1"],
		})
	})

	it("requires a cancel reason, hides Cancel DC when can_cancel is false, and renders cancelled banner", async () => {
		await render()
		cancelAssetMovement.mockResolvedValue(
			DC({ status: "Cancelled", can_cancel: false, cancel_reason: "Wrong item", cancelled_by_name: "ZZ Auditor", items: [] }),
		)
		$("[data-dc-cancel]").click()
		await flush()
		expect($("[data-dc-cancel-confirm]").disabled).toBe(true)
		const reason = $("[data-dc-cancel-reason]")
		reason.value = "Wrong item"
		reason.dispatchEvent(new Event("input"))
		await flush()
		$("[data-dc-cancel-confirm]").click()
		await flush()
		expect(cancelAssetMovement).toHaveBeenCalledWith("FA-DC-2026-0001", "Wrong item")
		expect($("[data-dc-cancelled-banner]").textContent).toContain("Wrong item")
		expect($("[data-dc-cancel]")).toBeNull()
	})
})
