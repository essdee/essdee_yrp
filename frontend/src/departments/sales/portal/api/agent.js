import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.agent")

/** Agent > Retailer > Retailer Point Requests: the open requests of a customer row, all of them in one page. */
export const getRetailerPointRequests = (names, options) =>
	api.post("get_retailer_point_requests", { filters: [["name", "in", names]], page_length: names.length }, options)

/** Agent > Chat list, 50 a page, with its count twin (Fusion's "Load More"). */
export const getChats = (filters, start, options) => api.get("get_chats", { filters, start }, options)
export const getChatsCount = (filters, options) => api.get("get_chats_count", { filters }, options)

/** One chat's messages, newest first, 50 a page, with the count twin (Fusion's "Load older messages"). */
export const getChatMessages = (chatName, start, options) => api.get("get_chat_messages", { chat_name: chatName, start }, options)
export const getChatMessagesCount = (chatName, options) => api.get("get_chat_messages_count", { chat_name: chatName }, options)

/** Agent > Chat > Point Details. */
export const getChatMessage = (name, options) => api.get("get_chat_message", { name }, options)

const toast = { toastErrors: true }

/** Agent > Commission: the statements list with its count twin, a statement's read, vouchers and actions. */
export const commissionStatementsApi = api.listPair("get_commission_statements")
/** The live refresh passes `{}`: a failure stays silent and the next action reports it. */
export const getCommissionStatement = (name, options = toast) => api.get("get_commission_statement", { name }, options)
/** One voucher type of a statement, Sales Invoice or Journal Entry, a page at a time. */
const ofType = (voucherType) => [["voucher_type", "=", voucherType]]
export const getCommissionVouchers = (name, voucherType, start) => api.get("get_commission_vouchers", { name, filters: ofType(voucherType), start }, toast)
export const getCommissionVouchersCount = (name, voucherType) => api.get("get_commission_vouchers_count", { name, filters: ofType(voucherType) }, toast)
/** Creating and recalculating only queue the calculation; a background job does it. */
export const createCommissionStatement = (salesPartners, period) => api.post("create_commission_statement", { sales_partners: salesPartners, ...period }, toast)
const act = (method) => (name, modified) => api.post(method, { name, modified }, toast)
export const recalculateCommissionStatement = act("recalculate_commission_statement")
export const approveCommissionStatement = act("approve_commission_statement")
export const cancelCommissionStatement = act("cancel_commission_statement")
export const deleteCommissionStatement = act("delete_commission_statement")
export const allocateCommissionStatement = (name, modified, allocations) => api.post("allocate_commission_statement", { name, modified, allocations }, toast)
export const getCommissionLinkableInvoices = (name, filters) => api.get("get_commission_linkable_invoices", { name, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) }, toast)
export const linkCommissionInvoices = (name, modified, invoices) => api.post("link_commission_invoices", { name, modified, invoices }, toast)
export const unlinkCommissionInvoice = (name, modified, invoice) => api.post("unlink_commission_invoice", { name, modified, invoice }, toast)
export const getCommissionStatementPrintUrl = (name) => `/api/method/essdee_yrp_partner.api.agent.print_commission_statement?${new URLSearchParams({ name })}`
export const getCommissionStatementFileUrl = (name) => `/api/method/essdee_yrp_partner.api.agent.download_commission_statement?${new URLSearchParams({ name })}`
