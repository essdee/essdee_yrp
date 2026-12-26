import { describe, expect, it } from "vitest"
import { getInventoryReportFilename, getInventoryReportUrl } from "@/api/audit"
import { formatChange, formatCurrentLevel, formatCurrentLevelShort, formatElapsed, getPercentBand, getRecorderFormat, toQuestionsPayload } from "./audit"

describe("audit helpers", () => {
	it("bands a level % as the department: 100, 75+, 50+, below 50, not audited", () => {
		expect([100, 80, 79, 60, 59, 0, null, undefined].map(getPercentBand)).toEqual(["green", "green", "orange", "orange", "red", "red", "nil", "nil"])
	})

	it("formats change, current level and recording time", () => {
		expect([formatChange(5), formatChange(-3), formatChange(0), formatChange(null)]).toEqual(["▲ +5%", "▼ -3%", "no change", "–"])
		expect([formatCurrentLevelShort(3), formatCurrentLevelShort(null)]).toEqual(["L3", "All"])
		expect([formatCurrentLevel(3), formatCurrentLevel(null)]).toEqual(["L3", "All levels completed"])
		expect(formatElapsed(75.4)).toBe("1:15")
	})

	it("picks a recorder format the browser has", () => {
		expect(getRecorderFormat((type) => type === "audio/mp4")).toEqual({ mimeType: "audio/mp4", extension: "m4a" })
		expect(getRecorderFormat(() => true).extension).toBe("webm")
		expect(getRecorderFormat(null)).toEqual({ mimeType: "", extension: "webm" })
	})

	it("builds the questions payload in order with 0/1 flags", () => {
		expect(toQuestionsPayload([{ name: "", code: " 3.2b ", question: " Q ", description: null, steps: "1. Count\n", proof_mandatory: true, is_active: false }])).toEqual([
			{ name: null, code: "3.2b", question: "Q", description: "", steps: "1. Count", complete_means: "", partial_means: "", not_done_means: "", proof_mandatory: 1, is_active: 0 },
		])
	})

	it("points the report download at the partner PDF endpoint, one location or all", () => {
		expect(getInventoryReportUrl("IA-2026-11", "SUP 1")).toBe("/api/method/essdee_yrp_partner.api.audit.get_inventory_report_pdf?name=IA-2026-11&supplier=SUP+1")
		expect(getInventoryReportUrl("IA-2026-11")).toBe("/api/method/essdee_yrp_partner.api.audit.get_inventory_report_pdf?name=IA-2026-11")
		expect(getInventoryReportFilename("November 2026", "Unit A/B")).toBe("Physical Stock Verification November 2026 Unit A-B.pdf")
		expect(getInventoryReportFilename("November 2026")).toBe("Physical Stock Verification November 2026 All Locations.pdf")
	})
})
