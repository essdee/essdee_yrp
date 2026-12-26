import { createApi } from "./client"
import { saveFile } from "@/utils/download"

export const SUPPLIER_MODULE = "essdee_yrp_partner.api.supplier"
const api = createApi(SUPPLIER_MODULE)

/** Supplier > Supplier Payment List. */
export const supplierPaymentsApi = api.listPair("get_supplier_payments")

export const getLedgerFilename = (supplier) => `Supplier_Ledger_${supplier}.pdf`

/** Fusion Ledger PDF: the supplier's statement of account for the period. */
export function downloadSupplierLedger({ supplier, from_date, to_date }, options) {
	const url = `/api/method/${SUPPLIER_MODULE}.download_supplier_ledger?${new URLSearchParams({ supplier, from_date, to_date })}`
	return saveFile(url, getLedgerFilename(supplier), options)
}
