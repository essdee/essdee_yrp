<script setup>
import { computed } from "vue"
import Icon from "@/components/ui/Icon.vue"
import { NO_GROUPS } from "@/config/reports/sales-rep"
import { parseGroups, toggleGroup } from "./sales-rep"

/** Fusion's "Group by" chips: selected chips show their level number; a filter with a default (the
 * category view) stores "none" when cleared, so the default grouping does not come back. */
const props = defineProps({
	filter: { type: Object, required: true },
	values: { type: Object, default: () => ({}) },
	showLabel: Boolean,
})
const model = defineModel({ type: [String, Array, Object], default: "" })
const options = computed(() => props.filter.options(props.values))
const selected = computed(() => parseGroups(model.value))
const emptyValue = computed(() => (props.filter.default ? NO_GROUPS : ""))
</script>

<template>
	<div class="flex flex-wrap items-center gap-2" role="group" :aria-label="filter.label" data-group-chips>
		<span class="text-[11px] font-medium whitespace-nowrap text-ink-gray-5">{{ filter.label }}:</span>
		<button
			v-for="option in options"
			:key="option.value"
			type="button"
			class="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ring"
			:class="selected.includes(option.value) ? 'border-accent bg-accent text-ink-white' : 'border-outline-gray-2 bg-surface-cards text-ink-gray-8 hover:border-accent'"
			:aria-pressed="selected.includes(option.value)"
			:data-group-chip="option.value"
			@click="model = toggleGroup(model, option.value, emptyValue)"
		>
			<span v-if="selected.includes(option.value)" class="grid size-3.5 place-items-center rounded-full bg-white/25 text-[9px] leading-none font-bold">
				{{ selected.indexOf(option.value) + 1 }}
			</span>
			{{ option.label }}
			<Icon v-if="selected.includes(option.value)" name="close" :size="10" />
		</button>
		<button
			v-if="selected.length"
			type="button"
			class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-gray-5 hover:bg-surface-gray-2 hover:text-ink-gray-8"
			data-group-clear
			@click="model = emptyValue"
		>
			<Icon :name="filter.default ? 'density' : 'close'" :size="12" />
			{{ filter.clearLabel }}
		</button>
	</div>
</template>
