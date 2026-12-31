import { describe, expect, it, vi } from "vitest"
import { snapshot } from "@/components/packing-slips/editor"
import tableSource from "./OrderProcessItemsTable.vue?raw"
import {
	calculateCartonAssignments,
	groupItemsByCustomer,
	groupItemsByOrder,
	loadPackingProducts,
	makePackingSlipRequest,
	matchesQuery,
	setDeliverTo,
	toAdditionalItems,
	validateForm,
	validatePackedQuantities,
} from "./process"

const sizeTypes = { T1: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }] }
const line = (values = {}) => ({ key: "SO-1|0|P|Box", order: "SO-1", customer: "C1", item_name: "Tee", size_type: "T1", qty: { S: 2, M: 1 }, multiplier: 1, carton: 0, split: false, rows: { S: "r1", M: "r2" }, ...values })
const form = (values = {}) => ({ customer: "C1", address: "A1", deliverTo: "1 Street", dispatchLocation: "W1", transport: "T", priceList: "P", packingTeam: "Team", standingInstructionsDisplay: false, instructionRead: false, ...values })

describe("order process grouping", () => {
	it("groups lines by customer and by order in first-appearance order", () => {
		const items = [line(), line({ key: "b", order: "SO-2" }), line({ key: "c", customer: "C2", customer_name: "Two" })]
		expect(groupItemsByCustomer(items).map((group) => [group.customer, group.items.length])).toEqual([["C1", 2], ["C2", 1]])
		expect(groupItemsByOrder(items).map((group) => group.order)).toEqual(["SO-1", "SO-2"])
	})

	it("matches search text anywhere in the line", () => {
		expect(matchesQuery(line({ comment: "Urgent pack" }), "urgent")).toBe(true)
		expect(matchesQuery(line(), "missing")).toBe(false)
	})
})

describe("finish validation", () => {
	it("follows the Fusion message order", () => {
		expect(validateForm(form(), [])).toBe("Add an item to the packing slip.")
		expect(validateForm(form({ standingInstructionsDisplay: true }), [line()])).toBe("Read and confirm the standing instructions.")
		expect(validateForm(form({ deliverTo: "" }), [line()])).toBe("Select a delivery address.")
		expect(validateForm(form({ dispatchLocation: "" }), [line()])).toBe("Select a dispatch location.")
		expect(validateForm(form({ transport: "" }), [line()])).toBe("Select a transport.")
		expect(validateForm(form({ priceList: "" }), [line()])).toBe("Select a price list.")
		expect(validateForm(form({ packingTeam: "" }), [line()])).toBe("Select a packing team.")
		expect(validateForm(form(), [line()])).toBeNull()
	})

	it("checks packed quantities, multiplier and cartons", () => {
		expect(validatePackedQuantities([line({ qty: { S: 1.5 } })])).toBe("Tee: S must be a non-negative whole number.")
		expect(validatePackedQuantities([line({ qty: { S: 0 } })])).toBe("Tee: enter at least one quantity.")
		expect(validatePackedQuantities([line({ multiplier: 0 })])).toBe("Tee: multiplier must be a positive whole number.")
		expect(validatePackedQuantities([line({ carton: -1 })])).toBe("Tee: cartons must be a non-negative whole number.")
	})
})

describe("carton assignment", () => {
	it("numbers cartons and splits evenly", () => {
		const items = [line({ carton: 2 }), line({ carton: 1 }), line({ split: true })]
		expect(calculateCartonAssignments(items)).toBeNull()
		expect(items.map((item) => item.carton_nos)).toEqual([[1, 2], [3], [1, 2, 3]])
	})

	it("returns the Fusion errors", () => {
		expect(calculateCartonAssignments([line({ carton: 4 })])).toBe("Tee: carton quantity cannot exceed packed boxes.")
		expect(calculateCartonAssignments([line({ carton: 0 }), line({ carton: 2 })])).toBe("Tee: enter one carton after an item sharing the previous carton.")
		expect(calculateCartonAssignments([line({ carton: 1 }), line({ split: true, qty: { S: 0 } })])).toBe("Tee: packed boxes are insufficient for an even carton split.")
		expect(calculateCartonAssignments([line({ carton: 0 }), line({ split: true })])).toBe("Tee: enter cartons on the other items before splitting evenly.")
	})
})

describe("request", () => {
	it("omits sizes absent from both the original line and its product cells", () => {
		const packed = line({ qty: { S: 1, M: 1, L: 9 } })
		const request = makePackingSlipRequest(form({ instructionRead: true }), [packed], { [packed.key]: { S: 2, M: 1 } })
		expect(request.items[0]).toMatchObject({ order: "SO-1", qty: { S: 1, M: 1 }, rows: { S: "r1", M: "r2" }, multiplier: 1 })
		expect(request).toMatchObject({ address: "A1", dispatch_location: "W1", instruction_acknowledged: 1, disable_carton: 0 })
		expect(request).toMatchObject({ schemes: [], transport_acknowledge: 0 })
		expect(request).not.toHaveProperty("finalized_discounts")
	})

	it("sends extra product sizes in the same carton group while retaining only pending order links", () => {
		const packed = line({ items: { S: "SKU-S", M: "SKU-M", L: "SKU-L" }, qty: { S: 1, M: 0, L: 3 }, multiplier: 2, carton: 2, split: true })
		const request = makePackingSlipRequest(form(), [packed], { [packed.key]: { S: 2, M: 1 } })
		expect(request.items).toHaveLength(1)
		expect(request.items[0]).toMatchObject({ order: "SO-1", is_additional: 0, qty: { S: 1, M: 0, L: 3 }, rows: { S: "r1", M: "r2" }, multiplier: 2, carton: 2, split: true })
		const { quantities } = snapshot([packed])
		expect(quantities[packed.key]).toEqual({ S: 1, M: 0 })
		expect(makePackingSlipRequest(form(), [packed], quantities).items[0].qty.L).toBe(3)
	})

	it("loads product cells once per product and selects the line's secondary attributes", async () => {
		const getProduct = vi.fn().mockResolvedValue({ product: "P", attribute_values: { Stage: ["Pack"], Colour: ["Red", "Blue"] }, variants: [
			{ label: "S", item_code: "red-s", attributes: { Colour: "Red", Stage: "Pack" } },
			{ label: "M", item_code: "red-m", attributes: { Colour: "Red", Stage: "Pack" } },
			{ label: "S", item_code: "blue-s", attributes: { Colour: "Blue", Stage: "Pack" } },
		] })
		const items = [line({ product: "P", attributes: { Colour: "Red" }, items: { S: "red-s" }, qty: { S: 2 } }), line({ product: "P", attributes: { Colour: "Blue" } })]
		await loadPackingProducts(items, getProduct)
		expect(getProduct).toHaveBeenCalledTimes(1)
		expect(items[0].items).toEqual({ S: "red-s", M: "red-m" })
		expect(items[1].items).toEqual({ S: "blue-s" })
		expect(items[0].qty).toEqual({ S: 2 })
	})

	it("keeps saved cells editable when the product lookup fails", async () => {
		const item = line({ product: "P", items: { S: "saved-s" } })
		await loadPackingProducts([item], vi.fn().mockRejectedValue(new Error("Unavailable")))
		expect(item.items).toEqual({ S: "saved-s" })
	})

	it("sends schemes, the transport acknowledgement, finalized discounts and a chosen series", () => {
		const rows = [{ discount_name: "Special Discount", per_carton: 10, source: "Freight" }]
		const request = makePackingSlipRequest(
			form({ schemes: ["Winter"], transportAcknowledge: true, finalizedDiscounts: rows, customNamingSeries: "HM-" }),
			[line()],
			{},
		)
		expect(request).toMatchObject({ schemes: [{ scheme: "Winter" }], transport_acknowledge: 1, finalized_discounts: rows, custom_naming_series: "HM-" })
	})

	it("turns editor lines into additional items with no order", () => {
		const [item] = toAdditionalItems([{ product: "P1", product_name: "Tee", size_type: "T1", qty: { S: 2 }, multiplier: 2 }], "C1", 5)
		expect(item).toMatchObject({ _client_key: "additional-5-0", order: "", is_additional: 1, item_name: "Tee", multiplier: 2, carton: 0 })
	})
})

describe("delivery address", () => {
	it("keeps the Deliver To of the address chosen last", async () => {
		const pending = {}
		const getDeliverTo = (address) => new Promise((resolve) => (pending[address] = resolve))
		const target = { address: "", deliverTo: "" }
		const first = setDeliverTo(target, "A", getDeliverTo)
		const second = setDeliverTo(target, "B", getDeliverTo)
		pending.B("2 B Street")
		await second
		pending.A("1 A Street")
		await first
		expect(target).toEqual({ address: "B", deliverTo: "2 B Street" })
	})
})

describe("Fusion OrderProcessItemsTable", () => {
	it("shows the order as plain text with its combo and opens no order dialog", () => {
		expect(tableSource).toContain('<span class="font-semibold">{{ item.order }}</span>')
		expect(tableSource).toContain("Combo: {{ item.combo }}")
		expect(tableSource).not.toContain("PackingSlipOrderDialog")
	})
})
