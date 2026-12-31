// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import { getAssetVerificationReport } from "@/api/audit"
import AssetVerificationReportPage from "./AssetVerificationReportPage.vue"

vi.mock("@/api/audit", () => ({ getAssetVerificationReport: vi.fn() }))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
vi.mock("vue-router", () => ({ useRoute: () => ({ params: { name: "EYP-AV-2026-0001" } }), useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }))

const row = (code, extra = {}) => ({
	asset_code: code,
	asset_name: "ZZ Lockstitch",
	asset_type: "Plant & Machinery",
	make: "ZZ Make",
	model: "ZZ-100",
	serial_no: "SN-1",
	location: "ZZ Fabric Store",
	new_location: null,
	qty: 1,
	found_qty: 0,
	asset_value: 120000,
	vendor: "ZZ Vendor",
	invoice_no: "INV-1",
	invoice_date: "2023-03-15",
	remark: "",
	...extra,
})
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

describe("Asset verification report", () => {
	it("shows counts per location, the Not Found and Moved assets with value, vendor and invoice, signatures and Print", async () => {
		getAssetVerificationReport.mockResolvedValue({
			name: "EYP-AV-2026-0001",
			title: "Dec 2026",
			status: "Closed",
			verification_date: "2026-12-11",
			locations: [{ location: "ZZ Fabric Store", total: 2, found: 0, not_found: 1, moved: 1, pending: 0 }],
			not_found: [row("ZZ-LOC-FA-M-001")],
			moved: [row("ZZ-LOC-FA-M-002", { new_location: "ZZ Cutting Floor", found_qty: 1 })],
		})
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(AssetVerificationReportPage).use(createPinia())
		app.mount(container)
		await flush()
		expect(getAssetVerificationReport).toHaveBeenCalledWith("EYP-AV-2026-0001")
		expect($("[data-fixed-asset-report-location='ZZ Fabric Store'] [data-count=not_found]").textContent).toBe("1")
		const lost = $("[data-fixed-asset-report-section=not_found] [data-fixed-asset-report-row='ZZ-LOC-FA-M-001']")
		expect(lost.textContent).toContain("ZZ Vendor")
		expect(lost.textContent).toContain("INV-1")
		expect(lost.querySelector("[data-fixed-asset-report-value]").textContent).toContain("1,20,000")
		expect($("[data-fixed-asset-report-section=moved]").textContent).toContain("ZZ Fabric Store → ZZ Cutting Floor")
		expect([...container.querySelectorAll("[data-fixed-asset-signature]")].map((section) => section.dataset.fixedAssetSignature)).toEqual(["Auditor", "Accounts Manager"])
		window.print = vi.fn()
		$("[data-fixed-asset-report-print]").click()
		expect(window.print).toHaveBeenCalled()
	})

	it("hides Value, Vendor and Invoice columns when the server omits financial fields (Auditor)", async () => {
		const auditorRow = {
			asset_code: "ZZ-LOC-FA-M-009",
			asset_name: "ZZ Overlock",
			location: "ZZ Fabric Store",
			qty: 1,
			found_qty: 0,
			remark: "Missing",
		}
		getAssetVerificationReport.mockResolvedValue({
			name: "EYP-AV-2026-0002",
			title: "Dec 2026 Auditor",
			status: "Open",
			verification_date: "2026-12-13",
			locations: [{ location: "ZZ Fabric Store", total: 1, found: 0, not_found: 1, moved: 0, damaged_scrap: 0, pending: 0 }],
			not_found: [auditorRow],
			moved: [],
			damaged_scrap: [],
		})
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(AssetVerificationReportPage).use(createPinia())
		app.mount(container)
		await flush()
		expect($("[data-fixed-asset-report-value]")).toBeNull()
		expect($("[data-fixed-asset-report-section=not_found]").textContent).not.toContain("Vendor")
	})
})
