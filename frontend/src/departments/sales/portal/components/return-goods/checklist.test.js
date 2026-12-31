// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { checklistCurrency, checklistSignedAmount, checklistSnapshot } from "./checklist"

it("matches the legacy whole-rupee absolute display without changing the stored number", () => {
	expect(checklistCurrency(-1800)).toBe("₹1,800")
	expect(checklistCurrency(2000.5)).toBe("₹2,001")
	expect(checklistCurrency(null)).toBe("-")
	expect(checklistSignedAmount(-12.5)).toBe("(+) ₹13")
	expect(checklistSignedAmount(25)).toBe("(-) ₹25")
	expect(checklistSignedAmount(0)).toBe("-")
})

it("captures unsaved input and radio values, hides controls and preserves the live dialog", () => {
	vi.stubGlobal("getComputedStyle", () => ({ *[Symbol.iterator]() { yield "color" }, getPropertyValue: () => "rgb(0, 0, 0)" }))
	const node = document.createElement("div")
	node.innerHTML = '<textarea></textarea><input type="number" data-capture-format="signed"><input type="radio"><button>Remove row</button>'
	node.querySelector("textarea").value = "LOCAL-B077\nSecond line"
	node.querySelector("input").value = "-12.5"
	node.querySelector('[type="radio"]').checked = true
	const clone = checklistSnapshot(node)
	expect(clone.textContent).toContain("LOCAL-B077\nSecond line(+) ₹13●")
	expect(clone.querySelector("button,input,textarea")).toBeNull()
	expect(node.querySelector("button")).not.toBeNull()
	expect(node.querySelector("textarea").value).toContain("Second line")
	vi.unstubAllGlobals()
})
