import { describe, expect, it } from "vitest"
import { attendanceColumns, attendanceTime, buildCalendar, workingHours } from "./attendance"

describe("attendance report layout", () => {
	it("pins identities and dates individually with non-overlapping offsets", () => {
		const columns = attendanceColumns(["2026-08-01", "2026-08-02"], new Set(["name", "2026-08-02"]))
		expect(columns.slice(0, 2).map((c) => [c.key, c.left])).toEqual([["name", 0], ["2026-08-02", 176]])
		expect(columns.find((c) => c.key === "hrms_id").pinned).toBe(false)
		expect(columns.at(-1).key).toBe("total_present")
	})
	it("matches legacy minute precision, clock labels and non-positive intervals", () => {
		expect(workingHours({ check_in: "2026-08-01 21:00:00", check_out: "2026-08-02 05:30:00" })).toBe("")
		expect(workingHours({ check_in: "2026-08-01 21:00:00" })).toBe("")
		expect(workingHours({ check_in: "2026-10-01 12:18:59", check_out: "2026-10-01 20:25:01" })).toBe("8h 7m")
		expect(workingHours({ check_in: "09:00:59", check_out: "17:00:01" })).toBe("8h")
		expect(attendanceTime("2026-10-01 20:25:01")).toBe("8:25 PM")
		expect(attendanceTime("00:05:00")).toBe("12:05 AM")
	})
	it("lays the range on whole Monday weeks with present, absent and future days", () => {
		const attendance = { "2026-10-01": { check_in: "2026-10-01 09:00:00", status: "Closed" }, "2026-10-02": { check_in: "2026-10-02 09:00:00", status: "NA" } }
		const cells = buildCalendar("2026-10-01", "2026-10-05", attendance, { "2026-10-01": 4 }, "2026-10-04")
		expect(cells).toHaveLength(14)
		expect(cells[0]).toMatchObject({ date: "2026-09-28", outOfRange: true, month: "Sep" })
		expect(cells[3]).toMatchObject({ date: "2026-10-01", status: "present", boxes: 4, month: "Oct" })
		expect(cells[4].status).toBe("absent")
		expect(cells[6]).toMatchObject({ status: "absent", isToday: true })
		expect(cells[7].status).toBe("future")
		expect(cells.at(-1)).toMatchObject({ date: "2026-10-11", outOfRange: true })
	})
})
