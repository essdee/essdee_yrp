/** Client checks and payloads for the Rework Details actions. */

function outOfRange(value, pending) {
	const number = Number(value || 0)
	return !Number.isFinite(number) || number < 0 || number > Number(pending || 0)
}

/** Reworked pieces the server still accepts: pending minus the saved Rejection. */
export function reworkMax(item) {
	return Math.max(0, Number(item.rework_qty || 0) - Number(item.saved_rejected || 0))
}

/** Server rule: Reworked + saved Rejection must not exceed pending. */
export function reworkOverPendingError(item, sizeField) {
	const rework = Number(item.rework || 0)
	const rejection = Number(item.saved_rejected || 0)
	if (rework <= 0 || rework <= reworkMax(item)) return ""
	const size = sizeField && item[sizeField] ? ` for ${item[sizeField]}` : ""
	return `Reworked (${rework}) + Rejection (${rejection})${size} cannot exceed pending ${Number(item.rework_qty || 0)}. Lower the Rejection and click Update Rejection Qty first.`
}

export function reworkRowsError(items, requireRework = false, sizeField = "") {
	for (const item of items || []) {
		if (outOfRange(item.rejected, item.rework_qty)) return "Rejected quantity must be between 0 and the pending quantity."
		if (outOfRange(item.rework, item.rework_qty)) return "Reworked quantity must be between 0 and the pending quantity."
		const overPending = requireRework && reworkOverPendingError(item, sizeField)
		if (overPending) return overPending
	}
	if (requireRework && !(items || []).some((item) => Number(item.rework) > 0)) return "Enter at least one Reworked quantity."
	return ""
}

export function rowTotal(values, sizes) {
	return (sizes || []).reduce((sum, size) => sum + (Number(values?.[size]) || 0), 0)
}

export function groupRowInputs(row, sizes) {
	return {
		rejection: Object.fromEntries(sizes.map((size) => [size, Number(row.rejection?.[size]) || 0])),
		rework: Object.fromEntries(sizes.map((size) => [size, 0])),
	}
}

export function groupRowPayload(row, inputs, sizeField, mode) {
	return (row.items || []).map((item) => {
		const size = item[sizeField]
		if (mode === "rework") return { ...item, rework: Number(inputs.rework[size]) || 0 }
		return { ...item, rejected: Number(inputs.rejection[size] ?? item.rejected) || 0 }
	})
}
