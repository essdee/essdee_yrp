import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.orders")

export const draftOrdersApi = api.listPair("get_draft_orders")
export const pendingOrdersApi = api.listPair("get_pending_orders")
export const allOrdersApi = api.listPair("get_all_orders")

/** Order Details dialog shape; errors show inside the dialog. */
export const getOrder = (name) => api.get("get_order", { name })
export const getOrderEditor = (name) => api.get("get_order_editor", { name })
export const getOrderDefaults = () => api.get("get_order_defaults")
export const getCustomerDefaults = (customer) => api.get("get_customer_defaults", { customer })
export const getOrderProduct = (product) => api.get("get_order_product", { product })
export const getRetailPrefill = (sourceField, sourceName) =>
	api.get("get_retail_prefill", { source_field: sourceField, source_name: sourceName })
export const searchProducts = (txt, { signal } = {}) => api.get("search_products", { txt }, { signal })
export const searchTransports = (txt, { signal } = {}) => api.get("search_transports", { txt }, { signal })
export const searchOrderCombos = (txt, { signal } = {}) => api.get("search_order_combos", { txt }, { signal })
/** Combo templates as `[{value, label}]`; the Add Item picker is limited to them. */
export const getOrderComboItems = (name) => api.get("get_order_combo_items", { name })

/** Credit pre-check before create: tracker hit, commitments, `commitment_required`. */
export const preOrderCheck = (customer) => api.get("pre_order_check", { customer })
export const createOrder = (order) => api.post("create_order", { order })
export const updateOrder = (name, order) => api.post("update_order", { name, order })
export const submitOrder = (name, order) => api.post("submit_order", { name, order })
/** Detail dialog "Proceed Order": the saved Draft at the revision the dialog shows. */
export const approveDraftOrder = (name, modified) => api.post("approve_draft_order", { name, modified })
/** Detail dialog "Close Order": the Draft is closed (Cancelled) with its reason. */
export const closeDraftOrder = (name, reason) => api.post("close_draft_order", { name, reason })
export const deleteOrder = (name) => api.post("delete_order", { name })
export const quickUpdateOrder = (name, order) => api.post("quick_update_order", { name, order })
export const updateOrderComment = (name, comments) => api.post("update_order_comment", { name, comments })
/** Make Picklist (order detail) and Remove (order process): `lines` = [{ rows, is_pick_listed }]. */
export const setOrderPicklist = (name, lines) => api.post("set_order_picklist", { name, lines })
/** Close Selected Items: a cancellation request for the full pending quantity of the lines holding `rows`. */
export const createOrderCloseRequest = (name, rows, reason, comments) =>
	api.post("create_order_close_request", { name, rows, reason, comments })
/** Pending Order Details "Make Picklist": `lines` = every [{ order, row, is_pick_listed }] of the item. */
export const setItemPicklist = (lines) => api.post("set_item_picklist", { lines })
/** Pending Order Details "Close Selected Orders": `lines` = [{ order, row }] across orders. */
export const createItemCloseRequest = (lines, reason, comments) => api.post("create_item_close_request", { lines, reason, comments })
/** Pending Orders "Cancel N": one cancellation request for the full pending quantity of each order. */
export const createBulkOrderCancelRequest = (orders, reason, comments) =>
	api.post("create_bulk_order_cancel_request", { orders, reason, comments })
export const getOrderCancelLogs = (name) => api.get("get_order_cancel_logs", { name })

export const paymentCommitmentsApi = api.listPair("get_payment_commitments")
