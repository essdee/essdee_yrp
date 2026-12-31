import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.stock")
const toast = { toastErrors: true }
const get = (method, args, options) => api.get(method, args, { ...toast, ...options })

/** Stock > Stock Entries: the list API and its count twin, in the shape the server list kit calls. */
export const stockEntriesApi = {
	api: (args, { signal } = {}) => get("get_stock_entries", args, { signal }),
	count: (args, { signal } = {}) => get("get_stock_entries_count", args, { signal }),
}

/** Stock Entry dialog shape; errors show inside the dialog. */
export const getStockEntry = (name) => api.get("get_stock_entry", { name })
export const cancelStockEntry = (name) => api.post("cancel_stock_entry", { name }, toast)
export const getSourceStockEntry = (name) => api.get("get_source_stock_entry", { name })
export const saveStockEntry = (form) => api.post("save_stock_entry", { form })
export const getStockWarehouses = () => api.get("get_stock_warehouses")
export const getStockReport = (mode, filters) => api.get("get_stock_report", { mode, filters })
/** Fusion StockMovementDialog rows of one kind: inward, outward (packing slips) or consume. */
export const getStockMovements = (item, filters, kind) => api.get("get_stock_movements", { item, filters, kind })
export const getStockVerification = (item, warehouse) => api.get("get_stock_verification", { item, warehouse })
