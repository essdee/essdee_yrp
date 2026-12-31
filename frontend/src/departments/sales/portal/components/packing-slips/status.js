import { PACKING_SLIP_BILL_STATUS, PACKING_SLIP_STATUS, statusColors } from "@/config/status"

/** Fusion workflowStyleMap and list invoiceStyleMap as indicator colours. */
export const PACKING_SLIP_STATUS_COLORS = statusColors[PACKING_SLIP_STATUS]
export const INVOICE_STATUS_COLORS = statusColors[PACKING_SLIP_BILL_STATUS]

/** Fusion detail getInvoiceVariant. */
export const INVOICE_BADGE_COLORS = {
	"Not Invoiced": "gray",
	Generating: "orange",
	Submitting: "orange",
	Cancelling: "orange",
	Draft: "orange",
	Submitted: "green",
	Cancelled: "red",
	Failed: "red",
}

export const INVOICE_JOB_STATES = ["Generating", "Submitting", "Cancelling"]
