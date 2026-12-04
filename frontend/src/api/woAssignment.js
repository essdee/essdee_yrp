import { callMethod } from "./frappe.js"

const METHOD = "essdee_yrp.wo_assignment.web"

export const getWoAssignmentListCapabilities = () => callMethod(`${METHOD}.get_list_capabilities`)
export const getWoAssignmentTracker = (filters) => callMethod(`${METHOD}.get_tracker`, { filters })
export const getWoAssignmentDefaults = () => callMethod(`${METHOD}.get_defaults`)
export const getWoAssignmentWorkspace = (name) => callMethod(`${METHOD}.get_workspace`, { name })
export const getWoAssignmentLotGrid = (lot, processName, name, supplier, assignmentDate) => callMethod(`${METHOD}.get_lot_grid`, { lot, process_name: processName, name: name || null, supplier: supplier || null, assignment_date: assignmentDate || null })
export const saveWoAssignment = (values, name, expectedModified, submit = 0) => callMethod(`${METHOD}.save_assignment`, { values, name, expected_modified: expectedModified, submit })
export const cancelWoAssignment = (name, expectedModified) => callMethod(`${METHOD}.cancel_assignment`, { name, expected_modified: expectedModified })
export const deleteWoAssignment = (name, expectedModified) => callMethod(`${METHOD}.delete_assignment`, { name, expected_modified: expectedModified })
export const createAssignmentWorkOrder = (name, lotRow, values) => callMethod(`${METHOD}.create_work_order`, { name, lot_row: lotRow, values })
export const createAssignmentBulkWorkOrder = (name, values) => callMethod(`${METHOD}.create_bulk_work_order`, { name, values })
export const closeWoAssignmentLines = (name, lotRows, reason) => callMethod(`${METHOD}.close_lines`, { name, lot_rows: lotRows, reason })
