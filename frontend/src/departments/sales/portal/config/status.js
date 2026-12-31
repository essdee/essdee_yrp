const SUBMITTED_INVOICE_STATUSES = [
	"Submitted",
	"Paid",
	"Partly Paid",
	"Unpaid",
	"Overdue",
	"Unpaid and Discounted",
	"Partly Paid and Discounted",
	"Overdue and Discounted",
]

/** Pseudo-doctype key for the Delivery Note billing state derived from `per_billed`. */
export const BILL_STATUS = "Bill Status"
/** Pseudo-doctype keys for the Fusion Packing Slip workflow and invoice badges (a Delivery Note's stages). */
export const PACKING_SLIP_STATUS = "Packing Slip Status"
export const PACKING_SLIP_BILL_STATUS = "Packing Slip Bill Status"
/** Pseudo-doctype key for a Stock Entry's Fusion Process (Inward success, Outward danger). */
export const STOCK_PROCESS = "Stock Process"
/** Pseudo-doctype key for the cutting ratio list's Final column: Fusion's list always shows a neutral Draft. */
export const CUTTING_RATIO_LIST_STATUS = "Cutting Ratio List Status"

export const statusColors = {
	"Visit Type": { Primary: "blue", Secondary: "gray" },
	"Visit Order": { Yes: "green", No: "gray" },
	"Sales Person Activity": { Active: "green", "No Activity": "orange", Disabled: "red" },
	"Price List": { Enabled: "green", Disabled: "gray" },
	"EYP Commission Statement": { Draft: "orange", Approved: "green", Cancelled: "gray" },
	"EYP Commission Settlement": { Unsettled: "gray", "Partly Settled": "orange", Settled: "green" },
	/** Keyed by the order's Essdee Status, the Fusion status the portal shows; Close is old Fusion text. */
	"YRP Sales Order": {
		Draft: "orange",
		Fresh: "green",
		Partial: "blue",
		Closed: "red",
		Close: "red",
		Cancelled: "gray",
	},
	"YRP Delivery Note": {
		Draft: "gray",
		Submitted: "blue",
		Invoiced: "green",
		"Partially Delivered": "orange",
		Delivered: "green",
		Cancelled: "red",
	},
	"YRP Packing Slip": { Draft: "gray", Packed: "blue", Delivered: "green", Cancelled: "red" },
	/** Fusion statusStyleMap (neutral, primary, warning, success, danger) and typeStyleMap. */
	"EYP Return Goods": {
		Draft: "gray",
		Verified: "blue",
		"CN Created": "orange",
		"Pending For Approval": "orange",
		Approved: "green",
		"CN Approved": "green",
		Rejected: "red",
		"CN Rejected": "red",
		Processed: "green",
		Cancelled: "red",
	},
	"Return Goods Type": { Return: "blue", "Bill Shift": "orange" },
	[BILL_STATUS]: { "Not Invoiced": "gray", Partly: "orange", Invoiced: "green" },
	"Invoice Posting": { Draft: "orange", Submitted: "green" },
	[PACKING_SLIP_STATUS]: {
		Draft: "gray",
		"Packing Initiated": "orange",
		"Packing Completed": "blue",
		Invoiced: "green",
		Generating: "orange",
		Dispatched: "green",
		Delivered: "green",
		Cancelled: "red",
		Manifested: "blue",
	},
	[PACKING_SLIP_BILL_STATUS]: { "Not Invoiced": "gray", Draft: "red", Submitted: "green", Generating: "orange", Failed: "red" },
	"YRP Retail Order": {
		"Not Processed": "orange",
		"Draft Primary": "orange",
		"In Summary": "orange",
		"Summary Submitted": "green",
		"Submitted Primary": "green",
		Cancelled: "red",
	},
	/** By docstatus: Draft, Submitted, Cancelled. */
	"YRP Retail Order Summary": { 0: "orange", 1: "green", 2: "red" },
	"EYP Pickup Manifest": { Draft: "orange", Dispatched: "green", Cancelled: "red" },
	"EYP Salesman Product": {
		Draft: "gray",
		Verified: "blue",
		Dispatched: "orange",
		Delivered: "green",
		"Partially Returned": "orange",
		"Fully Returned": "green",
		Cancelled: "red",
	},
	"Salesman Product Type": { Sample: "blue", Gift: "orange", "Non-returnable": "gray" },
	/** Fusion MerchandiserListTable: a final ratio green, others Draft gray (keyed by `is_final_ratio`). */
	"EYP Cutting Ratio Calculation": { 1: "green", 0: "gray" },
	[CUTTING_RATIO_LIST_STATUS]: { 1: "gray", 0: "gray" },
	/** Audit > Inventory: Staff Assigned once every location has a staff member, then started and closed. */
	"EYP Inventory Audit": { "Audit Created": "orange", "Staff Assigned": "green", "Audit Started": "blue", "Audit Closed": "gray" },
	/** Audit > Inventory > a location's checklist: Open while staff work on it; Not Audited (muted) when a manager skips it. */
	"EYP Inventory Audit Location": { Open: "orange", Closed: "green", "Not Audited": "gray" },
	/** Audit > Process: a process audit is Open until the auditor closes it. */
	"EYP Process Audit": { Open: "orange", Closed: "green" },
	/** Audit > Fixed Assets: a verification is Open until the Accounts Manager closes it. */
	"EYP Asset Verification": { Open: "orange", Closed: "green" },
	/** A verified asset's result; blank (not checked) is Pending. */
	"EYP Asset Verification Result": { Found: "green", "Not Found": "red", Moved: "blue", "Damaged / Scrap": "orange", Pending: "gray" },
	/** Audit > Asset Register: a fixed asset's condition in the register. */
	"EYP Fixed Asset Condition": { Running: "green", Idle: "orange", "Not working": "red", "Under repair": "orange", Scrap: "gray" },
	/** Audit > Asset Register: lifecycle status of a fixed asset. */
	"EYP Fixed Asset Status": { Active: "green", "In Transit": "orange", Disposed: "gray" },
	/** Audit > Asset Transfers: DC / GRN lifecycle status. */
	"EYP Asset Movement": { "In Transit": "orange", "Partially Received": "blue", Received: "green", Delivered: "green", Cancelled: "gray" },
	/** Audit > Process > a finding: Open, In Progress while the department acts, Closed by the auditor.
	 * Colours stay clear of the risk pills' orange (orange, amber and yellow share one token). */
	"EYP Audit Finding": { Open: "blue", "In Progress": "gray", Closed: "green" },
	/** A finding's risk rating. */
	"EYP Audit Finding Risk": { Minor: "gray", Major: "orange", Critical: "red" },
	[STOCK_PROCESS]: { Inward: "green", Outward: "red", Transfer: "gray" },
	"SD YRP FG Stock Entry": { Draft: "orange", Submitted: "green", Cancelled: "red" },
	/** A bulk payment line shows its payment's status (Fusion supplierPaymentStatusVariant); any other status neutral. */
	"Essdee Bulk Payment Entry": {
		Draft: "orange",
		"Approval Initiated": "orange",
		"Accounts Approved": "blue",
		"Audit Completed": "blue",
		Verified: "green",
		Cancelled: "red",
	},
	"Sales Invoice": {
		Draft: "orange",
		Cancelled: "red",
		Return: "gray",
		"Credit Note Issued": "gray",
		"Internal Transfer": "gray",
		...Object.fromEntries(SUBMITTED_INVOICE_STATUSES.map((status) => [status, "green"])),
	},
}

export function getStatusColor(doctype, status) {
	return statusColors[doctype]?.[status] ?? "gray"
}

export function getBillStatus(perBilled) {
	const percent = Number(perBilled) || 0
	if (percent >= 100) return "Invoiced"
	return percent > 0 ? "Partly" : "Not Invoiced"
}
