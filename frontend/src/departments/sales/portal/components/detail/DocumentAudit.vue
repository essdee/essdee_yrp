<script setup>
import { computed } from "vue"
import { formatDatetime } from "@/components/list/format"
import { copyText } from "@/utils/clipboard"

const props = defineProps({
	doc: { type: Object, required: true },
	userInfo: { type: Object, default: () => ({}) },
})

function userName(user) {
	return props.userInfo[user]?.fullname || user
}

const entries = computed(() =>
	[
		["Last Modified Time", props.doc.modified && formatDatetime(props.doc.modified)],
		["Last Modified User", props.doc.modified_by && userName(props.doc.modified_by)],
		["Created On", props.doc.creation && formatDatetime(props.doc.creation)],
		["Created By", props.doc.owner && userName(props.doc.owner)],
		["Last Printed Time", props.doc.print_time && formatDatetime(props.doc.print_time)],
		["Last Printed User", props.doc.print_by],
	].filter(([, value]) => value),
)
</script>

<template>
	<div
		v-if="entries.length"
		class="grid grid-cols-1 gap-2 border-t border-outline-gray-1 bg-surface-gray-1 px-4 py-2 text-xs sm:grid-cols-3"
		data-document-audit
	>
		<div v-for="[label, value] in entries" :key="label" class="min-w-0" :data-audit-label="label">
			<span class="block text-ink-gray-5">{{ label }}</span>
			<button
				type="button"
				class="max-w-full cursor-copy truncate rounded-xs text-left font-medium text-ink-gray-8 hover:underline focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
				:title="`Copy ${label}`"
				@click="copyText(value)"
			>
				{{ value }}
			</button>
		</div>
	</div>
</template>
