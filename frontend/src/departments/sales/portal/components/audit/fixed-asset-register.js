/** Audit > Asset Register: an asset's latest verification as "Title · Result", "Title · Pending" while that
 * verification has not checked it, or "Never". */
export function formatLastVerified(row) {
	if (!row.last_verification) return "Never"
	return `${row.last_verification_title || row.last_verification} · ${row.last_result || "Pending"}`
}
