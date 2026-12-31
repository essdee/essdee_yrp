import { onScopeDispose, ref, toValue } from "vue"
import { getSearchArgs, SEARCH_DELAY, searchLink, validateLink } from "./link-search"

function isAbort(error) {
	return error?.name === "AbortError"
}

/**
 * Desk Link field requests for one control: nothing on mount, an immediate search when the dropdown opens,
 * a debounced one while typing (cached results show at once), and validation of a typed value.
 * `props` carries `doctype`, `queryKey`, `filters`, `getQuery`, `values` and an optional custom `search(text, { signal })`.
 */
export function useLinkSearch(props, excludedValues = []) {
	const options = ref([])
	const isSearching = ref(false)
	const cache = new Map()
	let timer = null
	let controller = null

	function getArgs(txt, excluded = []) {
		return getSearchArgs({ doctype: props.doctype, txt, queryKey: props.queryKey, getQuery: props.getQuery, filters: props.filters, values: props.values, excludedValues: excluded })
	}

	function begin() {
		clearTimeout(timer)
		controller?.abort()
		controller = new AbortController()
		return controller.signal
	}

	async function run(txt) {
		const excluded = toValue(excludedValues)
		const args = getArgs(txt, excluded)
		const key = JSON.stringify(args)
		if (cache.has(key)) options.value = cache.get(key)
		const signal = begin()
		isSearching.value = true
		try {
			const results = props.search ? await props.search(txt, { signal }) : await searchLink(args, { signal })
			const rows = results.filter((row) => !excluded.includes(row.value))
			cache.set(key, rows)
			if (!signal.aborted) options.value = rows
		} catch (error) {
			if (!isAbort(error)) options.value = []
		} finally {
			if (!signal.aborted) isSearching.value = false
		}
	}

	function type(txt) {
		clearTimeout(timer)
		timer = setTimeout(() => run(txt ?? ""), SEARCH_DELAY)
	}

	/** The value's real name, or "" when it is not a valid choice; a pending search is cancelled first. */
	async function validate(value) {
		const signal = begin()
		isSearching.value = false
		return validateLink(getArgs(value), value, { search: props.search, signal })
	}

	function cancel() {
		clearTimeout(timer)
		controller?.abort()
	}

	onScopeDispose(cancel)

	return { options, isSearching, run, type, validate, cancel }
}
