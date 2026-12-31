<template>
	<a v-if="target && canReadDoctype(doctype)" :href="target.href" :target="newTab ? '_blank' : undefined" :rel="newTab ? 'noopener' : undefined" class="document-link" @click="navigate"><slot>{{ text }}</slot></a>
	<span v-else><slot>{{ text }}</slot></span>
</template>

<script setup>
import { computed } from "vue"
import { useRouter } from "vue-router"

import { useLinkTitle } from "../../composables/useLinkTitle.js"
import { canReadDoctype, documentLinkTarget } from "../../utils/linkTarget.js"

const props = defineProps({
	doctype: { type: String, default: "" },
	name: { type: [String, Number], default: "" },
	label: { type: [String, Number], default: undefined },
	currentPath: { type: String, default: undefined },
	/** Keeps the page it is on open, for links inside a form being filled. */
	newTab: { type: Boolean, default: false },
})

const router = useRouter()
const target = computed(() => documentLinkTarget(props.doctype, props.name, props.currentPath))
const hasOwnLabel = computed(() => props.label !== undefined && props.label !== null && String(props.label) !== String(props.name))
const title = useLinkTitle(() => hasOwnLabel.value ? "" : props.doctype, () => props.name)
const text = computed(() => title.value || (props.label ?? props.name))

function navigate(event) {
	if (props.newTab || !router || !target.value?.route || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
	event.preventDefault()
	router.push(target.value.route)
}
</script>

<style scoped>
.document-link {
	color: var(--erp-accent-ink);
	text-decoration: none;
}

.document-link:hover,
.document-link:focus-visible {
	color: var(--erp-accent-hover);
	text-decoration: underline;
	text-underline-offset: 2px;
}
</style>
