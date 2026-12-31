/** Pages to offer; past an approximate (`1000+`) total a full page always allows the next one. */
export function getPageCount(total, pageLength, { isApproximate = false, page = 1, shown = 0, countBounded = false } = {}) {
	const count = Math.max(1, Math.ceil((total ?? 0) / pageLength))
	return isApproximate && !countBounded ? Math.max(count, shown === pageLength ? page + 1 : page) : count
}

/** Fusion paginator text, `1-50 of 2090`; an approximate total reads `of 1000+`, an unknown one shows only the range. */
export function getRangeText({ page, pageLength, shown, total, isApproximate, countBounded }) {
	const first = shown ? (page - 1) * pageLength + 1 : 0
	const last = shown ? first + shown - 1 : 0
	if (total === null || total === undefined) return `${first}-${last}`
	if (countBounded) {
		return `${total ? Math.min((page - 1) * pageLength + 1, total) : 0}-${Math.min(page * pageLength, total)} of ${total}${isApproximate ? "+" : ""}`
	}
	return `${first}-${last} of ${total}${isApproximate ? "+" : ""}`
}

export function clampPage(value, pageCount) {
	const page = Math.trunc(Number(value))
	if (!Number.isFinite(page)) return 1
	return Math.min(Math.max(page, 1), pageCount)
}
