<script setup>
import Icon from "@/components/ui/Icon.vue"

/** Fusion's Category | Item Wise switch, stored as the report's `itemwise` check. */
defineProps({ filter: { type: Object, required: true }, values: { type: Object, default: () => ({}) }, showLabel: Boolean })
const model = defineModel({ type: [String, Array, Object], default: "" })
const MODES = [
	{ value: "", label: "Category", icon: "barChart" },
	{ value: "1", label: "Item Wise", icon: "package" },
]
</script>

<template>
	<div class="inline-flex" role="group" :aria-label="filter.label" data-view-toggle>
		<button
			v-for="(mode, index) in MODES"
			:key="mode.label"
			type="button"
			class="flex items-center gap-1 border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ring"
			:class="[
				index ? 'rounded-r-md border-l-0' : 'rounded-l-md',
				(model || '') === mode.value ? 'border-accent bg-accent text-ink-white' : 'border-outline-gray-3 bg-surface-cards text-ink-gray-8 hover:border-accent',
			]"
			:aria-pressed="(model || '') === mode.value"
			@click="model = mode.value"
		>
			<Icon :name="mode.icon" :size="12" />
			{{ mode.label }}
		</button>
	</div>
</template>
