// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getServerArgs, parseListQuery } from "@/components/list/query"
import { listConfigs } from "@/config/lists"
import { useBootStore } from "@/stores/boot"
import { getAdditionalInfo, getGrandTotals, getLetterHead, getReferenceRows, getTimestamps } from "./detail"
import { getEditorTotalBoxes, getHeaderErrors, getItemError, toAddedItem } from "./editor"
import { TYPE_BADGE_COLORS, getCommercialActions, getInvoiceActions, getOpenInvoiceUrl, getWorkflowActions, isCancelKeepingInvoice } from "./workflow"

const slips = listConfigs["packing-slips"]
const allow = (...keys) => (key) => keys.some((suffix) => key.endsWith(suffix))
const everything = () => true

describe("packing slip list", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("has the Fusion tabs, each on its own backend API and count twin", () => {
		expect(slips.tabs.map((tab) => tab.label)).toEqual([
			"Draft", "Packing Initiated", "Packing Completed", "Invoiced", "Dispatched", "Delivered", "All Packing Slip",
		])
		expect(slips.tabs.every((tab) => typeof tab.api === "function" && typeof tab.count === "function")).toBe(true)
		expect(slips.filterTitle).toBe("Filters")
		expect(slips.totals).toEqual([{ fieldname: "no_of_cartons", label: "Total Cartons", labelColumn: "set_warehouse" }])
		expect(slips.countUpperBound).toBe(501)
		expect(slips.rowAccent({})).toBe("#64748b")
	})

	it("sends Fusion filter names; Bill No and Deliver To are resolved on the server", () => {
		const state = parseListQuery(slips, { invoice_no: "SINV-9", deliver_to: "Dock", sales_partner: "P1,P2" }, { fixedTab: "all" })
		expect(getServerArgs(slips, state).filters).toEqual([
			["sales_partner", "in", ["P1", "P2"]],
			["deliver_to", "like", "%Dock%"],
			["invoice_no", "like", "%SINV-9%"],
		])
		expect(getServerArgs(slips, state)).toMatchObject({ order_by: "creation desc", start: 0, page_length: 200 })
	})

	it("selects rows only where Fusion offers bulk actions", () => {
		const boot = useBootStore()
		boot.policy = ["components.packingSlipCommercialActions.bulkInvoice"]
		expect(["draft", "packing_initiated", "packing_completed", "invoiced"].map(slips.selectable)).toEqual([false, false, true, false])
		boot.policy = ["components.packingSlipActions.bulkActions"]
		expect(["draft", "packing_initiated", "packing_completed", "invoiced", "all"].map(slips.selectable)).toEqual([false, true, true, true, false])
	})

	it("exports the Fusion XLSX columns", () => {
		expect(slips.export.columns.map((column) => column.label).slice(0, 11)).toEqual([
			"Packing Slip", "Date & Time", "Customer", "Sales Partner", "City", "Dispatched From", "No. of Cartons",
			"Bill Details", "Bill Status", "Status", "Transport",
		])
		expect(slips.export.title("packing_completed", "2026-10-06")).toBe("Packing_Slips_PackingCompleted_2026-10-06")
	})
})

describe("workflow buttons", () => {
	const actions = (status, can = everything, extra = {}) => getWorkflowActions({ status, ...extra }, can)

	it("follows the Fusion state table", () => {
		expect(actions("Draft")).toEqual(["edit", "editCarton", "initiate", "cancel"])
		expect(actions("Packing Initiated")).toEqual(["complete", "cancel"])
		expect(actions("Packing Completed")).toEqual(["edit", "editCarton", "requestInvoice", "changeDelivery", "cancel"])
		expect(actions("Invoiced", everything, { invoice_status: "Draft" })).toEqual(["cancel"])
		expect(actions("Invoiced", everything, { invoice_status: "Submitted" })).toEqual(["cancel"])
		expect(actions("Manifested")).toEqual(["cancel"])
		expect(actions("Dispatched")).toEqual(["updateLr", "deliver", "cancel"])
		expect(actions("Delivered")).toEqual(["updateLr", "updatePod", "cancel"])
		expect(actions("Delivered", everything, { proof_of_delivery_received: 1 })).toEqual(["updateLr", "cancel"])
		expect(actions("Cancelled")).toEqual([])
	})

	it("offers Cancel after invoicing only with forceCancel, keeping the invoice", () => {
		const salesUser = allow(".cancel")
		const systemManager = allow(".forceCancel")
		for (const status of ["Invoiced", "Manifested", "Dispatched", "Delivered"]) {
			expect(actions(status, salesUser)).toEqual([])
			expect(actions(status, systemManager)).toEqual(["cancel"])
			expect(actions(status, systemManager, { packing_slip_type: "Exchange" })).toEqual(["cancel"])
			expect(isCancelKeepingInvoice({ status })).toBe(true)
		}
		expect(actions("Invoiced", systemManager, { packing_slip_type: "Return" })).toEqual([])
		expect(actions("Invoiced", systemManager, { invoice_job_status: "Submitting" })).toEqual([])
		expect(actions("Generating", systemManager)).toEqual([])
		expect(actions("Cancelled", systemManager)).toEqual([])
		expect(actions("Packing Completed", systemManager)).toEqual([])
		expect(isCancelKeepingInvoice({ status: "Packing Completed" })).toBe(false)
	})

	it("shows each button only to its policy", () => {
		expect(actions("Draft", allow(".cancel"))).toEqual(["cancel"])
		expect(actions("Packing Initiated", allow(".complete"))).toEqual(["complete"])
		expect(actions("Packing Completed", allow(".requestInvoice"))).toEqual(["requestInvoice"])
	})

	it("offers invoice settlement and commercial actions by state", () => {
		const invoiced = { status: "Invoiced", invoice_no: "INV-1" }
		const external = { can: everything, isInternal: false }
		expect(getInvoiceActions({ ...invoiced, invoice_state: "Draft" }, { can: everything, isInternal: true })).toEqual(["submitInvoice", "openInvoice"])
		expect(getInvoiceActions({ ...invoiced, invoice_state: "Submitted" }, external)).toEqual(["cancelInvoice"])
		expect(getInvoiceActions({ ...invoiced, invoice_state: "Submitted", invoice_job_status: "Cancelling" }, external)).toEqual([])
		expect(getCommercialActions({ status: "Packing Completed" }, everything)).toEqual(["editPrices", "editDiscounts", "previewInvoice", "print"])
		expect(getCommercialActions({ status: "Draft" }, (key) => key.endsWith("editDiscounts"))).toEqual(["editDiscounts"])
		expect(getCommercialActions({ status: "Invoiced", invoice_no: "INV-1", can_view_invoice: true }, everything)).toEqual(["showInvoice", "print"])
		expect(getCommercialActions({ status: "Invoiced", invoice_no: "INV-1", can_view_invoice: false }, everything)).toEqual(["print"])
	})

	it("offers Cancel again, not Submit, after a failed invoice cancel (ASTRA #9)", () => {
		const failedCancel = { status: "Invoiced", invoice_no: "INV-1", invoice_status: "Failed", invoice_state: "Submitted", invoice_job_status: "Failed" }
		expect(getInvoiceActions(failedCancel, { can: everything, isInternal: false })).toEqual(["cancelInvoice"])
		expect(getCommercialActions({ status: "Cancelled", is_cancelled: true }, everything)).toEqual([])
	})
})

describe("detail sections", () => {
	const detail = {
		name: "PS-1",
		posting_date: "2026-10-06",
		posting_time: "10:05:00.12",
		orders: ["ORD-1"],
		transport: "ZZ Cargo",
		invoice_no: "INV-1",
		packing_completed_by: "ZZ Packer",
		lr_number: "LR-9",
		proof_of_delivery_received: 0,
		packing_initiated_at: "2026-10-06 10:10:00",
	}

	it("builds the Fusion print header rows as plain values", () => {
		const rows = getReferenceRows({ ...detail, order_sheet_nos: "7, 9" })
		expect(rows.map((row) => [row.label, row.value])).toEqual([
			["Packing Slip No", "PS-1"],
			["Date", "06-10-2026 10:05:00 AM"],
			["Order Sheet Nos", "7, 9"],
			["Transport", "ZZ Cargo"],
			["Bill No", "INV-1"],
		])
		expect(getReferenceRows({ ...detail, posting_time: "23:0:2.811791" })[1].value).toBe("06-10-2026 11:00:02 PM")
		const amended = getReferenceRows({ ...detail, name: "PS-1-2", amended_from: "PS-1-1", invoice_no: null, order_sheet_nos: "", transport: "" })
		expect(amended.map((row) => row.value)).toEqual(["PS-1-2", "06-10-2026 10:05:00 AM", "--", "--"])
	})

	it("lists additional information in Fusion order with POD always present", () => {
		const shown = getAdditionalInfo(detail).filter((entry) => entry.value)
		expect(shown.map((entry) => entry.label)).toEqual(["Packing Completed By", "LR Number", "POD Received"])
		const freight = getAdditionalInfo({ ...detail, freight_amount: 0 }).filter((entry) => entry.value != null && entry.value !== "")
		expect(freight.map((entry) => [entry.label, entry.value])).toContainEqual(["Freight Amount", 0])
		expect(shown.at(-1).value).toBe("No")
		expect(getTimestamps(detail).filter((entry) => entry.value).map((entry) => entry.label)).toEqual(["Packing Started"])
	})

	it("shows boxes, pieces only when present, and cartons always", () => {
		expect(getGrandTotals({ total_boxes: 12, total_pieces: 0, no_of_carton: 2 }).map((item) => item.label)).toEqual(["Boxes", "Cartons"])
		expect(getGrandTotals({ total_boxes: 0, total_pieces: 4, no_of_carton: 0 }).map((item) => item.label)).toEqual(["Pieces", "Cartons"])
	})
})

describe("packing slip editor", () => {
	it("checks the header fields in Fusion order with the inline messages", () => {
		const errors = getHeaderErrors({ address: "A", deliverTo: "", transport: "", priceList: "P", dispatchLocation: "", packingTeam: "T" })
		expect(errors).toEqual({
			deliverTo: "Delivery address details are required",
			transport: "Select a transport",
			dispatchLocation: "Select a dispatch location",
		})
	})

	it("validates quantities, multiplier and cartons with the Fusion toasts", () => {
		const item = { item_name: "Tee", qty: { S: 2, M: 0 }, multiplier: 2, carton: 1 }
		expect(getItemError([item])).toBeNull()
		expect(getItemError([{ ...item, qty: { S: 0 } }])).toEqual(["Invalid Quantity", "Enter a positive whole-number quantity for Tee."])
		expect(getItemError([{ ...item, qty: { S: 1.5 } }])[0]).toBe("Invalid Quantity")
		expect(getItemError([{ ...item, multiplier: 0 }])).toEqual(["Invalid Multiplier", "Enter a positive whole-number multiplier for Tee."])
		expect(getItemError([{ ...item, carton: -1 }])).toEqual(["Invalid Cartons", "Enter a valid carton quantity for Tee."])
		expect(getEditorTotalBoxes([item, { ...item, multiplier: 1 }])).toBe(6)
	})

	it("adds an available order line under its own key beside the slip's line", () => {
		const added = toAddedItem({ key: "ORD-1|0|P|Box", qty: { S: 3 }, carton: 4, split: true })
		expect([added._client_key, added._available_key, added.carton, added.split]).toEqual(["available-ORD-1|0|P|Box", "ORD-1|0|P|Box", 0, false])
	})
})

describe("return and exchange settlement", () => {
	const internal = { can: everything, isInternal: true }
	const packed = { status: "Packing Completed" }

	it("offers Generate Invoice to exchange and Customer Receipt return slips only", () => {
		expect(getInvoiceActions({ ...packed, packing_slip_type: "Ordinary" }, internal)).toEqual([])
		expect(getInvoiceActions({ ...packed, packing_slip_type: "Exchange" }, internal)).toEqual(["generateInvoice"])
		expect(getInvoiceActions({ ...packed, packing_slip_type: "Return", customer_receipt_type: "Customer Receipt" }, internal)).toEqual(["generateInvoice"])
		expect(getInvoiceActions({ ...packed, packing_slip_type: "Exchange", invoice_job_status: "Generating" }, internal)).toEqual([])
		expect(getInvoiceActions({ ...packed, packing_slip_type: "Exchange" }, { can: allow(".print"), isInternal: false })).toEqual([])
	})

	it("offers Generate Invoice by its own policy, not the settlement policy", () => {
		const exchange = { ...packed, packing_slip_type: "Exchange" }
		expect(getInvoiceActions(exchange, { can: allow(".generateInvoice"), isInternal: true })).toEqual(["generateInvoice"])
		expect(getInvoiceActions(exchange, { can: allow(".settlement"), isInternal: true })).toEqual([])
	})

	it("settles a Taxed Invoice return only by linking a Journal Entry", () => {
		const taxed = { ...packed, packing_slip_type: "Return", customer_receipt_type: "Taxed Invoice" }
		expect(getInvoiceActions(taxed, internal)).toEqual(["linkJournal"])
		expect(getInvoiceActions({ ...taxed, journal_entry: "JV-1", journal_entry_status: "Submitted", status: "Delivered" }, internal)).toEqual(["openInvoice", "cancelJournal"])
	})

	it("shows the Journal Entry strip by its state and opens the Journal Entry as Fusion did", () => {
		const drafted = { status: "Invoiced", packing_slip_type: "Return", journal_entry: "JV/1", journal_entry_status: "Draft" }
		expect(getInvoiceActions(drafted, internal)).toEqual(["openInvoice", "submitJournal", "cancelJournal"])
	})

	it("keeps the return's Journal Entry off its exchange slip", () => {
		const exchange = { ...packed, packing_slip_type: "Exchange", journal_entry: "JV-1", journal_entry_status: "Draft" }
		expect(getInvoiceActions(exchange, internal)).toEqual(["generateInvoice", "openInvoice"])
	})

	it("lets a delivered return cancel its submitted Credit Note", () => {
		const delivered = { status: "Delivered", invoice_no: "CN-1", invoice_state: "Submitted" }
		expect(getInvoiceActions({ ...delivered, packing_slip_type: "Return" }, internal)).toEqual(["cancelInvoice", "openInvoice"])
		expect(getInvoiceActions({ ...delivered, packing_slip_type: "Ordinary" }, internal)).toEqual(["openInvoice"])
	})

	it("keeps Edit, Edit Carton, Request Invoice, LR, Deliver and POD for ordinary slips", () => {
		expect(getWorkflowActions({ status: "Packing Completed", packing_slip_type: "Return" }, everything)).toEqual(["changeDelivery", "cancel"])
		expect(getWorkflowActions({ status: "Delivered", packing_slip_type: "Exchange" }, everything)).toEqual(["cancel"])
	})

	it("colours rows and badges by slip type", () => {
		expect(slips.rowAccent({ packing_slip_type: "Return" })).toBe("var(--ink-amber-3)")
		expect(slips.rowAccent({ packing_slip_type: "Exchange" })).toBe("var(--ink-blue-3)")
		expect(TYPE_BADGE_COLORS).toEqual({ Ordinary: "gray", Return: "orange", Exchange: "blue" })
	})

	it("keeps isolated letter head styles but drops scripts, handlers and unapproved stylesheets", () => {
		const html = '<style>body{display:none}</style><link rel="stylesheet" href="/x.css"><p onclick="x()">ZZ Head<script>x()</script></p>'
		expect(getLetterHead(html)).toBe("<style>body{display:none}</style><p>ZZ Head</p>")
		expect(getLetterHead(null)).toBe("")
	})
})

describe("Open Invoice", () => {
	it("opens the Sales Invoice, or a JE-settled return's Journal Entry, in this site's desk as Fusion did", () => {
		expect(getOpenInvoiceUrl({ invoice_no: "INV2627-05151" })).toBe("/desk/sales-invoice/INV2627-05151")
		expect(getOpenInvoiceUrl({ invoice_no: "", journal_entry: "JV-1" })).toBe("/desk/journal-entry/JV-1")
		const internal = { can: () => false, isInternal: true }
		expect(getInvoiceActions({ is_historical: 1, invoice_no: "INV-1" }, internal)).toEqual(["openInvoice"])
		expect(getInvoiceActions({ is_historical: 1, invoice_no: "INV-1" }, { ...internal, isInternal: false })).toEqual([])
	})
})
