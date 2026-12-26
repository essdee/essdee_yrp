<script setup>
import { computed } from "vue"

/** One dashboard figure: its value, the change since the day before (`delta`, none when null), and a `note`.
 * An `action` figure above zero is red: someone needs to act on it. */
const props = defineProps({
	label: { type: String, required: true },
	value: { type: Number, required: true },
	help: { type: String, default: "" },
	action: Boolean,
	delta: { type: Number, default: null },
	note: { type: String, default: "" },
})
const isAlert = computed(() => props.action && props.value > 0)
const deltaText = computed(() => {
	if (props.delta === null) return ""
	if (!props.delta) return "Same as day before"
	return `${props.delta > 0 ? "▲" : "▼"} ${Math.abs(props.delta).toLocaleString()} vs day before`
})
</script>

<template>
	<div
		class="min-w-0 rounded-lg border bg-surface-cards p-3"
		:class="isAlert ? 'border-outline-red-2 bg-surface-red-1' : 'border-outline-gray-1'"
		:title="help"
		:data-card="label"
	>
		<p class="truncate text-xs font-medium text-ink-gray-5">{{ label }}</p>
		<p class="mt-1 text-2xl leading-tight font-semibold tabular-nums" :class="isAlert ? 'text-ink-red-4' : 'text-ink-gray-9'" data-value>
			{{ value.toLocaleString() }}
		</p>
		<p v-if="deltaText" class="mt-1 truncate text-[11px] text-ink-gray-5 tabular-nums" data-delta>{{ deltaText }}</p>
		<p v-if="note" class="mt-1 truncate text-[11px] font-medium text-ink-red-4" data-note>{{ note }}</p>
	</div>
</template>
