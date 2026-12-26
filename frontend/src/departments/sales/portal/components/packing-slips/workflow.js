import { INVOICE_JOB_STATES } from "./status"

const POLICY = "components.packingSlipWorkflowActions"
const COMMERCIAL = "components.packingSlipCommercialActions"
const EDITABLE = ["Draft", "Packing Initiated", "Packing Completed"]
/** A System Manager also cancels these; the stock comes back and the invoice stays unchanged. */
const FORCE_CANCEL_STATUSES = ["Invoiced", "Manifested", "Dispatched", "Delivered"]

/** True when Cancel keeps the slip's invoice (server `cancel_keeping_invoice`). */
export function isCancelKeepingInvoice(detail) {
	return FORCE_CANCEL_STATUSES.includes(detail.status)
}

/** Fusion PackingSlipWorkflowActions visibility, in button order. Migrated history is read-only. */
export function getWorkflowActions(detail, can) {
	if (detail.is_historical) return []
	const status = detail.status
	const ordinary = (detail.packing_slip_type ?? "Ordinary") === "Ordinary"
	const rules = {
		edit: ordinary && ["Draft", "Packing Completed"].includes(status) && can(`${POLICY}.edit`),
		editCarton: ordinary && ["Draft", "Packing Completed"].includes(status) && !detail.disable_carton_slip && can(`${POLICY}.editCarton`),
		initiate: status === "Draft" && can(`${POLICY}.initiate`),
		complete: status === "Packing Initiated" && can(`${POLICY}.complete`),
		requestInvoice: ordinary && status === "Packing Completed" && can(`${POLICY}.requestInvoice`),
		changeDelivery: status === "Packing Completed" && can(`${POLICY}.changeDelivery`),
		updateLr: ordinary && ["Dispatched", "Delivered"].includes(status) && can(`${POLICY}.updateLr`),
		deliver: ordinary && status === "Dispatched" && can(`${POLICY}.deliver`),
		updatePod: ordinary && status === "Delivered" && !detail.proof_of_delivery_received && can(`${POLICY}.updatePod`),
		cancel: (EDITABLE.includes(status) && can(`${POLICY}.cancel`)) || canCancelKeepingInvoice(detail, can),
	}
	return Object.keys(rules).filter((key) => rules[key])
}

function canCancelKeepingInvoice(detail, can) {
	const flow = detail.packing_slip_type ?? "Ordinary"
	const running = INVOICE_JOB_STATES.includes(detail.invoice_job_status)
	return isCancelKeepingInvoice(detail) && flow !== "Return" && !running && can(`${POLICY}.forceCancel`)
}

/** Fusion handleOpenInvoice: the Sales Invoice in this site's desk, or the Journal Entry of a JE-settled return. */
export function getOpenInvoiceUrl(detail) {
	if (detail.journal_entry && !detail.invoice_no) return `/desk/journal-entry/${encodeURIComponent(detail.journal_entry)}`
	return `/desk/sales-invoice/${encodeURIComponent(detail.invoice_no)}`
}

/** Fusion InvoiceActionBar and the Journal Entry strip, in button order. Migrated history only opens its invoice. */
export function getInvoiceActions(detail, { can, isInternal }) {
	const canOpen = isInternal && Boolean(detail.invoice_no || detail.journal_entry)
	if (detail.is_historical) return canOpen ? ["openInvoice"] : []
	const running = INVOICE_JOB_STATES.includes(detail.invoice_job_status)
	const canSettle = can(`${COMMERCIAL}.settlement`)
	const flow = detail.packing_slip_type ?? "Ordinary"
	const isTaxedReturn = flow === "Return" && detail.customer_receipt_type === "Taxed Invoice"
	const isUnsettled = detail.status === "Packing Completed" && !detail.invoice_no && !running
	/** A return's settled Credit Note delivers it, so it may still be cancelled from Delivered. */
	const settleStatuses = flow === "Return" ? ["Invoiced", "Delivered"] : ["Invoiced"]
	/** The invoice's own state decides, so a failed cancel offers Cancel again, not Submit (ASTRA #9). */
	const settle = Boolean(detail.invoice_no) && !running && canSettle
	/** The EYP Return Goods' Journal Entry settles its return slip only, never the exchange slip. */
	const journal = flow === "Return" ? detail.journal_entry : null
	const rules = {
		generateInvoice: flow !== "Ordinary" && isUnsettled && !journal && !isTaxedReturn && can(`${COMMERCIAL}.generateInvoice`),
		linkJournal: isTaxedReturn && isUnsettled && !journal && canSettle,
		submitInvoice: settle && detail.status === "Invoiced" && detail.invoice_state === "Draft",
		cancelInvoice: settle && settleStatuses.includes(detail.status) && detail.invoice_state === "Submitted",
		openInvoice: canOpen,
		submitJournal: Boolean(journal) && detail.journal_entry_status === "Draft" && canSettle,
		cancelJournal: Boolean(journal) && ["Draft", "Submitted"].includes(detail.journal_entry_status) && canSettle,
	}
	return Object.keys(rules).filter((key) => rules[key])
}

/** Fusion type badge and row accent: Ordinary neutral, Return warning, Exchange primary. */
export const TYPE_BADGE_COLORS = { Ordinary: "gray", Return: "orange", Exchange: "blue" }

/** Fusion PackingSlipCommercialActions buttons. Migrated history only shows and prints. */
export function getCommercialActions(detail, can) {
	const writable = !detail.is_historical
	const rules = {
		editPrices: writable && EDITABLE.includes(detail.status) && can(`${COMMERCIAL}.editPrices`),
		editDiscounts: writable && EDITABLE.includes(detail.status) && can(`${COMMERCIAL}.editDiscounts`),
		previewInvoice: writable && detail.status === "Packing Completed" && can(`${COMMERCIAL}.previewInvoice`),
		showInvoice: Boolean(detail.invoice_no && detail.can_view_invoice),
		print: !detail.is_cancelled && can(`${COMMERCIAL}.print`),
	}
	return Object.keys(rules).filter((key) => rules[key])
}

/** Fusion getPackingSlipPrintDecision: the server's `start_print` answers print (logged) or request a reprint. */
export const REPRINT_REASONS = [
	{ label: "Printer Issue", value: "Printer Issue" },
	{ label: "Packing Slip Misplaced", value: "Packing Slip Misplaced" },
	{ label: "Packing Slip Edited", value: "Packing Slip Edited" },
	{ label: "Other (mention in remarks)", value: "Other(Mention in Remarks)" },
]
export const OTHER_REASON = "Other(Mention in Remarks)"

/** Fusion requestReprint checks, in order; null when the request may be sent. */
export function getReprintError({ reason, remarks }) {
	if (!reason) return ["Required", "Select a reprint reason"]
	if (reason === OTHER_REASON && !String(remarks ?? "").trim()) return ["Required", "Enter reprint remarks"]
	return null
}
