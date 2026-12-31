// @vitest-environment jsdom
import { expect, it } from "vitest"
import { createPpoCapture } from "./ppo-capture"

it("captures all projection rows and treats item names as text", () => {
	const rows = Array.from({ length: 100 }, (_, index) => ({ item: `<item-${index}>`, qty: index }))
	const node = createPpoCapture({ columns: [
		{ fieldname: "item", label: "Item", type: "text" },
		{ fieldname: "qty", label: "Boxes", type: "float" },
	] }, rows, "<img onerror=alert(1)>")
	expect(node.querySelectorAll("tr")).toHaveLength(101)
	expect(node.textContent).toContain("<item-99>")
	expect(node.querySelector("img")).toBeNull()
	expect(node.querySelector("td").textContent).toBe("<item-0>")
})

it("includes PPO status and quantity totals before the projection", () => {
	const node = createPpoCapture({
		columns: [],
		chart: { ppos: [{ ppo: "PPO-1", ppo_status: "Started", lot_link_status: "Linked", linked_lots: "LOT-1", lot_stages: "LOT-1 - Packing", projected: 1900, achieved: 0, pending: 1900 }] },
	}, [], "Item")
	expect([...node.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual([
		"PPO-1", "Started", "Linked", "LOT-1", "LOT-1 - Packing", "1,900", "0", "1,900",
	])
})

it("keeps size columns whose labels are supplied as stacked header lines", () => {
	const node = createPpoCapture({ columns: [
		{ fieldname: "size1", label: "", type: "float", lines: ["40 cm"] },
		{ fieldname: "size2", label: "", type: "float", lines: [""] },
	] }, [{ size1: 678, size2: null }], "Item")
	expect(node.querySelector("th").textContent).toBe("40 cm")
	expect(node.querySelector("td").textContent).toBe("678")
	expect(node.querySelectorAll("th")).toHaveLength(2)
})
