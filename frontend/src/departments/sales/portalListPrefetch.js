/** One-shot TTL prefetch cache for Sales portal list & preloadCount calls started in parallel with route mount. */

const PREFETCH_TTL_MS = 15_000
const listCache = new Map()
const countCache = new Map()

export function makeListPrefetchKey(listKey, tabKey, args) {
	return `${listKey}:${tabKey}:${JSON.stringify(args)}`
}

function makeCountPrefetchKey(listKey, tabKey) {
	return `${listKey}:${tabKey}`
}

export function seedListPrefetch(listKey, tabKey, args, promise) {
	if (!listKey || !tabKey || !promise) return
	const key = makeListPrefetchKey(listKey, tabKey, args)
	// Suppress unhandled rejection if navigation is cancelled before ListView consumes the prefetch.
	Promise.resolve(promise).catch(() => {})
	listCache.set(key, { promise, expiresAt: Date.now() + PREFETCH_TTL_MS })
}

export function takeListPrefetch(listKey, tabKey, args) {
	const key = makeListPrefetchKey(listKey, tabKey, args)
	const entry = listCache.get(key)
	if (!entry) return null
	listCache.delete(key)
	if (entry.expiresAt < Date.now()) return null
	return entry.promise
}

export function seedCountPrefetch(listKey, tabKey, promise) {
	if (!listKey || !tabKey || !promise) return
	const key = makeCountPrefetchKey(listKey, tabKey)
	Promise.resolve(promise).catch(() => {})
	countCache.set(key, { promise, expiresAt: Date.now() + PREFETCH_TTL_MS })
}

export function takeCountPrefetch(listKey, tabKey) {
	const key = makeCountPrefetchKey(listKey, tabKey)
	const entry = countCache.get(key)
	if (!entry) return null
	countCache.delete(key)
	if (entry.expiresAt < Date.now()) return null
	return entry.promise
}

export function clearListPrefetch() {
	listCache.clear()
	countCache.clear()
}
