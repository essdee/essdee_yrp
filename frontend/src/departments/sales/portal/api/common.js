import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.common")

/** Desk docinfo of a document (versions, comments, logs, attachments); the timeline shows its own error. */
export const getTimeline = (doctype, name) => api.get("get_timeline", { doctype, name })

export const addDocumentComment = (doctype, name, content) => api.post("add_document_comment", { doctype, name, content }, { toastErrors: true })
