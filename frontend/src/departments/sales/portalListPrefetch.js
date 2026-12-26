/** One-shot TTL prefetch cache for Sales portal list & preloadCount calls started in parallel with app/route mount.
 * Shares a window slot with the standalone `salesEarlyPrefetch` script so requests started during HTML parse
 * are consumed seamlessly by `createServerListResource` and `WorkspacePage` without duplicate fetches. */

const PREFETCH_TTL_MS = 15_000
const GLOBAL_SLOT = "__salesPortalEarlyPrefetch"

const fallbackStore = { list: new Map(), count: new Map() }

function getStore() {
	if (typeof globalThis.window === "undefined") return fallbackStore
	if (!globalThis.window[GLOBAL_SLOT]) {
		globalThis.window[GLOBAL_SLOT] = { list: new Map(), count: new Map() }
	}
	return globalThis.window[GLOBAL_SLOT]
}

export function makeListPrefetchKey(listKey, tabKey, args) {
	return `${listKey}:${tabKey}:${JSON.stringify(args)}`
}

function makeCountPrefetchKey(listKey, tabKey) {
	return `${listKey}:${tabKey}`
}

export function hasListPrefetch(listKey, tabKey, args) {
	if (!listKey || !tabKey) return false
	const entry = getStore().list.get(makeListPrefetchKey(listKey, tabKey, args))
	return Boolean(entry && entry.expiresAt >= Date.now())
}

export function seedListPrefetch(listKey, tabKey, args, promise) {
	if (!listKey || !tabKey || !promise) return
	const key = makeListPrefetchKey(listKey, tabKey, args)
	// Suppress unhandled rejection if navigation is cancelled before ListView consumes the prefetch.
	Promise.resolve(promise).catch(() => {})
	getStore().list.set(key, { promise, expiresAt: Date.now() + PREFETCH_TTL_MS })
}

export function takeListPrefetch(listKey, tabKey, args) {
	const store = getStore().list
	const key = makeListPrefetchKey(listKey, tabKey, args)
	const entry = store.get(key)
	if (!entry) return null
	store.delete(key)
	if (entry.expiresAt < Date.now()) return null
	return entry.promise
}

export function hasCountPrefetch(listKey, tabKey) {
	if (!listKey || !tabKey) return false
	const entry = getStore().count.get(makeCountPrefetchKey(listKey, tabKey))
	return Boolean(entry && entry.expiresAt >= Date.now())
}

export function seedCountPrefetch(listKey, tabKey, promise) {
	if (!listKey || !tabKey || !promise) return
	const key = makeCountPrefetchKey(listKey, tabKey)
	Promise.resolve(promise).catch(() => {})
	getStore().count.set(key, { promise, expiresAt: Date.now() + PREFETCH_TTL_MS })
}

export function takeCountPrefetch(listKey, tabKey) {
	const store = getStore().count
	const key = makeCountPrefetchKey(listKey, tabKey)
	const entry = store.get(key)
	if (!entry) return null
	store.delete(key)
	if (entry.expiresAt < Date.now()) return null
	return entry.promise
}

export function clearListPrefetch() {
	const store = getStore()
	store.list.clear()
	store.count.clear()
}
