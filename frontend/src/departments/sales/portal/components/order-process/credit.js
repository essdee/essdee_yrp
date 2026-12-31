/** Fusion "Customer Credit Warning": the server message, else the generic block text. */
export function getCreditDialogMessage(permission, customer) {
	return permission?.message || `${customer} is blocked for Packing Slip creation by its current credit status.`
}

export function getCreditConfirmLabel(permission) {
	return permission?.requires_request ? "Raise Approval Request" : "Approve Once"
}

/** What Finish / Save does with a credit permission: warn and stop, open the dialog, or go on. */
export function getCreditStep(permission) {
	if (permission?.pending_request && permission?.requires_request) return "pending"
	if (permission?.requires_confirmation || permission?.requires_request) return "dialog"
	if (!permission?.allowed) return "blocked"
	return "allowed"
}
