import { describe, expect, it } from "vitest"
import { toFrappeFilters } from "@/components/list/filters"
import { formatCell } from "@/components/list/format"
import { listConfigs } from "."

describe("audit lists", () => {
	it("lists inventory audits newest month first with Period, Status, Locations and Created On", () => {
		const audits = listConfigs["inventory-audits"]
		expect(audits.doctype).toBe("EYP Inventory Audit")
		expect(audits.sort).toEqual({ fieldname: "start_date", order: "desc" })
		expect(audits.columns.map((column) => column.label)).toEqual(["Period", "Status", "Locations", "Created On"])
		const locations = audits.columns.find((column) => column.label === "Locations")
		expect(formatCell(locations, { location_count: 3, assigned_location_count: 2 })).toBe("2/3")
		expect(audits.rowRoute({ name: "IA-1" })).toEqual({ name: "inventory-audits-detail", params: { name: "IA-1" } })
	})

	it("filters inventory audits by a month range on start_date and by status", () => {
		const audits = listConfigs["inventory-audits"]
		expect(audits.filters.find((filter) => filter.fieldname === "status").options).toEqual(["Audit Created", "Staff Assigned", "Audit Started", "Audit Closed"])
		expect(toFrappeFilters(audits, { start_date: ["2026-01-01", "2026-06-01"], status: "Staff Assigned" })).toEqual([
			["start_date", "between", ["2026-01-01", "2026-06-01"]],
			["status", "=", "Staff Assigned"],
		])
	})

	it("lists process audits newest first with Process, Department, Period, Status and Findings, live", () => {
		const audits = listConfigs["process-audits"]
		expect([audits.doctype, audits.live, audits.access]).toEqual(["EYP Process Audit", true, { doctype: "EYP Process Audit", ptype: "read" }])
		expect(audits.columns.map((column) => column.label)).toEqual(["Process", "Department", "Period", "Status", "Findings"])
		const period = audits.columns.find((column) => column.label === "Period")
		expect(formatCell(period, { from_date: "2026-11-01", to_date: "2026-11-30" })).toBe("Nov 2026")
		expect(formatCell(period, { from_date: "2026-11-01", to_date: "2026-11-15" })).toBe("01 Nov – 15 Nov 2026")
		expect(formatCell(period, { from_date: "2026-12-16", to_date: "2027-01-15" })).toBe("16 Dec 2026 – 15 Jan 2027")
		expect(audits.mobileFields).toBe(5)
		expect(audits.filters.map((filter) => filter.fieldname)).toEqual(["process", "department", "status"])
		expect(audits.rowRoute({ name: "PA-1" })).toEqual({ name: "process-audits-detail", params: { name: "PA-1" } })
	})

	it("lists asset verifications newest first with Title, Date, Status and Created On, live, behind the Fixed Assets tab", () => {
		const verifications = listConfigs["asset-verifications"]
		expect([verifications.doctype, verifications.live, verifications.access]).toEqual(["EYP Asset Verification", true, { policy: "components.auditTabs.fixedAssets" }])
		expect(verifications.columns.map((column) => column.label)).toEqual(["Title", "Date", "Status", "Created On"])
		expect(verifications.filters.find((filter) => filter.fieldname === "status").options).toEqual(["Open", "Closed"])
		expect(verifications.rowRoute({ name: "EYP-AV-2026-0001" })).toEqual({ name: "asset-verifications-detail", params: { name: "EYP-AV-2026-0001" } })
	})
})
