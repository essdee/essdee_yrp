import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.fabric_bills")
const toast = { toastErrors: true }
const UPLOAD = { toastErrors: true, timeout: 300_000 }

/** One page of bills in `status` (Unclosed or Closed): `{ rows, has_more }`. */
export const getFabricBills = ({ status, search, start = 0, pageLength = 20 } = {}, { signal } = {}) =>
	api.get("get_fabric_bills", { status, search: search || undefined, start, page_length: pageLength }, { signal })

export const getFabricBill = (name) => api.get("get_fabric_bill", { name })

/** Creates the bill when `name` is empty, else replaces every value of an Unclosed one; returns the saved bill. */
export const saveFabricBill = ({ name, lots, processName, supplier, images, comments }) =>
	api.post("save_fabric_bill", { name: name || undefined, lots, process_name: processName || undefined, supplier: supplier || undefined, images, comments: comments || undefined }, toast)

/** Appends uploaded image URLs to an Unclosed bill; returns the bill. */
export const addFabricBillImages = (name, images) => api.post("add_images", { name, images }, toast)

/** A photo as a private File (attached to bill `name` when given); returns its file_url. */
export async function uploadFabricBillImage(file, name = "") {
	const form = new FormData()
	form.append("file", file, file.name || "photo.jpg")
	if (name) form.append("name", name)
	const result = await api.post("upload_image", form, UPLOAD)
	return result.file_url
}

/** Supplier picker rows `{ value, label: supplier name, description: ID }`. */
export const searchSuppliers = (txt, { signal } = {}) => api.get("search_suppliers", { txt: txt ?? "" }, { signal })

/** YRP Process picker rows `{ value, label, description }`. */
export async function searchProcesses(txt, { signal } = {}) {
	const rows = await api.get("search_processes", { txt: txt ?? "" }, { signal })
	return (rows ?? []).map((row) => ({ value: row.value, label: row.label || row.value, description: row.description ?? "" }))
}
