import { describe, expect, it } from "vitest"
import { createLatest, getMessageLabel, getMessageTone, getPointBars, getPointCardText, getStatusColor, sortRows } from "./agent"

describe("agent points and chat", () => {
	it("scales two bars a day to the largest value", () => {
		const chart = getPointBars({ labels: ["2026-10-01", "2026-10-02"], series: [{ name: "Received", values: [8, 2] }, { name: "Shared", values: [0, 4] }] })
		expect(chart.ticks).toEqual([8, 6, 4, 2, 0])
		expect(chart.bars[0]).toEqual({ date: "2026-10-01", values: [8, 0], heights: [100, 0] })
		expect(chart.bars[1].heights).toEqual([25, 50])
		expect(chart.names).toEqual(["Received", "Shared"])
	})

	it("shows point totals with two decimals and the request count whole", () => {
		expect(getPointCardText({ value: 0, precision: 2 })).toBe("0.00")
		expect(getPointCardText({ value: 994720, precision: 2 })).toBe("9,94,720.00")
		expect(getPointCardText({ value: 3, precision: 0 })).toBe("3")
	})

	it("labels messages as Fusion", () => {
		expect(getMessageLabel({ message_type: "Chat", chat_message: "Hi" })).toBe("Hi")
		expect(getMessageLabel({ message_type: "Points Share", from: "Customer", points: 5 })).toBe("Shared 5 points")
		expect(getMessageLabel({ message_type: "Points Share", from: "YRP Retailer", points: 5 })).toBe("Received 5 points")
		expect(getMessageLabel({ message_type: "Points Request", points: 3 })).toBe("Requested 3 points")
		expect(getMessageLabel({ message_type: "NOC" })).toBe("NOC requested")
		expect(getMessageLabel({})).toBe("Activity")
	})

	it("colours requests by status and customer chat in the accent", () => {
		expect(getMessageTone({ message_type: "Chat", from: "Customer" })).toContain("bg-accent")
		expect(getMessageTone({ message_type: "Points Request", points_status: "Rejected" })).toContain("text-ink-red-4")
		expect(getMessageTone({ message_type: "Points Request", points_status: "Pending" })).toContain("amber")
		expect([getStatusColor("Accepted"), getStatusColor("Rejected"), getStatusColor("Pending")]).toEqual(["green", "red", "orange"])
	})

	it("sorts numbers and text both ways", () => {
		const rows = [{ points: 2, name: "b" }, { points: 10, name: "a" }]
		expect(sortRows(rows, { fieldname: "points", order: "desc" }).map((row) => row.points)).toEqual([10, 2])
		expect(sortRows(rows, { fieldname: "name", order: "asc" }).map((row) => row.name)).toEqual(["a", "b"])
		expect(sortRows(rows, null)).toBe(rows)
	})

	it("keeps only the latest of overlapping loads", () => {
		const latest = createLatest()
		const first = latest.next()
		const second = latest.next()
		expect([latest.isLatest(first), latest.isLatest(second)]).toEqual([false, true])
	})
})
