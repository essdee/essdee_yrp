// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { vStickyColumns } from "./sticky-columns"

afterEach(() => vi.unstubAllGlobals())

it("keeps frozen columns adjacent when a table stretches and when the viewport changes", () => {
	let resize
	const disconnect = vi.fn()
	vi.stubGlobal("ResizeObserver", class {
		constructor(callback) { resize = callback }
		observe() {}
		disconnect = disconnect
	})
	const table = document.createElement("table")
	table.innerHTML = '<thead><tr><th style="width:44px">S.No</th><th>Item</th></tr></thead>'
	let actualWidth = 57.09375
	table.querySelector("th").getBoundingClientRect = () => ({ width: actualWidth })
	vStickyColumns.mounted(table)
	expect(table.style.getPropertyValue("--sticky-first-width")).toBe("57.09375px")
	actualWidth = 74.6875
	resize([{ borderBoxSize: [{ inlineSize: 74.6875 }] }])
	expect(table.style.getPropertyValue("--sticky-first-width")).toBe("74.6875px")
	// A scaled dialog must still use the unscaled column width for CSS left.
	actualWidth = 47.28
	resize([{ borderBoxSize: [{ inlineSize: 48 }] }])
	expect(table.style.getPropertyValue("--sticky-first-width")).toBe("48px")
	vStickyColumns.beforeUnmount(table)
	expect(disconnect).toHaveBeenCalledOnce()
})
