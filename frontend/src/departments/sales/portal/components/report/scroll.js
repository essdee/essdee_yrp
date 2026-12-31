export const MAX_SCROLL_HEIGHT = 8_000_000

/**
 * Scaled scrolling: browsers cap an element height, so the scroll area stays at most `maxHeight` tall
 * and its scroll position maps proportionally onto the real row offset.
 */
export function getScrollModel({ rowCount, rowHeight, viewportHeight, maxHeight = MAX_SCROLL_HEIGHT }) {
	const realHeight = rowCount * rowHeight
	const height = Math.min(realHeight, maxHeight)
	const isScaled = realHeight > height && height > viewportHeight
	const ratio = isScaled ? (realHeight - viewportHeight) / (height - viewportHeight) : 1
	return { realHeight, height, ratio }
}

/** Rows to render for a scroll position, and the content offset of the first one.
 * A position past the end (the row count just shrank) counts as the end, so rows stay inside the area. */
export function getRowWindow({ scrollTop: position, viewportHeight, rowCount, rowHeight, model, overscan = 6 }) {
	const scrollTop = Math.min(position, Math.max(0, model.height - viewportHeight))
	const realTop = Math.min(scrollTop * model.ratio, Math.max(0, model.realHeight - viewportHeight))
	const start = Math.max(0, Math.floor(realTop / rowHeight) - overscan)
	const end = Math.min(rowCount, Math.ceil((realTop + viewportHeight) / rowHeight) + overscan)
	return { start, end, offset: scrollTop - realTop + start * rowHeight }
}

/** The scroll position that shows `row` at the top. */
export function getScrollTop(row, rowHeight, model) {
	return (row * rowHeight) / model.ratio
}
