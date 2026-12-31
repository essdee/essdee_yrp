<template>
	<DocumentLink
		v-if="canOpen"
		:doctype="doctype"
		:name="name"
		new-tab
		class="open-document-link"
		:aria-label="`Open ${name}`"
		:title="`Open ${name}`"
	><i class="pi pi-arrow-up-right" aria-hidden="true" /></DocumentLink>
</template>

<script setup>
import { computed } from "vue"

import { canReadDoctype, documentLinkTarget } from "../../utils/linkTarget.js"
import DocumentLink from "./DocumentLink.vue"

/** Icon beside a picker that opens the picked record without leaving the form. */
const props = defineProps({
	doctype: { type: String, default: "" },
	name: { type: [String, Number], default: "" },
})

const canOpen = computed(() => Boolean(documentLinkTarget(props.doctype, props.name)) && canReadDoctype(props.doctype))
</script>

<style scoped>
.open-document-link {
	display: inline-grid;
	flex: 0 0 auto;
	place-items: center;
	width: var(--erp-control-height);
	height: var(--erp-control-height);
	border-radius: 50%;
	text-decoration: none !important;
}

.open-document-link:hover {
	background: var(--erp-surface-soft);
}
</style>
