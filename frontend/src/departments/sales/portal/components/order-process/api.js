import { createApi } from "@/api/client"

const { get, post } = createApi("essdee_yrp_partner.api.order_process")

export const getPicklistedItems = () => get("get_picklisted_items")
export const getCustomerPending = (customer) => get("get_customer_pending", { customer_name: customer })
export const getCustomerPrefill = (customer) => get("get_customer_prefill", { customer_name: customer })
export const getDeliverTo = (address) => get("get_deliver_to", { address })
export const getWarehouseStock = (warehouse, itemCodes) =>
	post("get_warehouse_stock", { warehouse, item_codes: JSON.stringify(itemCodes) })
export const searchDispatchLocations = (txt, { signal } = {}) => get("search_dispatch_locations", { txt }, { signal })
export const createCustomerAddress = (customer, address) =>
	post("create_customer_address", { customer_name: customer, address })
export const createPackingSlip = (slip) => post("create_packing_slip", { slip })
export const getTransportSuggestions = (address) => get("get_transport_suggestions", { address })
export const canAllowTransport = (address, transport) => get("can_allow_transport", { address, transport_name: transport })
export const isMultipleSchemesAllowed = () => get("is_multiple_schemes_allowed")
export const getCustomNamingSeries = (items) => post("get_custom_naming_series", { items: JSON.stringify(items) })
export const getCreationDiscounts = ({ customer, address, transport, salesPartner }) =>
	get("get_creation_discounts", { customer_name: customer, address, transport_name: transport, sales_partner: salesPartner })
/** Customer credit gate of Finish Packing Slip and the slip editor's Save (Fusion services/orderProcess.js). */
export const getPackingSlipCreditPermission = (customer) => get("get_packing_slip_credit_permission", { customer })
export const confirmPackingSlipCreditOverride = (customer) => post("confirm_packing_slip_credit_override", { customer })
export const requestPackingSlipCreditOverride = (customer) => post("request_packing_slip_credit_override", { customer })
/** Pending Order Categorisation (Fusion OrderProcessCategorization). */
export const getUncategorizedOrderItems = () => get("get_uncategorized_order_items")
export const makePendingOrderCategorisation = ({ lines, reason, comments, scheduledDate }) =>
	post("make_pending_order_categorisation", { lines: JSON.stringify(lines), reason, comments, scheduled_date: scheduledDate || null })
