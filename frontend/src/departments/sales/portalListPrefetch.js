/** Navigation- and write-scoped one-shot prefetch store for Sales portal initial/workspace list & preloadCount loads.
 * Shares a window slot with standalone `salesEarlyPrefetch` so requests started during HTML parse
 * are consumed seamlessly by `createServerListResource` and `WorkspacePage` without duplicate fetches,
 * while guaranteeing no unconsumed prefetch outlives its navigation and no pre-write response is ever shown after a write. */

const PREFETCH_TTL_MS = 15_000
const GLOBAL_SLOT = "__salesPortalEarlyPrefetch"

const fallbackStore = { list: new Map(), count: new Map(), writeSeq: 0, navId: 0 }

function normalizeStore(store) {
	if (!(store.list instanceof Map)) store.list = new Map()
	if (!(store.count instanceof Map)) store.count = new Map()
	if (typeof store.writeSeq !== "number") store.writeSeq = 0
	if (typeof store.navId !== "number") store.navId = 0
	return store
}

function getStore() {
	if (typeof globalThis.window === "undefined") return normalizeStore(fallbackStore)
	if (!globalThis.window[GLOBAL_SLOT]) {
		globalThis.window[GLOBAL_SLOT] = { list: new Map(), count: new Map(), writeSeq: 0, navId: 0 }
	}
	return normalizeStore(globalThis.window[GLOBAL_SLOT])
}

export function makeListPrefetchKey(listKey, tabKey, args) {
	return `${listKey}:${tabKey}:${JSON.stringify(args)}`
}

function makeCountPrefetchKey(listKey, tabKey) {
	return `${listKey}:${tabKey}`
}

export function getPrefetchWriteSeq() {
	return getStore().writeSeq
}

export function getPrefetchNavId() {
	return getStore().navId
}

/** Start a router navigation's prefetch lifecycle.
 * - On initial page load (`isInitial: true`), adopts still-valid `salesEarlyPrefetch` (`navId === 0`) entries.
 * - On any subsequent navigation, immediately drops every unconsumed list and count prefetch. */
export function beginPrefetchNavigation({ isInitial = false } = {}) {
	const store = getStore()
	const nextNavId = store.navId + 1
	store.navId = nextNavId

	if (!isInitial) {
		store.list.clear()
		store.count.clear()
		return nextNavId
	}

	const now = Date.now()
	for (const bucket of [store.list, store.count]) {
		for (const [key, entry] of bucket.entries()) {
			const entryNav = entry?.navId ?? 0
			const entrySeq = entry?.writeSeq ?? 0
			if (entryNav === 0 && entrySeq === store.writeSeq && entry.expiresAt >= now) {
				entry.navId = nextNavId
				entry.writeSeq = store.writeSeq
			} else {
				bucket.delete(key)
			}
		}
	}
	return nextNavId
}

export function expirePrefetchesForNav(navId) {
	if (typeof navId !== "number") return
	const store = getStore()
	for (const bucket of [store.list, store.count]) {
		for (const [key, entry] of bucket.entries()) {
			if ((entry?.navId ?? 0) <= navId) bucket.delete(key)
		}
	}
}

/** Finish a navigation: cancelled/failed navigations clear immediately; committed navigations
 * drop any unconsumed entries on the next macrotask right after Vue's mount flush. */
export function finishPrefetchNavigation(navId, { cancelled = false } = {}) {
	if (typeof navId !== "number") return
	if (cancelled) {
		expirePrefetchesForNav(navId)
		return
	}
	if (typeof globalThis.setTimeout === "function") {
		globalThis.setTimeout(() => expirePrefetchesForNav(navId), 0)
	} else {
		expirePrefetchesForNav(navId)
	}
}

/** Invalidate all pending and in-flight prefetches (called on every non-GET portal call, realtime refresh, and recount). */
export function invalidatePrefetches() {
	const store = getStore()
	store.writeSeq += 1
	store.list.clear()
	store.count.clear()
}

export function hasListPrefetch(listKey, tabKey, args) {
	if (!listKey || !tabKey) return false
	const store = getStore()
	const entry = store.list.get(makeListPrefetchKey(listKey, tabKey, args))
	return Boolean(entry && entry.expiresAt >= Date.now() && (entry.writeSeq ?? 0) === store.writeSeq)
}

export function seedListPrefetch(listKey, tabKey, args, promise, options = {}) {
	if (!listKey || !tabKey || !promise) return
	const store = getStore()
	const key = makeListPrefetchKey(listKey, tabKey, args)
	const navId = typeof options.navId === "number" ? options.navId : store.navId
	const writeSeq = typeof options.writeSeq === "number" ? options.writeSeq : store.writeSeq
	// Suppress unhandled rejection if navigation is cancelled before ListView consumes the prefetch.
	Promise.resolve(promise).catch(() => {})
	store.list.set(key, { promise, expiresAt: Date.now() + PREFETCH_TTL_MS, navId, writeSeq })
}

export function takeListPrefetch(listKey, tabKey, args) {
	const store = getStore()
	const key = makeListPrefetchKey(listKey, tabKey, args)
	const entry = store.list.get(key)
	if (!entry) return null
	store.list.delete(key)
	const entryWriteSeq = entry.writeSeq ?? 0
	if (entry.expiresAt < Date.now() || entryWriteSeq !== store.writeSeq) return null
	return Promise.resolve(entry.promise).then((value) => (store.writeSeq === entryWriteSeq ? value : null))
}

export function hasCountPrefetch(listKey, tabKey) {
	if (!listKey || !tabKey) return false
	const store = getStore()
	const entry = store.count.get(makeCountPrefetchKey(listKey, tabKey))
	return Boolean(entry && entry.expiresAt >= Date.now() && (entry.writeSeq ?? 0) === store.writeSeq)
}

export function seedCountPrefetch(listKey, tabKey, promise, options = {}) {
	if (!listKey || !tabKey || !promise) return
	const store = getStore()
	const key = makeCountPrefetchKey(listKey, tabKey)
	const navId = typeof options.navId === "number" ? options.navId : store.navId
	const writeSeq = typeof options.writeSeq === "number" ? options.writeSeq : store.writeSeq
	Promise.resolve(promise).catch(() => {})
	store.count.set(key, { promise, expiresAt: Date.now() + PREFETCH_TTL_MS, navId, writeSeq })
}

export function takeCountPrefetch(listKey, tabKey) {
	const store = getStore()
	const key = makeCountPrefetchKey(listKey, tabKey)
	const entry = store.count.get(key)
	if (!entry) return null
	store.count.delete(key)
	const entryWriteSeq = entry.writeSeq ?? 0
	if (entry.expiresAt < Date.now() || entryWriteSeq !== store.writeSeq) return null
	return Promise.resolve(entry.promise).then((value) => (store.writeSeq === entryWriteSeq ? value : null))
}

export function clearListPrefetch() {
	const store = getStore()
	store.list.clear()
	store.count.clear()
}

export function resetPrefetchStateForTests() {
	const store = getStore()
	store.list.clear()
	store.count.clear()
	store.writeSeq = 0
	store.navId = 0
}
