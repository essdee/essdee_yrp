<script setup>
import { computed, watch } from "vue"
import { fetchLinkTitle, getLinkTitle, hasLinkTitle } from "./link-search"

const props = defineProps({
	doctype: { type: String, required: true },
	value: { type: String, default: "" },
})
const showsTitle = computed(() => Boolean(props.value) && hasLinkTitle(props.doctype))
const text = computed(() => (showsTitle.value && getLinkTitle(props.doctype, props.value)) || props.value || "-")

watch(() => [props.doctype, props.value, showsTitle.value], async ([doctype, value, enabled]) => {
	if (!enabled || !value) return
	try { await fetchLinkTitle(doctype, value) } catch { /* Keep the identifier if the record is no longer readable. */ }
}, { immediate: true })
</script>

<template><span class="truncate" data-link-title>{{ text }}</span></template>
