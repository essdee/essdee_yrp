import { formatDatetime } from "@/components/list/format"
import { getLinkTitle } from "@/components/ui/link-search"
import { STOCK_PROCESS, getStatusColor } from "@/config/status"
import { localDateTime } from "@/components/orders/editor"

/** Fusion StockEntryDetailDialog facts, in its order. */
export function getStockEntryFields(entry) {
	return [
		{ label: "Entry", value: entry.name, strong: true },
		{ label: "Date", type: "date", value: entry.posting_date },
		{ label: "Process", type: "status", value: entry.process, color: getStatusColor(STOCK_PROCESS, entry.process) },
		{ label: "Warehouse", type: "link", doctype: "Warehouse", value: entry.warehouse },
		{ label: "D.C. No", value: entry.dc_number },
		{ label: "Supplier", value: entry.supplier },
		{ label: "Customer", type: "customer", value: entry.customer, customerLabel: entry.customer_name },
		{ label: "Received By", value: entry.received_by },
		{ label: "Status", type: "status", value: entry.status, color: getStatusColor("SD YRP FG Stock Entry", entry.status) },
		{ label: "Source Entry", value: entry.source_entry },
	]
}

export function getCreatedText(entry) {
	return `Created ${formatDatetime(entry.created_at) || "-"} by ${entry.created_by || "-"}`
}

/** Fusion StockEntryEditorView's empty form, dated now. */
export function newStockEntryForm(now = new Date()) {
	const { date, time } = localDateTime(now)
	return { posting_date: date, posting_time: time, dc_number: "", source_entry: "", consumed: false, supplier: "", customer: "", received_by: "", warehouse: "", items: [], comments: "" }
}

/** Fusion's rule order; the first failing message, or "". */
export function validateStockEntry(form) {
	if (!form.posting_date) return "Select the posting date."
	if (!form.consumed && !form.supplier) return "Select the supplier."
	if (form.consumed && !form.customer) return "Select the customer."
	if (!form.warehouse) return "Select the warehouse."
	if (!form.items.length) return "Add stock items."
	const withoutLot = form.items.find((item) => !item.lot)
	if (withoutLot) return `Lot is mandatory for ${withoutLot.product_name}.`
	if (form.consumed && !form.comments.trim()) return "Enter consume comments."
	return ""
}

/** What changed since the Source Stock Entry was loaded, for Fusion's "Source Details Changed" confirm. */
export function getSourceChanges(form, source) {
	if (!source) return []
	const changes = []
	if (form.source_entry !== source.source_entry) changes.push(`Source: ${source.source_entry || "-"} → ${form.source_entry || "-"}`)
	if (form.supplier !== source.supplier) changes.push(`Supplier: ${source.supplier || "-"} → ${form.supplier || "-"}`)
	if (form.warehouse !== source.warehouse) changes.push(`Warehouse: ${getLinkTitle("Warehouse", source.warehouse) || source.warehouse || "-"} → ${getLinkTitle("Warehouse", form.warehouse) || form.warehouse || "-"}`)
	if (JSON.stringify(form.items) !== JSON.stringify(source.items)) changes.push("Loaded item quantities, lots, or rows changed")
	return changes
}
