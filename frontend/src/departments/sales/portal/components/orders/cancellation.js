/** Fusion orderCancellation.js; the server's Cancel Reason options (orders/cancellation.py). */
export const ORDER_CANCELLATION_REASONS = Object.freeze([
	"Cancelled by agent",
	"Cancelled by party",
	"Order Repetition",
	"Size ratio adjustment/ Carton adjustment",
	"Cancelled due to delay in goods receipt",
	"Late Payment",
	"Other",
])

/** Fusion OrderCloseRequestDialog / BulkOrderCancelDialog checks, in order; null when the form may be sent. */
export function getCancelFormError(form, commentsMessage) {
	if (!form.reason) return ["Reason required", "Select a cancellation reason."]
	if (!form.comments.trim()) return ["Comments required", commentsMessage]
	return null
}

/** Fusion's bulk cancel toast; orders with nothing cancellable (`skipped` by the server) are named apart. */
export function getBulkCancelMessage(names, skipped = []) {
	const added = `${names.length - skipped.length} pending orders were added.`
	return skipped.length ? `${added} Skipped (nothing to cancel): ${skipped.join(", ")}.` : added
}
