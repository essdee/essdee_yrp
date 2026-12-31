import { describe, expect, it } from "vitest"
import { clampPage, getPageCount, getRangeText } from "./pagination"

describe("pagination", () => {
	it("counts pages, at least one", () => {
		expect(getPageCount(2090, 50)).toBe(42)
		expect(getPageCount(0, 50)).toBe(1)
		expect(getPageCount(null, 50)).toBe(1)
	})

	it("keeps paging past an approximate total while pages come back full", () => {
		expect(getPageCount(1000, 200, { isApproximate: true, page: 5, shown: 200 })).toBe(6)
		expect(getPageCount(1000, 200, { isApproximate: true, page: 7, shown: 200 })).toBe(8)
		expect(getPageCount(1000, 200, { isApproximate: true, page: 7, shown: 40 })).toBe(7)
		expect(getPageCount(1000, 200, { isApproximate: false, page: 5, shown: 200 })).toBe(5)
	})

	it("shows the Fusion range text without thousands separators", () => {
		expect(getRangeText({ page: 1, pageLength: 50, shown: 50, total: 2090 })).toBe("1-50 of 2090")
		expect(getRangeText({ page: 42, pageLength: 50, shown: 40, total: 2090 })).toBe("2051-2090 of 2090")
		expect(getRangeText({ page: 1, pageLength: 50, shown: 0, total: 0 })).toBe("0-0 of 0")
		expect(getRangeText({ page: 1, pageLength: 500, shown: 500, total: 1000, isApproximate: true })).toBe("1-500 of 1000+")
		expect(getRangeText({ page: 2, pageLength: 20, shown: 20, total: null })).toBe("21-40")
	})

	it("clamps a typed page into range", () => {
		expect(clampPage("7", 42)).toBe(7)
		expect(clampPage("99", 42)).toBe(42)
		expect(clampPage("0", 42)).toBe(1)
		expect(clampPage("x", 42)).toBe(1)
	})

	it("bounds the packing paginator display by its capped count without changing the actual page", () => {
		const page = { page: 44, pageLength: 200, shown: 193, total: 500, isApproximate: true, countBounded: true }
		expect(getPageCount(page.total, page.pageLength, page)).toBe(3)
		expect(getRangeText(page)).toBe("500-500 of 500+")
		expect(getRangeText({ ...page, total: 8793, isApproximate: false })).toBe("8601-8793 of 8793")
	})
})
