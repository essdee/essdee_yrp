export const HOVER_SHOW_DELAY = 1000
export const HOVER_HIDE_DELAY = 150
const SCROLL_QUIET_MS = 200

const pendingShows = new Set()
let lastScrollAt = -Infinity
let listening = false

/** Marks a scroll now and cancels every pending show; bound to window scroll and wheel. */
export function notifyScroll() {
	lastScrollAt = Date.now()
	pendingShows.forEach((cancel) => cancel())
}

function listenForScroll() {
	if (listening || typeof window === "undefined") return
	listening = true
	window.addEventListener("scroll", notifyScroll, { capture: true, passive: true })
	window.addEventListener("wheel", notifyScroll, { capture: true, passive: true })
}

export const isScrolling = (now = Date.now()) => now - lastScrollAt < SCROLL_QUIET_MS

/**
 * Hover cards of the T&A views: `show(open)` runs `open` once the pointer has rested `showDelay` ms, never while
 * scrolling (a scroll or wheel cancels it); `hide(close)` runs `close` after a short grace so the pointer can reach the card.
 */
export function createHoverIntent({ showDelay = HOVER_SHOW_DELAY, hideDelay = HOVER_HIDE_DELAY } = {}) {
	let showTimer = null
	let hideTimer = null
	const cancelShow = () => {
		clearTimeout(showTimer)
		pendingShows.delete(cancelShow)
	}
	const cancelHide = () => clearTimeout(hideTimer)
	listenForScroll()

	function show(open) {
		cancelHide()
		cancelShow()
		if (isScrolling()) return
		pendingShows.add(cancelShow)
		showTimer = setTimeout(() => {
			pendingShows.delete(cancelShow)
			if (!isScrolling()) open()
		}, showDelay)
	}

	function hide(close) {
		cancelShow()
		cancelHide()
		hideTimer = setTimeout(close, hideDelay)
	}

	const dispose = () => {
		cancelShow()
		cancelHide()
	}

	return { show, hide, cancelHide, dispose }
}
