import { computed } from "vue"
import { useRoute, useRouter } from "vue-router"
import { parseFilters, serializeFilters } from "@/components/list/filters"

/** Report filters kept in the URL next to the workspace `tab`; defaults stay out of the URL. */
export function useReportQuery(config) {
	const route = useRoute()
	const router = useRouter()
	const filters = computed(() => parseFilters(config.filters, route.query))

	function setFilters(values) {
		const kept = route.query.tab ? { tab: route.query.tab } : {}
		return router.replace({ query: { ...kept, ...serializeFilters(config.filters, values) } })
	}

	return { filters, setFilters }
}
