import { createApi } from "./client"
import { saveFile } from "@/utils/download"
import { optimizePhotoFile } from "@/utils/image"

const AUDIT_MODULE = "essdee_yrp_partner.api.audit"
const api = createApi(AUDIT_MODULE)
const toast = { toastErrors: true }

/** Audit list: Inventory Audits. */
export const inventoryAuditsApi = api.listPair("get_inventory_audits")

/** The detail dialog's loader shows the error. */
export const getInventoryAudit = (name) => api.get("get_inventory_audit", { name })
export const getCompanyLocations = (txt) => api.get("get_company_locations", { txt }, toast)
/** Assign Staff: enabled YRP Staff users as `{ value, label, description }`, for MultiLinkInput's `search`. */
export const searchAuditStaff = (txt, { signal } = {}) => api.get("search_audit_staff", { txt }, { signal })
/** The dialog shows the server message (e.g. a duplicate month) itself. */
export const createInventoryAudit = ({ month, year, suppliers }) => api.post("create_inventory_audit", { month, year, suppliers: JSON.stringify(suppliers) })
export const setLocationStaff = (name, supplier, users) => api.post("set_location_staff", { name, supplier, users: JSON.stringify(users) }, toast)
export const removeLocation = (name, supplier) => api.post("remove_location", { name, supplier }, toast)
/** Before the start: add a company location to the audit. Returns the audit like remove_location. */
export const addLocation = (name, supplier) => api.post("add_location", { name, supplier }, toast)

const UPLOAD = { toastErrors: true, timeout: 300_000 }

/** Run the audit: start snapshots the checklist; close needs every location closed. Both return the audit. */
export const startInventoryAudit = (name) => api.post("start_inventory_audit", { name }, toast)
export const closeInventoryAudit = (name) => api.post("close_inventory_audit", { name }, toast)
/** The Summary tab shows the error. */
export const getInventoryAuditSummary = (name) => api.get("get_inventory_audit_summary", { name })
/** Dashboard tab: the latest started or closed audit, or the one of `month` and `year`; the tab shows the error. */
export const getInventoryDashboard = ({ month, year } = {}) => api.get("get_inventory_dashboard", { month, year })

/** One location's checklist; the page's loader shows the error. */
export const getLocationChecklist = (name, supplier) => api.get("get_location_checklist", { name, supplier })
/** Per-question autosave of the status; N/A needs the `reason` it does not apply. Returns the question. */
export const saveAnswer = (answer, status, reason) => api.post("save_answer", { answer, status, reason }, toast)
/** A photo or voice proof as a multipart upload (field `file`, like Frappe's upload_file). Returns the question. */
export async function addAnswerProof(answer, file, filename = file.name) {
	const ready = await optimizePhotoFile(file)
	const form = new FormData()
	form.append("answer", answer)
	form.append("file", ready, ready === file ? filename : ready.name)
	return api.post("add_answer_proof", form, UPLOAD)
}
export const deleteAnswerProof = (answer, file) => api.post("delete_answer_proof", { answer, file }, toast)
/** Sample stock count of a location: add a row, or edit one (`count`); delete. Both return the location's rows;
 * the dialog shows the server message itself. */
export const saveSampleCount = (name, supplier, { lot_number, item_description, uom, physical_qty, system_qty, remarks }, count = null) =>
	api.post("save_sample_count", { name, supplier, lot_number, item_description, uom, physical_qty, system_qty, remarks, count: count || undefined })
export const deleteSampleCount = (name, supplier, count) => api.post("delete_sample_count", { name, supplier, count }, toast)
/** Close and reopen return the checklist; a refused close names what is missing in its message. Reopen needs a reason. */
export const closeLocation = (name, supplier) => api.post("close_location", { name, supplier }, toast)
export const reopenLocation = (name, supplier, reason) => api.post("reopen_location", { name, supplier, reason }, toast)
/** A started audit's open location that could not be audited; the reason is required. */
export const markLocationNotAudited = (name, supplier, reason) => api.post("mark_location_not_audited", { name, supplier, reason }, toast)

/** One location's report letter as data for the report page; the page's loader shows the error. */
export const getLocationReport = (name, supplier) => api.get("get_location_report", { name, supplier })

/** The report letter as a PDF: one location, or every location the user may see. */
export function getInventoryReportUrl(name, supplier) {
	const params = new URLSearchParams({ name })
	if (supplier) params.set("supplier", supplier)
	return `/api/method/${AUDIT_MODULE}.get_inventory_report_pdf?${params}`
}
export function getInventoryReportFilename(period, locationName) {
	return `Physical Stock Verification ${[period, locationName || "All Locations"].filter(Boolean).join(" ")}.pdf`.replace(/[\\/:*?"<>|]+/g, "-")
}
export function downloadInventoryReport({ name, supplier, period, locationName }, options) {
	return saveFile(getInventoryReportUrl(name, supplier), getInventoryReportFilename(period, locationName), options)
}

/** Settings: audit levels and their checklist questions. */
export const getAuditLevels = () => api.get("get_audit_levels", {}, toast)
export const getAuditLevel = (name) => api.get("get_audit_level", { name }, toast)
/** The dialog shows the server message (e.g. a duplicate level number) itself. */
export const saveAuditLevel = ({ name, level_no, level_name, description, is_active }) =>
	api.post("save_audit_level", { name: name || undefined, level_no, level_name, description, is_active: is_active ? 1 : 0 })
export const saveAuditLevelQuestions = (name, questions) => api.post("save_audit_level_questions", { name, questions: JSON.stringify(questions) }, toast)

/** Settings > Process: the audit processes (EYP Audit Process, named by Process Name). */
export const getAuditProcesses = () => api.get("get_audit_processes", { page_length: 500 }, toast)
/** The dialog shows the server message (e.g. a duplicate process name) itself. */
export const createAuditProcess = ({ process_name, description }) => api.post("create_audit_process", { process_name, description })

/** Audit > Process: process audits (a process of a department over a period) and their findings. */
export const processAuditsApi = api.listPair("get_process_audits")
/** The dialog shows the server message itself. */
export const createProcessAudit = ({ process, department, from_date, to_date }) => api.post("create_process_audit", { process, department, from_date, to_date })
/** The detail dialog's loader shows the error. */
export const getProcessAudit = (name) => api.get("get_process_audit", { name })
export const closeProcessAudit = (name) => api.post("close_process_audit", { name }, toast)
/** New finding without `name`; with `name` an edit or a status change (`{ status, action_taken }`). The caller shows
 * the server message. Returns the finding. */
export const saveFinding = (process_audit, finding, name = null) =>
	api.post("save_finding", { process_audit, finding: JSON.stringify(finding), name: name || undefined })
/** Responsible users of a finding: enabled YRP Staff users as `{ value, label, description }`, for MultiLinkInput's `search`. */
export const searchFindingStaff = (txt, { signal } = {}) => api.get("search_finding_staff", { txt }, { signal })
/** The finding dialog's loader shows the error. */
export const getFinding = (name) => api.get("get_finding", { name })
/** Add comment on a question (EYP Inventory Audit Answer) or a finding (EYP Audit Finding): typed text, or a voice note
 * whose English text the server adds later. Returns `{ comments }`. */
export function addAuditComment(doctype, name, { content, file } = {}) {
	const form = new FormData()
	form.append("doctype", doctype)
	form.append("name", name)
	if (file) form.append("file", file, file.name)
	else form.append("content", content)
	return api.post("add_audit_comment", form, UPLOAD)
}
/** Its author's (or a System Manager's) edit. Returns `{ comments }`. */
export const editAuditComment = (name, content) => api.post("edit_audit_comment", { name, content }, toast)
export const deleteAuditComment = (name) => api.post("delete_audit_comment", { name }, toast)
/** Process tab dashboard; the tab shows the error. */
export const getProcessDashboard = ({ from_date, to_date, department, process } = {}) =>
	api.get("get_process_dashboard", { from_date, to_date, department: department || undefined, process: process || undefined })

/** A process audit or a finding as a PDF in its print format. */
const PDF_METHODS = { "EYP Process Audit": "get_process_audit_pdf", "EYP Audit Finding": "get_finding_pdf" }
export function downloadPrint(doctype, name, options) {
	const url = `/api/method/${AUDIT_MODULE}.${PDF_METHODS[doctype]}?${new URLSearchParams({ name })}`
	return saveFile(url, `${name}.pdf`.replace(/[\\/:*?"<>|]+/g, "-"), options)
}

/** Audit > Fixed Assets: verifications of the fixed asset register, location by location. */
export const assetVerificationsApi = api.listPair("get_asset_verifications")
/** The dialog shows the server message (e.g. another verification still open) itself. */
export const createAssetVerification = (title) => api.post("create_asset_verification", { title })
/** Upload assets: the register .xlsx as a multipart upload (field `file`). Returns `{ created, updated, skipped }`;
 * the dialog shows the server message itself. */
export function importFixedAssets(file) {
	const form = new FormData()
	form.append("file", file, file.name)
	return api.post("import_fixed_assets", form, { timeout: 300_000 })
}
/** The detail dialog's and pages' loaders show the error. */
export const getAssetVerification = (name) => api.get("get_asset_verification", { name })
export const getAssetLocations = (txt, { include_in_transit = 0, include_groups = 0 } = {}) =>
	api.get("get_asset_locations", { txt, include_in_transit, include_groups }, toast)
export const getAssetLocationDetails = (txt) => api.get("get_asset_location_details", { txt }, toast)
export const saveAssetLocationPrefix = (location, code_prefix) =>
	api.post("save_asset_location_prefix", { location, code_prefix })
export const createAssetLocation = ({ location_name, parent_location, is_group = 0, code_prefix }) =>
	api.post("create_asset_location", {
		location_name,
		parent_location: parent_location || undefined,
		is_group: is_group ? 1 : 0,
		code_prefix: code_prefix || undefined,
	})
export const getAssetTypes = (only_active = 0) => api.get("get_asset_types", { only_active }, toast)
export const saveAssetType = ({ name, type_name, code_prefix, is_active }) =>
	api.post("save_asset_type", {
		name: name || undefined,
		type_name,
		code_prefix,
		is_active: is_active ? 1 : 0,
	})
export const getAssetLocationAssets = (name, location, txt) =>
	api.get("get_asset_location_assets", { name, location, txt: txt || undefined })
/** Found, Not Found, Moved (with `new_location`), Damaged / Scrap, or blank/Pending (details-only) for one asset. Returns the asset row. */
export const saveAssetResult = (
	name,
	item,
	{ result = "", new_location, condition, found_qty, remark, tag_check, corrections },
) =>
	api.post(
		"save_asset_result",
		{
			name,
			item,
			result: result ?? "",
			new_location: new_location || undefined,
			condition: condition || undefined,
			found_qty: found_qty ?? undefined,
			remark: remark ?? undefined,
			tag_check: tag_check || undefined,
			corrections: corrections ? JSON.stringify(corrections) : undefined,
		},
		toast,
	)
/** Reset a verification item's saved result back to Pending (unprocessed). Returns the asset row. */
export const clearAssetResult = (name, item) => api.post("clear_asset_result", { name, item }, toast)
/** Add a new physical asset on the floor during verification (photo mandatory, server auto-code). */
export async function addNewFixedAsset({
	name,
	location,
	asset_type,
	asset_name,
	file,
	make,
	model,
	serial_no,
	qty,
	condition,
	remark,
	asset_value,
}) {
	const ready = await optimizePhotoFile(file)
	const form = new FormData()
	form.append("name", name)
	form.append("location", location)
	form.append("asset_type", asset_type)
	form.append("asset_name", asset_name)
	form.append("file", ready, ready.name)
	if (make) form.append("make", make)
	if (model) form.append("model", model)
	if (serial_no) form.append("serial_no", serial_no)
	if (qty != null) form.append("qty", String(qty))
	if (condition) form.append("condition", condition)
	if (remark) form.append("remark", remark)
	if (asset_value != null && asset_value !== "") form.append("asset_value", String(asset_value))
	return api.post("add_new_fixed_asset", form, UPLOAD)
}
/** Append a proof photo to one verification item (multipart field `file`). Returns the asset row. */
export async function addAssetPhoto(name, item, file) {
	const ready = await optimizePhotoFile(file)
	const form = new FormData()
	form.append("name", name)
	form.append("item", item)
	form.append("file", ready, ready.name)
	return api.post("add_asset_photo", form, UPLOAD)
}
/** Delete one proof photo from an open verification item. Returns the asset row. */
export const deleteAssetPhoto = (name, item, { file, file_url } = {}) =>
	api.post("delete_asset_photo", { name, item, file: file || undefined, file_url: file_url || undefined }, toast)
/** Promote a verification proof photo to be the asset's main thumbnail. Returns the asset row. */
export const setAssetThumbnailFromPhoto = (name, item, { file, file_url } = {}) =>
	api.post(
		"set_asset_thumbnail_from_photo",
		{ name, item, file: file || undefined, file_url: file_url || undefined },
		toast,
	)
export const closeAssetVerification = (name) => api.post("close_asset_verification", { name }, toast)
export const getAssetVerificationReport = (name) => api.get("get_asset_verification_report", { name })

/** Audit > Asset Summary & Asset Register. */
export const getFixedAssetSummary = () => api.get("get_fixed_asset_summary")
export const fixedAssetsApi = api.listPair("get_fixed_assets")
/** The detail dialog's loader shows the error. */
export const getFixedAsset = (name) => api.get("get_fixed_asset", { name })
/** Asset Register: create a fixed asset manually (optional thumbnail `file`). */
export async function createFixedAsset({
	asset_type,
	location,
	asset_name,
	asset_code,
	make,
	model,
	serial_no,
	year_of_purchase,
	qty,
	condition,
	mapping_status,
	description,
	machine_type,
	hsn_code,
	asset_value,
	vendor,
	invoice_no,
	invoice_date,
	voucher_no,
	file,
}) {
	const form = new FormData()
	form.append("asset_type", asset_type)
	form.append("location", location)
	form.append("asset_name", asset_name)
	const optional = {
		asset_code,
		make,
		model,
		serial_no,
		year_of_purchase,
		qty,
		condition,
		mapping_status,
		description,
		machine_type,
		hsn_code,
		asset_value,
		vendor,
		invoice_no,
		invoice_date,
		voucher_no,
	}
	for (const [k, v] of Object.entries(optional)) {
		if (v != null && v !== "") form.append(k, String(v))
	}
	if (file) {
		const ready = await optimizePhotoFile(file)
		form.append("file", ready, ready.name)
	}
	return api.post("create_fixed_asset", form, UPLOAD)
}
/** Asset Register: update an existing fixed asset (Accounts Manager / System Manager). */
export const updateFixedAsset = (name, fields) => api.post("update_fixed_asset", { name, ...fields }, toast)
/** Asset Register: permanently delete a fixed asset (System Manager / Administrator only). */
export const deleteFixedAsset = (name) => api.post("delete_fixed_asset", { name }, toast)
/** Upload or replace the thumbnail image on a fixed asset. */
export async function uploadFixedAssetImage(name, file) {
	const ready = await optimizePhotoFile(file)
	const form = new FormData()
	form.append("name", name)
	form.append("file", ready, ready.name)
	return api.post("upload_fixed_asset_image", form, UPLOAD)
}
/** Delete the main thumbnail image on a fixed asset. */
export const deleteFixedAssetImage = (name) => api.post("delete_fixed_asset_image", { name }, toast)
/** Download Excel: 5-sheet workbook (Summary, Register, Location Changes, Transfers, New Assets). */
export function downloadFixedAssets({ filters = [], search = "" } = {}, options) {
	const params = new URLSearchParams({ filters: JSON.stringify(filters) })
	if (search) params.set("search", search)
	const url = `/api/method/${AUDIT_MODULE}.export_fixed_assets?${params}`
	return saveFile(url, `Fixed Asset Register ${new Date().toISOString().slice(0, 10)}.xlsx`, options)
}

/** Audit > Asset Transfers: multi-item Transfer DC / GRN and Outward Disposal DC. */
export const assetMovementsApi = api.listPair("get_asset_movements")
export const getAssetMovement = (name) => api.get("get_asset_movement", { name })
export const searchTransferableAssets = (source_location, txt = "") =>
	api.get("search_transferable_assets", { source_location, txt: txt || undefined }, toast)
export const createAssetMovement = ({
	purpose,
	source_location,
	target_location,
	items,
	receiver_name,
	reason,
	remarks,
	transaction_date,
}) =>
	api.post("create_asset_movement", {
		purpose,
		source_location,
		target_location: target_location || undefined,
		items: JSON.stringify(items),
		receiver_name: receiver_name || undefined,
		reason,
		remarks: remarks || undefined,
		transaction_date: transaction_date || undefined,
	})
export const confirmAssetGrn = (name, { target_location, item_names } = {}) =>
	api.post(
		"confirm_asset_grn",
		{
			name,
			target_location: target_location || undefined,
			item_names: item_names ? JSON.stringify(item_names) : undefined,
		},
		toast,
	)
export const cancelAssetMovement = (name, reason) => api.post("cancel_asset_movement", { name, reason }, toast)
export function downloadAssetMovementPdf(name, options) {
	const url = `/api/method/${AUDIT_MODULE}.get_asset_movement_pdf?${new URLSearchParams({ name })}`
	return saveFile(url, `${name}.pdf`.replace(/[\\/:*?"<>|]+/g, "-"), options)
}
