import { computed, inject } from "vue"
import { useRoute, useRouter } from "vue-router"

/** The document named in a `/<list>/:name` or `/<workspace>/<tab>/:name` route, shown as a dialog over its page. */
export const DOCUMENT_CONTEXT = Symbol("portal-document-context")

export function useRouteDocument() {
	const context = inject(DOCUMENT_CONTEXT, null)
	if (context) return context
	const route = useRoute()
	const router = useRouter()
	const list = route.meta.list
	const name = computed(() => String(route.params.name ?? ""))

	function close() {
		const parent = route.matched.at(-2)
		const { document: _document, panel: _panel, action: _action, ...query } = route.query
		return router.replace({ name: parent?.name ?? list.key, query })
	}

	const isOpen = computed({
		get: () => Boolean(name.value),
		set: (open) => {
			if (!open) close()
		},
	})

	return { list, name, isOpen, close }
}
