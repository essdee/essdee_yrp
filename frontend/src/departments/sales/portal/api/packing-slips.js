import { saveFile } from "@/utils/download"
import { createApi } from "./client"

const MODULE = "essdee_yrp_partner.api.packing_slips"
const api = createApi(MODULE)
const getDownloadUrl = (method, args) => `/api/method/${MODULE}.${method}?${new URLSearchParams(args)}`

export const draftSlipsApi = api.listPair("get_draft_packing_slips")
export const packingInitiatedSlipsApi = api.listPair("get_packing_initiated_slips")
export const packingCompletedSlipsApi = api.listPair("get_packing_completed_slips")
export const invoicedSlipsApi = api.listPair("get_invoiced_packing_slips")
export const dispatchedSlipsApi = api.listPair("get_dispatched_packing_slips")
export const deliveredSlipsApi = api.listPair("get_delivered_packing_slips")
export const allSlipsApi = api.listPair("get_all_packing_slips")
export const searchFilterWarehouses = (txt, options) => api.get("search_filter_warehouses", { txt }, options)
export const searchFilterTransports = (txt, options) => api.get("search_filter_transports", { txt }, options)

/** Packing Slip Details dialog shape; errors show inside the dialog. */
export const getPackingSlip = (name) => api.get("get_packing_slip", { name })
/** Show Invoice: the live invoice's print HTML and e-Waybill access; render-time print messages are not toasted, as before. */
export const getPackingSlipInvoice = (name) => api.get("get_packing_slip_invoice", { name }, { toastMessages: false })
export const getEwaybillPreview = (name) => api.get("get_ewaybill_preview", { name }, { toastMessages: false })
export const getEwaybillPdfUrl = (name) => getDownloadUrl("download_ewaybill", { name })
export const getPackingSlipSummary = (names, includeSchemeItems) =>
	api.post("get_packing_slip_summary", { names: JSON.stringify(names), include_scheme_items: includeSchemeItems ? 1 : 0 })
export const getPackingSlipEditor = (name) => api.get("get_packing_slip_editor", { name })
export const getInvoicePreview = (name) => api.get("get_invoice_preview", { name })
export const getItemPrices = (name) => api.get("get_item_prices", { name })

export const initiatePacking = (name) => api.post("initiate_packing", { name })
export const completePacking = (name, completedBy) => api.post("complete_packing", { name, completed_by: completedBy })
export const changeTransport = (name, transport) => api.post("change_transport", { name, transport })
export const changeAddress = (name, address) => api.post("change_address", { name, address })
export const cancelPackingSlip = (name, reason) => api.post("cancel_packing_slip", { name, reason })
export const deliver = (name, deliveryDate, remarks) => api.post("deliver", { name, delivery_date: deliveryDate, remarks })
export const markPodReceived = (name) => api.post("mark_pod_received", { name })
export const updateLr = (name, values) => api.post("update_lr", { name, values })
export const saveInternalComment = (name, comment) => api.post("save_internal_comment", { name, comment })
export const requestInvoices = (names, draft = false) => api.post("request_invoices", { names: JSON.stringify(names), draft: draft ? 1 : 0 })
export const submitInvoice = (name) => api.post("submit_invoice", { name })
export const cancelInvoice = (name) => api.post("cancel_invoice", { name })
/** Return and exchange settlement (Fusion Generate Invoice, Settle Return Packing Slip, Link Journal, JE strip). */
export const generateInvoice = (name) => api.post("generate_invoice", { name })
export const createJournalEntry = (name, account, remark) => api.post("create_journal_entry", { name, account, remark })
export const linkJournalEntry = (name, journalEntry, remark) => api.post("link_journal_entry", { name, journal_entry: journalEntry, remark })
export const submitJournalEntry = (name) => api.post("submit_journal_entry", { name })
export const cancelJournalEntry = (name) => api.post("cancel_journal_entry", { name })
export const updateItemPrices = (name, itemPrices) => api.post("update_item_prices", { name, item_prices: itemPrices })
export const editPackingSlip = (name, slip) => api.post("edit_packing_slip", { name, slip })

/** Packing slip editor checks and the Edit Discounts dialog. */
export const getTransportSuggestions = (address) => api.get("get_transport_suggestions", { address })
export const canAllowTransport = (address, transport) => api.get("can_allow_transport", { address, transport_name: transport })
export const isMultipleSchemesAllowed = () => api.get("is_multiple_schemes_allowed")
export const getPackingSlipDiscounts = (name) => api.get("get_packing_slip_discounts", { name })
export const updatePackingSlipDiscounts = (name, rows) => api.post("update_packing_slip_discounts", { name, rows })

/** Manifested tab (Fusion PickupManifestTab and PickupManifestDialog). */
export const pickupManifestsApi = api.listPair("get_pickup_manifests")
export const getPickupManifest = (name) => api.get("get_pickup_manifest", { name })
export const createPickupManifest = (names) => api.post("create_pickup_manifest", { packing_slips: JSON.stringify(names) })
export const removePackingSlipsFromManifest = (name, names) =>
	api.post("remove_packing_slips_from_manifest", { name, packing_slips: JSON.stringify(names) })
export const dispatchPickupManifest = (name, details) => api.post("dispatch_pickup_manifest", { name, details })
export const cancelPickupManifest = (name, reason) => api.post("cancel_pickup_manifest", { name, reason })

/** Print control: the print decision (logged), reprint requests and their review. */
export const startPrint = (name) => api.post("start_print", { name })
export const requestReprint = (name, reason, remarks) => api.post("request_reprint", { name, reason, remarks })
export const getPrintRequests = (name) => api.get("get_print_requests", { name })
/** Print (`html`, opens the print dialog) or Download PDF after `startPrint`; the server picks the print format. */
export const getPackingSlipPrintUrl = (name, format) => getDownloadUrl("download_document", { name, format })
export const downloadPackingSlipPdf = (name) => saveFile(getPackingSlipPrintUrl(name, "pdf"), `${name}.pdf`)
export const reviewPrintRequest = (name, approved) => api.post("review_print_request", { name, approved: approved ? 1 : 0 })
