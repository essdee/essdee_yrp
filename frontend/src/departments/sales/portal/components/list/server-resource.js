import { reactive } from "vue"
import { notifyError } from "@/api/notify"
import { invalidatePrefetches, takeListPrefetch } from "../../../portalListPrefetch.js"
import { getServerArgs } from "./query"

/** Desk list's `count_upper_bound`: a count that reaches it reads `1000+`; `config.countUpperBound` sets a list's own (Fusion packing slips: 501 reads `500+`). */
export const COUNT_UPPER_BOUND = 1001

/** The first page holds every matching row (an unpaged tab, or fewer rows than a page), so its length is the count. */
export function isWholeList({ start, page_length: pageLength }, rows) {
	return !start && (!pageLength || rows.length < pageLength)
}

/**
 * A list read through one backend API per tab and its count twin: `tab.api(args, { signal })` returns a page
 * of rows, `tab.count(args, { signal })` the count of the same filters. Like the desk list, the count loads
 * after the rows and only again when the tab or filters change, and not at all when the first page holds the whole
 * list. Server-search lists include search text in both the page and count requests.
 */
export function createServerListResource(config) {
	const state = reactive({ rows: [], total: null, isApproximate: false, counts: {}, isLoading: false, isCounting: false, hasLoaded: false, error: null })
	let controller = null
	let countedKey = null
	let counted = null

	function fail(error, signal) {
		if (signal.aborted) return
		state.error = error
		notifyError(error)
	}

	function setTotal(tab, total) {
		state.total = total
		state.counts = { [tab.key]: total }
	}

	/** `limit` 0 asks for the exact count, as a click on the desk list's estimated count does. A failed count
	 * only toasts and keeps the rows (Fusion); with no count to keep, the next load counts again. */
	async function loadCount(tab, { filters, search }, signal, limit = config.countUpperBound ?? COUNT_UPPER_BOUND) {
		counted = { tab, filters, search }
		state.isCounting = true
		try {
			const count = await tab.count({ filters, limit, ...(search !== undefined ? { search } : {}) }, { signal })
			if (signal.aborted) return
			state.isApproximate = Boolean(limit) && count === limit
			setTotal(tab, state.isApproximate ? limit - 1 : count)
		} catch (error) {
			if (signal.aborted) return
			if (state.total === null) countedKey = null
			notifyError(error)
		} finally {
			if (!signal.aborted) state.isCounting = false
		}
	}

	/** `recount` (Reload, or a change made in a detail dialog) asks for the count again, as a desk refresh does. */
	async function load(query, { page = 1, recount = false, search = "" } = {}) {
		if (recount || config.recountOnLoad) countedKey = null
		if (recount) invalidatePrefetches()
		controller?.abort()
		controller = new AbortController()
		const { signal } = controller
		const tab = config.tabs.find((item) => item.key === query.tab)
		const args = getServerArgs(config, query, { page, search })
		const countKey = JSON.stringify([tab.key, args.filters, args.search])
		state.isLoading = true
		state.isCounting = false
		state.error = null
		try {
			const prefetched = !recount ? takeListPrefetch(config.key, tab.key, args) : null
			let rows = prefetched ? await prefetched : null
			if (signal.aborted) return
			if (rows === null) rows = await tab.api(args, { signal })
			if (signal.aborted) return
			state.rows = rows
			state.hasLoaded = true
			if (countKey === countedKey) return
			countedKey = countKey
			state.total = null
			state.isApproximate = false
			if (isWholeList(args, rows)) setTotal(tab, rows.length)
			else await loadCount(tab, args, signal)
		} catch (error) {
			fail(error, signal)
		} finally {
			if (!signal.aborted) state.isLoading = false
		}
	}

	/** Fusion's "Load exact count" (desk: click the estimated count): count the shown tab's filters in full. */
	function loadExactCount() {
		if (!counted || !state.isApproximate || state.isCounting) return
		return loadCount(counted.tab, counted, controller.signal, 0)
	}

	function abort() {
		controller?.abort()
		countedKey = null
	}

	return { state, load, loadExactCount, abort }
}
