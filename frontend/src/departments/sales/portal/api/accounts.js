import { createApi } from "./client"
import { saveFile } from "@/utils/download"

export const ACCOUNTS_MODULE = "essdee_yrp_partner.api.accounts"
const accountsApi = createApi(ACCOUNTS_MODULE)

/** Accounts > LR Entry Report: Fusion's server-paged invoice dispatch register. */
export const lrEntriesApi = accountsApi.listPair("get_lr_entries")

/** Fusion Ledger PDF: the customer's receivables statement, saved as `<customer>_Outstanding.pdf`. */
export function downloadStatement(customer, options) {
	const url = `/api/method/${ACCOUNTS_MODULE}.download_statement?${new URLSearchParams({ customer })}`
	return saveFile(url, `${customer}_Outstanding.pdf`, options)
}

/** Collection Follow-Up > Send on WhatsApp: the templates to choose from; `pdf` is "header", "after" or null with
 * the `error` that stops the template. */
export const getOutstandingSendTemplates = () => accountsApi.get("get_outstanding_send_templates")

/** The customer's WhatsApp numbers and the message filled by the chosen template's `action`. */
export const getOutstandingSendPreview = (customer, action) => accountsApi.get("get_outstanding_send_preview", { customer, action })

/** A background send of the Ledger PDF with the chosen template to each customer, or to the ticked `numbers` of one
 * customer (each job row's `sends` has one result per number); the same key returns the same job. */
export const queueOutstandingSends = (customers, action, requestKey, numbers) =>
	accountsApi.post("queue_outstanding_sends", { customers, action, request_key: requestKey, numbers })

export const getOutstandingSendJob = (job) => accountsApi.get("get_outstanding_send_job", { job })
