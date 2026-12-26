import { sanitizePrintHtml } from "@/utils/html-sanitizer"
import { formatDate, formatDatetime, formatNumber } from "@/components/list/format"

/** Fusion PackingSlipPrintHeader rows: plain values, "--" when empty. An edit shows the amended name. */
export function getReferenceRows(detail) {
	const time = String(detail.posting_time || "00:00:00").split(".")[0].split(":").map((part) => part.padStart(2, "0")).join(":")
	const rows = [
		{ label: "Packing Slip No", value: `${detail.name}${Number(detail.revision) > 0 ? ` (rev-${Number(detail.revision)})` : ""}` },
		{ label: "Date", value: formatDatetime(`${detail.posting_date} ${time || "00:00:00"}`) },
		{ label: "Order Sheet Nos", value: detail.order_sheet_nos || "--" },
		{ label: "Transport", value: detail.transport || "--" },
	]
	if (detail.invoice_no) rows.push({ label: "Bill No", value: detail.invoice_no })
	return rows
}

/** Fusion PackingSlipAdditionalInformation, in order; empty values are left out, POD always shows. */
export function getAdditionalInfo(detail) {
	return [
		{ label: "Packing Completed By", value: detail.packing_completed_by },
		{ label: "Vehicle No", value: detail.vehicle_no },
		{ label: "Driver Name", value: detail.driver_name },
		{ label: "Driver Contact", value: detail.driver_contact },
		{ label: "Vehicle In-Time", value: formatDatetime(detail.vehicle_intime) },
		{ label: "Vehicle Out-Time", value: formatDatetime(detail.vehicle_outtime) },
		{ label: "Warehouse Dispatched Date", value: formatDate(detail.warehouse_dispatched_date) },
		{ label: "Transport Receipt Date", value: formatDate(detail.lr_date) },
		{ label: "Delivery Date", value: formatDate(detail.delivery_date) },
		{ label: "Destination", value: detail.destination },
		{ label: "LR Number", value: detail.lr_number },
		{ label: "Freight Amount", value: detail.freight_amount },
		{ label: "Bill Copy Courier Date", value: formatDate(detail.bill_copy_courier_date) },
		{ label: "Bill Copy Courier Tracking No", value: detail.bill_copy_courier_tracking_number },
		{ label: "Bill Copy Courier Provider", value: detail.bill_copy_courier_provider },
		{ label: "POD Received", value: detail.proof_of_delivery_received ? "Yes" : "No" },
		{ label: "Customer Delivery Marked At", value: formatDatetime(detail.customer_marked_delivered_at) },
	]
}

/** Fusion timestamps strip. */
export function getTimestamps(detail) {
	return [
		{ label: "Packing Started", value: detail.packing_initiated_at },
		{ label: "Packing Done", value: detail.packing_completed_at },
		{ label: "Invoiced", value: detail.invoice_created_at },
		{ label: "Dispatched", value: detail.dispatched_at },
		{ label: "Delivered", value: detail.delivered_at },
	]
}

/** Fusion grand total strip: Boxes unless only pieces, Pieces when any, Cartons always. */
export function getGrandTotals(totals) {
	const items = []
	if (totals.total_boxes || !totals.total_pieces) items.push({ label: "Boxes", value: formatNumber(totals.total_boxes), tone: "blue" })
	if (totals.total_pieces) items.push({ label: "Pieces", value: formatNumber(totals.total_pieces), tone: "orange" })
	items.push({ label: "Cartons", value: formatNumber(totals.no_of_carton), tone: "blue" })
	return items
}

/** Configured company/site Letter Head. Table-row fragments keep their table context.
 * The header component isolates approved styles inside a shadow root. */
export function getLetterHead(html) {
 const value = typeof html === "string" ? html.trim() : ""
 const structure = value.replace(/<!--[\s\S]*?-->|<style\b[^>]*>[\s\S]*?<\/style>/gi, "").trim()
 return sanitizePrintHtml(/^<(?:tr|tbody|thead|tfoot)\b/i.test(structure) ? `<table>${value}</table>` : value)
}
