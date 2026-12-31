import { computed } from "vue"
import { useRoute, useRouter } from "vue-router"

/** Fusion dialogs keep their identity in the URL, including browser Back/Forward. */
export function usePanelState(panel) {
	const route = useRoute()
	const router = useRouter()
	const name = computed(() => route.query.panel === panel ? String(route.query.document || "") : "")
	const open = computed({ get: () => Boolean(name.value), set: (value) => { if (!value) close() } })
	function show(document, action) {
		return router.push({ query: { ...route.query, panel, document, action } })
	}
	function close() {
		const { panel: _panel, document, action, ...query } = route.query
		return router.replace({ query })
	}
	return { name, open, show, close }
}
