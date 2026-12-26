import { describe, expect, it } from "vitest"
import { monthStart, shiftToday } from "./dates"

describe("report dates", () => {
	it("keeps the day, or the target month's last day when it is shorter (desk add_months)", () => {
		expect(shiftToday({ months: -1 }, new Date(2026, 2, 31))).toBe("2026-02-28")
		expect(shiftToday({ months: -1 }, new Date(2026, 9, 8))).toBe("2026-09-08")
		expect(shiftToday({ months: -1 }, new Date(2026, 0, 15))).toBe("2025-12-15")
		expect(shiftToday({ years: -1 }, new Date(2028, 1, 29))).toBe("2027-02-28")
	})

	it("shifts days across month ends", () => {
		expect(shiftToday({ days: -7 }, new Date(2026, 2, 3))).toBe("2026-02-24")
		expect(shiftToday({ days: 1 }, new Date(2026, 11, 31))).toBe("2027-01-01")
		expect(monthStart(new Date(2026, 9, 8))).toBe("2026-10-01")
	})
})
