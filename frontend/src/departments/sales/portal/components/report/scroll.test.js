import { describe, expect, it } from "vitest"
import { getRowWindow, getScrollModel, getScrollTop, MAX_SCROLL_HEIGHT } from "./scroll"

describe("scaled scrolling", () => {
	it("keeps small reports at their real height", () => {
		const model = getScrollModel({ rowCount: 100, rowHeight: 44, viewportHeight: 600 })
		expect(model).toEqual({ realHeight: 4400, height: 4400, ratio: 1 })
		expect(getRowWindow({ scrollTop: 440, viewportHeight: 600, rowCount: 100, rowHeight: 44, model, overscan: 0 })).toEqual({ start: 10, end: 24, offset: 440 })
	})

	it("fits a million rows under the browser height limit and still reaches the last row", () => {
		const viewportHeight = 600
		const model = getScrollModel({ rowCount: 1_000_000, rowHeight: 44, viewportHeight })
		expect(model.height).toBe(MAX_SCROLL_HEIGHT)
		expect(model.height).toBeLessThan(17_800_000)
		const bottom = getRowWindow({ scrollTop: model.height - viewportHeight, viewportHeight, rowCount: 1_000_000, rowHeight: 44, model, overscan: 0 })
		expect(bottom.end).toBe(1_000_000)
		expect(bottom.offset + (bottom.end - bottom.start) * 44).toBeCloseTo(model.height, 0)
		const middle = getRowWindow({ scrollTop: getScrollTop(500_000, 44, model), viewportHeight, rowCount: 1_000_000, rowHeight: 44, model, overscan: 0 })
		expect(middle.start).toBe(500_000)
		expect(middle.offset).toBeCloseTo(getScrollTop(500_000, 44, model), 3)
	})

	it("keeps rows inside the scroll area when the row count shrinks below the scroll position", () => {
		const model = getScrollModel({ rowCount: 100, rowHeight: 44, viewportHeight: 600 })
		const window = getRowWindow({ scrollTop: 440_000, viewportHeight: 600, rowCount: 100, rowHeight: 44, model, overscan: 0 })
		expect(window.end).toBe(100)
		expect(window.offset + (window.end - window.start) * 44).toBeLessThanOrEqual(model.height)
	})
})
