export const INVOICES_MODULE = "essdee_yrp_partner.api.invoices"

/** A Sales Invoice or Credit Note PDF in its default print format. */
export const getInvoicePdfUrl = (name) => `/api/method/${INVOICES_MODULE}.download_invoice?${new URLSearchParams({ name })}`
