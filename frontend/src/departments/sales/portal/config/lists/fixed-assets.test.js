import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { downloadFixedAssets } from "@/api/audit"
import { toFrappeFilters } from "@/components/list/filters"
import { formatCell } from "@/components/list/format"
import { getServerArgs, parseListQuery } from "@/components/list/query"
import { canAccessItem } from "@/permissions"
import { useBootStore } from "@/stores/boot"
import { listConfigs } from "."
import { formatLastVerified } from "@/components/audit/fixed-asset-register"

vi.mock("@/api/audit", async (original) => ({ ...(await original()), downloadFixedAssets: vi.fn() }))

const assets = listConfigs["fixed-assets"]
const grant = (...keys) => {
	useBootStore().policy = keys
}
const ROW = {
	name: "ZZ-FA-1",
	asset_code: "ZZ-FA-1",
	asset_name: "ZZ Lockstitch",
	serial_no: "SN-77",
	make: "ZZ Make",
	model: "ZZ-100",
	condition: "Idle",
	last_verification: "EYP-AV-2026-0001",
	last_verification_title: "Dec 2026",
	last_result: "Moved",
}

describe("fixed asset register list", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("lists every EYP Fixed Asset by code, live, behind the Fixed Assets tab policy, opening its detail", () => {
		expect([assets.doctype, assets.live, assets.access, assets.sort]).toEqual([
			"EYP Fixed Asset",
			true,
			{ policy: "components.auditTabs.fixedAssets" },
			{ fieldname: "asset_code", order: "asc" },
		])
		expect(assets.columns.map((column) => column.label)).toEqual([
			"Asset Code",
			"Name",
			"Status",
			"Location",
			"Type",
			"Condition",
			"Make/Model",
			"Serial No",
			"Qty",
			"Mapping",
			"Value",
			"Last verified",
		])
		expect(assets.rowRoute({ name: "ZZ-FA-1" })).toEqual({ name: "fixed-assets-detail", params: { name: "ZZ-FA-1" } })
		expect(typeof assets.detail.component).toBe("function")
	})

	it("shows Condition as a pill, Make/Model together and the latest verification with its result", () => {
		const column = (label) => assets.columns.find((item) => item.label === label)
		expect([column("Condition").type, column("Condition").colors]).toEqual([
			"status",
			{ Running: "green", Idle: "orange", "Not working": "red", "Under repair": "orange", Scrap: "gray" },
		])
		expect(formatCell(column("Make/Model"), ROW)).toBe("ZZ Make / ZZ-100")
		expect(formatCell(column("Make/Model"), { make: "ZZ Make" })).toBe("ZZ Make")
		expect(formatCell(column("Last verified"), ROW)).toBe("Dec 2026 · Moved")
		expect(formatLastVerified({ ...ROW, last_result: "" })).toBe("Dec 2026 · Pending")
		expect(formatLastVerified({ name: "ZZ-FA-2" })).toBe("Never")
	})

	it("shows Value only with components.fixedAssets.create, and Download Excel with components.auditTabs.fixedAssets", () => {
		const value = assets.columns.find((column) => column.fieldname === "asset_value")
		grant()
		expect(canAccessItem({ access: assets.export.access })).toBe(false)
		grant("components.auditTabs.fixedAssets")
		expect(canAccessItem(value)).toBe(false)
		expect(canAccessItem({ access: assets.export.access })).toBe(true)
		grant("components.auditTabs.fixedAssets", "components.fixedAssets.create")
		expect(canAccessItem(value)).toBe(true)
		expect(canAccessItem({ access: assets.export.access })).toBe(true)
		expect([assets.export.label, assets.export.formats]).toEqual(["Download Excel", undefined])
	})

	it("filters by location, asset type, status, mapping and condition on the server; Download Excel sends the same filters", () => {
		expect(assets.filters.map((filter) => [filter.fieldname, filter.type])).toEqual([
			["location", "link"],
			["asset_type", "link"],
			["asset_status", "select"],
			["mapping_status", "select"],
			["condition", "select"],
		])
		const filters = toFrappeFilters(assets, { location: "ZZ Fabric Store", asset_type: "Plant & Machinery" })
		expect(filters).toEqual([
			["location", "=", "ZZ Fabric Store"],
			["asset_type", "=", "Plant & Machinery"],
		])
		assets.export.download({ filters, order_by: "asset_code asc", fileFormat: "xlsx" })
		expect(downloadFixedAssets).toHaveBeenCalledWith({ filters })
	})

	it("uses 300ms debounced backend search across the full register instead of client-side page filtering", () => {
		expect(assets.serverSearch).toBe(true)
		expect(assets.searchDebounceMs).toBe(300)
		expect(assets.searchRows).toBeUndefined()
		const args = getServerArgs(assets, parseListQuery(assets, {}), { page: 2, search: " ho laptop " })
		expect(args).toEqual({
			filters: [],
			search: "ho laptop",
			order_by: "asset_code asc",
			start: 50,
			page_length: 50,
		})
		assets.export.download({ filters: [], search: "ho laptop", order_by: "asset_code asc", fileFormat: "xlsx" })
		expect(downloadFixedAssets).toHaveBeenCalledWith({ filters: [], search: "ho laptop" })
	})
})
