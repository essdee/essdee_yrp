import { describe, expect, it } from "vitest"
import { getDayCards, getGroupedBars, getTeamBars, sumRows } from "./dashboard"

describe("getDayCards", () => {
	it("gives the last day's figures and their change since the day before", () => {
		const cards = getDayCards([
			{ date: "2026-11-24", incoming: 5, failed: 4 },
			{ date: "2026-11-25", incoming: 8, failed: 0 },
		])
		expect(cards.find((card) => card.key === "incoming")).toMatchObject({ value: 8, delta: 3 })
		expect(cards.find((card) => card.key === "failed")).toMatchObject({ value: 0, delta: -4, action: true })
		expect(cards.find((card) => card.key === "replies")).toMatchObject({ value: 0, delta: 0 })
	})

	it("gives no change without a day before", () => {
		expect(getDayCards([{ date: "2026-11-25", incoming: 2 }])[1]).toMatchObject({ value: 2, delta: null })
	})
})

describe("sumRows", () => {
	it("adds each figure over the business types", () => {
		expect(sumRows([{ unread: 2, chats: 1 }, { unread: 3 }], ["unread", "chats"])).toEqual({ unread: 5, chats: 1 })
	})
})

describe("getGroupedBars", () => {
	it("scales every bar to a rounded axis top", () => {
		const series = [{ key: "incoming" }, { key: "replies" }]
		const chart = getGroupedBars([{ date: "2026-11-25", incoming: 8, replies: 4 }], series)
		expect(chart.ticks).toEqual([8, 6, 4, 2, 0])
		expect(chart.days[0].bars.map((bar) => bar.height)).toEqual([100, 50])
	})

	it("keeps an axis for days without messages", () => {
		const chart = getGroupedBars([{ date: "2026-11-25" }], [{ key: "incoming" }])
		expect(chart.ticks).toEqual([1, 0])
		expect(chart.days[0].bars[0].height).toBe(0)
	})
})

describe("getTeamBars", () => {
	it("sorts members by replies and sizes bars against the most replies", () => {
		const rows = getTeamBars([
			{ user: "a", full_name: "A", replies: 2, open_tickets: 5 },
			{ user: "b", full_name: "B", replies: 8, open_tickets: 0 },
			{ user: "c", full_name: "C", replies: 0, open_tickets: 1 },
		])
		expect(rows.map((row) => [row.user, row.width])).toEqual([["b", 100], ["a", 25], ["c", 0]])
	})
})
