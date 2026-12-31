import { describe, expect, it } from "vitest"
import dialogSource from "./OrderDetailDialog.vue?raw"
import editorSource from "@/pages/orders/OrderEditorPage.vue?raw"
import { canActOnDraft, canCloseLines, canPicklist, getEditActions, getOrderFields, getOrderInfo, hasOriginal } from "./order"

const doc = {
	name: "YRP-SO-2026-00001",
	docstatus: 0,
	status: "Draft",
	essdee_status: "Draft",
	customer: "C-1",
	customer_name: "Ravi Traders",
	transaction_date: "2026-10-06",
	order_type: "Primary",
	selling_price_list: "Standard Selling",
	sales_person: "Anu",
	company: "Essdee",
	per_delivered: 0,
	transport: "KPN",
}

describe("order detail model", () => {
	it("lists the eight legacy header cells", () => {
		const fields = getOrderFields(doc, { groups: [{ uom: "Box" }] })
		expect(fields.map((field) => field.label)).toEqual(["Order", "Status", "Customer", "Order Date", "Order Type", "Price List", "Transport", "UOM"])
		expect(fields[1]).toMatchObject({ type: "status", color: "orange" })
		expect(fields[2]).toMatchObject({ type: "customer", value: "C-1", customerLabel: "Ravi Traders" })
		expect(fields.at(-1).value).toBe("Box")
		expect(getOrderFields(doc, { groups: [{ uom: "Box" }, { uom: "Piece" }] }).at(-1).value).toBe("Mixed")
		// The portal shows the stored Essdee Status, never the native YRP status.
		expect(getOrderFields({ ...doc, status: "To Deliver", essdee_status: "Partial" }, { groups: [] })[1]).toMatchObject({ value: "Partial", color: "blue" })
		expect(fields[6].value).toBe("KPN")
		const cancelled = getOrderFields({ ...doc, docstatus: 2, status: "Cancelled", essdee_status: "Cancelled" }, { groups: [] })
		expect(cancelled[1]).toEqual({ label: "Status", type: "status", value: "Cancelled", color: "gray" })
	})

	it("keeps the legacy additional information entries that have a YRP source, sheet no. even when 0", () => {
		expect(getOrderInfo(doc).map((entry) => entry.label)).toEqual([
			"Order Sheet No.",
			"Retail Order",
			"Retail Order Summary",
			"Combo Order",
			"Combo",
			"Agent Projection",
			"Sales Person",
			"Alternate Transport",
			"Commitment Level",
			"Commitment Date",
			"Commitment Amount",
		])
		expect(getOrderInfo(doc)[0].value).toBe("0")
		const commitment = getOrderInfo({ ...doc, commitment_level_label: "L3", commitment_date: "2026-10-20", commitment_amount: 5000 })
		expect(commitment.slice(-3).map((entry) => entry.value)).toEqual(["L3", "20-10-2026", 5000])
	})

	it("shows the Sales Person by name, else by id", () => {
		const info = (values) => getOrderInfo({ ...doc, ...values }).find((entry) => entry.label === "Sales Person").value
		expect(info({ sales_person: "SP-1", sales_person_name: "Amit Kumar" })).toBe("Amit Kumar")
		expect(info({ sales_person: "SP-1", sales_person_name: null })).toBe("SP-1")
	})

	it("shows the combo, agent projection and legacy alternate transport as Fusion did", () => {
		const legacy = { ...doc, transport: null, transport_1: "Old lorry", is_combo_order: 1, combo: "Retailer Combo 1", agent_projection: "P1" }
		const info = Object.fromEntries(getOrderInfo(legacy).map((entry) => [entry.label, entry.value]))
		expect(info).toMatchObject({ "Combo Order": "Yes", Combo: "Retailer Combo 1", "Agent Projection": "P1", "Alternate Transport": "Old lorry" })
		expect(getOrderInfo(doc)[3].value).toBe("No")
		expect(getOrderFields(legacy, { groups: [] })[6].value).toBe("Old lorry")
		expect(getOrderFields({ ...legacy, transport: "KPN" }, { groups: [] })[6].value).toBe("KPN")
	})

	it("renders the combo row and the read-only delivery fields in the editor", () => {
		expect(editorSource).toMatch(/v-model="form.is_combo_order" type="checkbox"[^>]*:disabled="!canEditItems"/)
		expect(editorSource).toMatch(/v-if="form.is_combo_order"[\s\S]*?label="Combo"[\s\S]*?:search="api.searchOrderCombos"/)
		expect(editorSource).toContain('toast.error("Combo load failed", error?.message || "Unable to load combo items.")')
		expect(editorSource).toMatch(/v-if="form.agent_projection"[^>]*label="Agent Projection" disabled/)
		expect(editorSource).toMatch(/v-if="!canEdit && !form.transport && form.transport_1"[^>]*label="Transport 1" rows="2" disabled/)
		expect(editorSource).toContain(':allowed-items="comboItems"')
	})

	it("offers Proceed Order and Close Order on drafts the server lets the user approve, behind each policy", () => {
		const draft = { ...doc, can_approve_draft: true }
		const only = (key) => (asked) => asked === key
		expect(canActOnDraft(draft, "components.orderActions.approveDraft", only("components.orderActions.approveDraft"))).toBe(true)
		expect(canActOnDraft(draft, "components.orderActions.closeDraft", only("components.orderActions.approveDraft"))).toBe(false)
		expect(canActOnDraft({ ...draft, can_approve_draft: false }, "components.orderActions.approveDraft", () => true)).toBe(false)
		expect(canActOnDraft({ ...draft, docstatus: 1 }, "components.orderActions.approveDraft", () => true)).toBe(false)
		expect([hasOriginal(doc), hasOriginal({ docstatus: 0, grid: { groups: [{}] } }), hasOriginal({ docstatus: 2, grid: { groups: [] } })]).toEqual([false, false, false])
	})

	it.each([1, 2])("shows original items for nonempty orders with docstatus %s", (docstatus) => {
		expect(hasOriginal({ docstatus, grid: { groups: [{}] } })).toBe(true)
	})

	it("offers Edit Order to editors and Edit Comment only to comment-only roles on open orders", () => {
		const roles = (keys) => (key) => keys.includes(key)
		const open = { ...doc, docstatus: 1, status: "To Deliver", is_open: true }
		expect(getEditActions(open, roles(["components.orderActions.edit", "components.orderActions.editComment"]))).toEqual({ edit: true, comment: false })
		expect(getEditActions(open, roles(["components.orderActions.editComment"]))).toEqual({ edit: false, comment: true })
		expect(getEditActions({ ...open, is_open: false }, roles(["components.orderActions.edit"]))).toEqual({ edit: false, comment: false })
	})
})

describe("canPicklist", () => {
	const allow = () => true
	it("needs a submitted open order with pending lines and the picklist policy", () => {
		const doc = { docstatus: 1, status: "To Deliver", is_open: true }
		expect(canPicklist(doc, [{ key: "a" }], allow)).toBe(true)
		expect(canPicklist({ ...doc, docstatus: 0 }, [{ key: "a" }], allow)).toBe(false)
		expect(canPicklist({ ...doc, is_open: false }, [{ key: "a" }], allow)).toBe(false)
		expect(canPicklist(doc, [], allow)).toBe(false)
		expect(canPicklist(doc, [{ key: "a" }], () => false)).toBe(false)
	})
})

describe("canCloseLines", () => {
	it("needs a submitted open order with pending lines and the close-lines policy", () => {
		const doc = { docstatus: 1, status: "Partially Delivered", is_open: true }
		const only = (key) => (asked) => asked === key
		expect(canCloseLines(doc, [{ key: "a" }], only("components.orderActions.closeLines"))).toBe(true)
		expect(canCloseLines(doc, [{ key: "a" }], only("components.orderActions.picklist"))).toBe(false)
		expect(canCloseLines({ ...doc, is_open: false }, [{ key: "a" }], () => true)).toBe(false)
		expect(canCloseLines(doc, [], () => true)).toBe(false)
	})
})

describe("order screens follow Fusion and the portal rules", () => {
	it("keeps Fusion's footer order and shows the cancel log only with cancelled lines", () => {
		const footer = dialogSource.slice(dialogSource.indexOf("<template #footer>"))
		const labels = ["Close Selected Items", "Make Picklist", "Edit Order", "Edit Comment", "Proceed Order", "Close Order", "View Cancel Log"]
		const positions = labels.map((label) => footer.indexOf(label))
		expect(positions.every((position, index) => position > (positions[index - 1] ?? -1))).toBe(true)
		expect(dialogSource).toMatch(/v-if="isLoadedFor\(name\) && hasCancelled"[^>]*>View Cancel Log/)
		expect(dialogSource).toContain('title="Cancelled Item Details"')
	})

	it("approves a draft straight from Proceed Order, with no extra confirm dialog, and with Fusion's words", () => {
		expect(dialogSource).toMatch(/<Button[^>]*:loading="isSubmitting"[^>]*@click="approveDraft"[^>]*>\s*Proceed Order/)
		expect(dialogSource).not.toContain("isConfirming")
		expect(dialogSource).toContain('toast.success("Order approved", "The draft order was moved to Fresh.")')
	})

	it("closes a draft only with a reason, in Fusion's Close Draft Order dialog", () => {
		expect(dialogSource).toContain('title="Close Draft Order"')
		expect(dialogSource).toContain("Enter the reason for closing this draft order. This action cannot be undone.")
		expect(dialogSource).toContain('toast.warn("Reason required", "Enter a reason before closing this draft.")')
		expect(dialogSource).toContain('toast.success("Order closed", "The draft order was closed.")')
		expect(dialogSource).toMatch(/variant="danger"[^>]*@click="closeDraft">Confirm Close/)
	})

	it("shows the activity card to the users the timeline API serves", () => {
		expect(dialogSource).toContain("const showActivity = computed(() => boot.isInternal)")
	})

	it("shows the editor's customer through the customer tooltip", () => {
		expect(editorSource).toMatch(/#subtitle>[\s\S]*<CustomerName [\s\S]*<\/template>/)
	})
})

it("displays each section's ratio and multiplier with the full total", async () => {
	const { orderSection } = await import("./order")
	const grid = { groups: [{ qty: { S: 6, L: 3 }, base_qty: { S: 2, L: 1 }, multiplier: 3, pending: { S: 4, L: 2 }, pending_base: { S: 2, L: 1 }, pending_multiplier: 2 }] }
	expect(orderSection(grid, "original").groups[0]).toMatchObject({ qty: { S: 2, L: 1 }, multiplier: 3, full_total: 9 })
	expect(orderSection(grid, "pending").groups[0]).toMatchObject({ qty: { S: 2, L: 1 }, multiplier: 2, full_total: 6 })
	expect(orderSection(grid, "cancelled").groups).toEqual([])
})
