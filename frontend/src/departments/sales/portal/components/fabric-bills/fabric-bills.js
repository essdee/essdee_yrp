import { formatDate } from "@/components/list/format"

export const FABRIC_BILL_STATUSES = ["Unclosed", "Closed"]

/** The supplier's name, else its ID. */
export function getSupplierLabel(bill) {
	return bill?.supplier_name || bill?.supplier || ""
}

/** Card text for one bill row: lots joined, an image label, and the DD-MM-YYYY creation date. */
export function getBillCard(row) {
	const count = Number(row.image_count) || 0
	return {
		name: row.name,
		lots: (row.lots ?? []).join(", ") || "No lots",
		process: row.process_name || "—",
		supplier: getSupplierLabel(row) || "—",
		status: row.status || "Unclosed",
		workOrder: row.work_order || "",
		thumbnail: row.thumbnail || "",
		images: count === 1 ? "1 image" : `${count} images`,
		date: formatDate(String(row.creation ?? "").slice(0, 10)),
	}
}

/** A bill is editable only while Unclosed and when the server says the user may write it. */
export function isBillEditable(bill) {
	return !bill?.name || (bill.status !== "Closed" && Boolean(bill.can_write))
}

/** Picked files appended to `current`, skipping non-images and exact repeats (same name, size and time). */
export function addImageFiles(current, files) {
	const key = (file) => `${file.name}:${file.size}:${file.lastModified}`
	const seen = new Set(current.map(key))
	const added = [...(files ?? [])].filter((file) => String(file.type).startsWith("image/") && !seen.has(key(file)))
	return [...current, ...added]
}

/** The full value set `save_fabric_bill` replaces, from a loaded bill with `changes` on top. */
export function getSaveValues(bill, changes = {}) {
	return {
		name: bill.name,
		lots: [...(bill.lots ?? [])],
		processName: bill.process_name ?? "",
		supplier: bill.supplier ?? "",
		images: [...(bill.images ?? [])],
		comments: bill.comments ?? "",
		...changes,
	}
}
