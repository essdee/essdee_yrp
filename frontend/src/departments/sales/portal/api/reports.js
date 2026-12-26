import { useBootStore } from "@/stores/boot"
import { saveFile } from "@/utils/download"
import { createApi } from "./client"

export const REPORTS_MODULE = "essdee_yrp_partner.api.reports"
const api = createApi(REPORTS_MODULE)

/** Queue a portal report run (or reuse the same filters' run), cancelling `replaces` in the same call;
 * `{request_id, report, status, reused, export_formats}`, plus `chunk_count` when done. */
export function runReport(report, filters, { force = false, replaces = null } = {}) {
	return api.post("run_report", { report, filters, force: force ? 1 : 0, ...(replaces ? { replaces } : {}) })
}

export function cancelReport(requestId) {
	return api.post("cancel_report", { request_id: requestId })
}

/** Read-only snapshot after a socket reconnect: status, counts, columns, header, totals; never rows. */
export function getReportResult(requestId) {
	return api.get("get_report_result", { request_id: requestId })
}

export function getPreparedReportResult(report, preparedReportName) {
	return api.get("get_prepared_report_result", { report, prepared_report_name: preparedReportName })
}

/** Write the screen's view of the stored result as a file in the background; `{export_id, status, percent, filename, size, error}`. */
export function requestExport(requestId, { fileFormat, view, isGrouped }) {
	return api.post("request_export", { request_id: requestId, file_format: fileFormat, view, is_grouped: isGrouped ? 1 : 0 })
}

export function getExportState(exportId) {
	return api.get("get_export_state", { export_id: exportId })
}

export function getExportUrl(exportId) {
	return `/api/method/${REPORTS_MODULE}.download_export?${new URLSearchParams({ export_id: exportId })}`
}

/** Fusion's list XLSX/PDF: the server writes the rows the screen already loaded and sends the file back. */
export function downloadList({ title, sheetTitle, fileFormat, columns, rows, details }, options = {}) {
	const csrfToken = useBootStore().csrfToken || globalThis.window?.csrf_token || globalThis.window?.frappe?.csrf_token || ""
	const init = {
		method: "POST",
		headers: { "Content-Type": "application/json", "X-Frappe-CSRF-Token": csrfToken },
		body: JSON.stringify({ title, sheet_title: sheetTitle, file_format: fileFormat, columns, rows, details }),
	}
	return saveFile(`/api/method/${REPORTS_MODULE}.export_list`, `${title}.${fileFormat}`, { ...options, init })
}
