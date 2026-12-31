import { saveFile } from "@/utils/download"
import { createApi } from "./client"

const MODULE = "essdee_yrp_partner.api.return_goods"
const api = createApi(MODULE)
const toast = { toastErrors: true }
const json = (value) => JSON.stringify(value)

export const draftReturnGoodsApi = api.listPair("get_draft_return_goods")
export const verifiedReturnGoodsApi = api.listPair("get_verified_return_goods")
export const creditNoteReturnGoodsApi = api.listPair("get_credit_note_return_goods")
export const pendingApprovalReturnGoodsApi = api.listPair("get_pending_approval_return_goods")
export const approvedReturnGoodsApi = api.listPair("get_approved_return_goods")
export const rejectedReturnGoodsApi = api.listPair("get_rejected_return_goods")
export const processedReturnGoodsApi = api.listPair("get_processed_return_goods")
export const allReturnGoodsApi = api.listPair("get_all_return_goods")

/** Detail and form shapes; errors show inside the dialog. */
export const getReturnGoods = (name) => api.get("get_return_goods", { name, include_grid: 0 })
export const getReturnGoodsGrid = (name) => api.get("get_return_goods_grid", { name })
export const getReturnGoodsForm = (name) => api.get("get_return_goods_form", { name })
export const getFormOptions = () => api.get("get_form_options", {}, toast)
export const searchProducts = (txt, { signal } = {}) => api.get("search_products", { txt }, { signal })
export const searchReportSalesPartners = (txt, { signal } = {}) => api.get("search_report_sales_partners", { txt }, { signal })
export const getProduct = (product) => api.get("get_product", { product })
/** Approval Preview: `{items, grid, cn_value, deductions, ...}`; `grid` is the items by template and size. */
export const getApprovalPreview = (name) => api.get("get_approval_preview", { name })
export const getDispatchHistory = (name, product) => api.get("get_dispatch_history", { name, product })
/** Verification: `{items, grid}`; each `grid` group is one dispatch chunk of the item `item_key` names. */
export const getVerification = (name) => api.get("get_verification", { name })

/** Actions toast their own errors (Fusion's "<Action> Failed" toast comes from the caller). */
export const createReturnGoods = (form) => api.post("create_return_goods", { form: json(form) })
export const updateReturnGoods = (name, form) => api.post("update_return_goods", { name, form: json(form) })
export const updateReceiptType = (name, customer_receipt_type) => api.post("update_receipt_type", { name, customer_receipt_type })
export const updatePrices = (name, rates, deductions, taxAmount) =>
	api.post("update_prices", { name, rates: json(rates), deductions: json(deductions), tax_amount: taxAmount })
export const verifyReturnGoods = (name) => api.post("verify", { name })
export const submitForApproval = (name) => api.post("submit_for_approval", { name })
export const approveReturnGoods = (name) => api.post("approve", { name })
export const rejectReturnGoods = (name, reason) => api.post("reject", { name, reason })
export const revertApproval = (name) => api.post("revert_approval", { name })
export const cancelReturnGoods = (name, reason) => api.post("cancel_return_goods", { name, reason })
export const saveChecklist = (name, values) => api.post("save_checklist", { name, values: json(values) })
export const createReturnPackingSlip = (name) => api.post("create_return_packing_slip", { name })
export const createExchangePackingSlip = (name, customer, deliveryAddress, priceSource) =>
	api.post("create_exchange_packing_slip", { name, customer, delivery_address: deliveryAddress, price_source: priceSource })
export const cancelReturnPackingSlip = (name) => api.post("cancel_return_packing_slip", { name })
export const cancelExchangePackingSlip = (name) => api.post("cancel_exchange_packing_slip", { name })
export const submitJournalEntry = (name) => api.post("submit_journal_entry", { name })

/** Fusion "Download PDF" of the dispatch verification, saved as `<name>_Verification.pdf`. */
export function downloadVerification(name, options) {
	const url = `/api/method/${MODULE}.download_verification?${new URLSearchParams({ name })}`
	return saveFile(url, `${name}_Verification.pdf`, options)
}

export const getScanPages = (name) => api.get("get_scan_pages", { name })
export const uploadScanPage = (name, filename, content) => api.post("upload_scan_page", { name, filename, content })
export const getInvoiceVerification = (name) => api.get("get_invoice_verification", { name })
export const startInvoiceVerification = (name, invoice_uom) => api.post("start_invoice_verification", { name, invoice_uom })
export const recomputeInvoiceVerification = (name, lines, invoice_uom) => api.post("recompute_invoice_verification", { name, lines: json(lines), invoice_uom })
export const saveInvoiceVerification = (name, lines, items, invoice_uom) => api.post("save_invoice_verification", { name, lines: json(lines), items: json(items), invoice_uom })
export const exportInvoiceVerification = (name, file_format) => api.get("export_invoice_verification", { name, file_format })
