// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { computed, createApp, h, nextTick, ref } from "vue"
import { createPinia } from "pinia"
import { closeAssetVerification, getAssetVerification } from "@/api/audit"
import { can } from "@/permissions"
import AssetVerificationDetailDialog from "./AssetVerificationDetailDialog.vue"

vi.mock("@/api/audit", () => ({ getAssetVerification: vi.fn(), closeAssetVerification: vi.fn() }))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
const push = vi.fn()
vi.mock("vue-router", async (original) => ({ ...(await original()), useRouter: () => ({ push }) }))
vi.mock("@/permissions", () => ({ can: vi.fn() }))
const handlers = {}
const socket = { connected: true, on: vi.fn((event, handler) => (handlers[event] = handler)), off: vi.fn() }
vi.mock("@/realtime/socket", () => ({ acquireSocket: vi.fn(() => socket), releaseSocket: vi.fn() }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: vi.fn() }))
vi.mock("@/composables/useRouteDocument", () => ({ useRouteDocument: () => ({ name: computed(() => "EYP-AV-2026-0001"), isOpen: ref(true), close: vi.fn() }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))

const DATA = (status = "Open") => ({
	name: "EYP-AV-2026-0001",
	title: "Dec 2026",
	status,
	verification_date: "2026-12-11",
	locations: [
		{ location: "ZZ Cutting Floor", total: 3, found: 1, not_found: 1, moved: 1, pending: 0 },
		{ location: "ZZ Fabric Store", total: 2, found: 0, not_found: 0, moved: 0, pending: 2 },
	],
})
let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)

async function render(data = DATA(), policies = []) {
	can.mockImplementation((key) => policies.includes(key))
	getAssetVerification.mockResolvedValue(data)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(AssetVerificationDetailDialog).use(createPinia())
	app.mount(container)
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Asset verification detail", () => {
	it("shows the title, status, totals and each location's counts; a location opens its page", async () => {
		await render()
		expect($("[data-asset-verification-title]").textContent).toBe("Dec 2026")
		expect($("[data-asset-verification-status]").textContent.trim()).toBe("Open")
		expect($("[data-asset-verification-total=total]").textContent).toContain("5")
		expect($("[data-asset-verification-total=pending]").textContent).toContain("2")
		const cutting = $("[data-asset-verification-location='ZZ Cutting Floor']")
		expect(cutting.querySelector("[data-location-progress]").textContent).toBe("3/3 checked")
		expect(cutting.querySelector("[data-location-count=moved]").textContent).toBe("Moved 1")
		cutting.click()
		expect(push).toHaveBeenCalledWith({ name: "fixed-asset-location", params: { name: "EYP-AV-2026-0001", location: "ZZ Cutting Floor" } })
		$("[data-asset-verification-report]").click()
		expect(push).toHaveBeenLastCalledWith({ name: "fixed-asset-report", params: { name: "EYP-AV-2026-0001" } })
	})

	it("shows Close only to the create policy while open, and closes after a confirm", async () => {
		await render()
		expect($("[data-asset-verification-close]")).toBeNull()
		app.unmount()
		container.remove()
		await render(DATA(), ["components.fixedAssets.create"])
		closeAssetVerification.mockResolvedValue(DATA("Closed"))
		$("[data-asset-verification-close]").click()
		await flush()
		$("[data-asset-verification-confirm]").click()
		await flush()
		expect(closeAssetVerification).toHaveBeenCalledWith("EYP-AV-2026-0001")
		expect($("[data-asset-verification-status]").textContent.trim()).toBe("Closed")
		expect($("[data-asset-verification-close]")).toBeNull()
	})

	it("reads the counts again on a live result of this verification", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
		await render()
		handlers.fixed_asset_verification_update({ name: "EYP-AV-2026-0001", location: "ZZ Fabric Store" })
		vi.advanceTimersByTime(300)
		await flush()
		expect(getAssetVerification).toHaveBeenCalledTimes(2)
		vi.useRealTimers()
	})
})
