import { computed, shallowRef, watch } from "vue"
import { validateFilters } from "@/components/list/filters"
import { useReportQuery } from "@/components/report/useReportQuery"
import { useReportRun } from "@/components/report/useReportRun"
import { toReportFilters } from "@/components/report/view"

const LOADING = new Set(["submitting", "queued", "running", "loading"])

/** One Sales Rep performance run on the shared URL filters (plus `fixed`, e.g. the detail's person); it
 * re-runs whenever they change. Only the result's tiles and chart are read, never its rows; the last
 * result stays shown while a new run loads, as Fusion's store does. */
export function useSalesRepRun(config, fixed = () => ({})) {
	const { filters: values, setFilters } = useReportQuery(config)
	const { state, run } = useReportRun(config.key)
	const result = shallowRef(null)
	const invalid = computed(() => validateFilters(config.filters, values.value))
	const isLoading = computed(() => LOADING.has(state.status))
	const error = computed(() => invalid.value || (state.status === "failed" ? state.error?.message || "Failed to load the summary" : ""))

	function start(options) {
		if (!invalid.value) run({ ...toReportFilters(config.filters, values.value), ...fixed() }, options)
	}

	watch(() => JSON.stringify([values.value, fixed()]), () => start(), { immediate: true })
	watch(
		() => state.status,
		(status) => {
			if (status === "ready") result.value = state.result
		},
	)
	return { values, setFilters, result, isLoading, error, invalid, start }
}
