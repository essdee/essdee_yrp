// @vitest-environment jsdom
import { createApp, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createMemoryHistory, createRouter } from "vue-router"
import FixedAssetSummary from "@/components/audit/FixedAssetSummary.vue"
import { useFixedAssetsStore } from "@/stores/fixed-assets"

const listeners = new Map()
const fakeSocket = {
	connected: true,
	on: vi.fn((event, handler) => {
		if (!listeners.has(event)) listeners.set(event, new Set())
		listeners.get(event).add(handler)
	}),
	off: vi.fn((event, handler) => {
		listeners.get(event)?.delete(handler)
	}),
	emitEvent(event, payload) {
		for (const handler of listeners.get(event) ?? []) handler(payload)
	},
}

vi.mock("@/realtime/socket", () => ({
	acquireSocket: () => fakeSocket,
	releaseSocket: vi.fn(),
}))

const getFixedAssetSummary = vi.fn()
const downloadFixedAssets = vi.fn()
vi.mock("@/api/audit", async (importOriginal) => {
	const actual = await importOriginal()
	return {
		...actual,
		getFixedAssetSummary: (...args) => getFixedAssetSummary(...args),
		downloadFixedAssets: (...args) => downloadFixedAssets(...args),
	}
})

vi.mock("@/permissions", () => ({
	can: () => true,
}))

vi.mock("@/stores/boot", () => ({
	useBootStore: () => ({ socket: { url: "http://localhost" } }),
}))

const flush = async () => {
	await Promise.resolve()
	await Promise.resolve()
	await nextTick()
	await Promise.resolve()
	await nextTick()
}

describe("FixedAssetSummary + Pinia store Socket.IO realtime proof", () => {
	let app
	let container
	let pinia
	let router

	beforeEach(async () => {
		pinia = createPinia()
		setActivePinia(pinia)
		listeners.clear()
		vi.clearAllMocks()
		router = createRouter({
			history: createMemoryHistory(),
			routes: [{ path: "/audit", name: "audit", component: { template: "<div />" } }],
		})
		await router.push("/audit")
		await router.isReady()
	})

	afterEach(() => {
		app?.unmount()
		container?.remove()
		listeners.clear()
	})

	it("refreshes open FixedAssetSummary page state automatically when Socket.IO events arrive", async () => {
		getFixedAssetSummary
			.mockResolvedValueOnce({
				totals: { total_assets: 10, total_qty: 15, active_count: 10, in_transit_count: 0, disposed_count: 0, new_code_count: 0, total_value: 250000 },
				by_type: [{ asset_type: "Plant & Machinery", count: 10, qty: 15, value: 250000 }],
				by_location: [{ location: "ZZ Stitching Floor", parent_location: "ZZ Unit 1", count: 10, qty: 15, value: 250000 }],
			})
			.mockResolvedValueOnce({
				totals: { total_assets: 11, total_qty: 16, active_count: 10, in_transit_count: 1, disposed_count: 0, new_code_count: 1, total_value: 275000 },
				by_type: [{ asset_type: "Plant & Machinery", count: 11, qty: 16, value: 275000 }],
				by_location: [{ location: "ZZ Stitching Floor", parent_location: "ZZ Unit 1", count: 10, qty: 15, value: 250000 }],
			})

		container = document.createElement("div")
		document.body.appendChild(container)
		app = createApp(FixedAssetSummary)
		app.use(pinia)
		app.use(router)
		app.mount(container)
		await flush()

		expect(container.querySelector("[data-kpi='total_assets']").textContent).toContain("10")
		expect(container.querySelector("[data-kpi='in_transit_count']").textContent).toContain("0")
		expect(container.querySelector("[data-summary-export-excel]")).not.toBeNull()
		expect(container.querySelector("[data-summary-export-erpnext]")).toBeNull()

		// Emit Socket.IO event without manual reload -> store re-fetches and page updates live
		fakeSocket.emitEvent("fixed_asset_movement_update", { name: "FA-DC-2026-0001" })
		await flush()

		expect(getFixedAssetSummary).toHaveBeenCalledTimes(2)
		expect(container.querySelector("[data-kpi='total_assets']").textContent).toContain("11")
		expect(container.querySelector("[data-kpi='in_transit_count']").textContent).toContain("1")
		const store = useFixedAssetsStore()
		expect(store.summary.totals.in_transit_count).toBe(1)
	})

	it("opens Asset Register with flat ListView query params when tapping a summary row or KPI card", async () => {
		getFixedAssetSummary.mockResolvedValue({
			totals: { total_assets: 10, total_qty: 15, active_count: 8, in_transit_count: 2, disposed_count: 1, new_code_count: 0, total_value: 250000 },
			by_type: [{ asset_type: "Plant & Machinery", count: 10, qty: 15, value: 250000 }],
			by_location: [{ location: "ZZ Stitching Floor", parent_location: "ZZ Unit 1", count: 8, qty: 13, value: 200000 }],
		})

		container = document.createElement("div")
		document.body.appendChild(container)
		app = createApp(FixedAssetSummary)
		app.use(pinia)
		app.use(router)
		app.mount(container)
		await flush()

		const waitNav = async () => {
			await flush()
			await new Promise((resolve) => setTimeout(resolve, 10))
		}

		container.querySelector("[data-summary-type-row='Plant & Machinery']").click()
		await waitNav()
		expect(router.currentRoute.value.query).toEqual({ tab: "asset-register", asset_type: "Plant & Machinery" })

		container.querySelector("[data-summary-location-row='ZZ Stitching Floor']").click()
		await waitNav()
		expect(router.currentRoute.value.query).toEqual({ tab: "asset-register", location: "ZZ Stitching Floor" })

		container.querySelector("[data-kpi='in_transit_count']").click()
		await waitNav()
		expect(router.currentRoute.value.query).toEqual({ tab: "asset-register", asset_status: "In Transit" })
	})
})
