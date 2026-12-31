<script setup>
import Icon from "@/components/ui/Icon.vue"

/** A toolbar filter as Fusion's segmented toggle (Collection Follow-Up's List / Grouped): `filter.segments`
 * holds `{ value, label, icon }`; the empty value is the default segment. */
defineProps({ filter: { type: Object, required: true } })
const model = defineModel({ type: String, default: "" })
</script>

<template>
	<div class="inline-flex overflow-hidden rounded-md border border-outline-gray-3" role="group" :aria-label="filter.label">
		<button
			v-for="segment in filter.segments"
			:key="segment.value"
			type="button"
			class="flex min-h-8 items-center gap-1.5 px-2.5 text-xs font-medium transition-colors"
			:class="(model ?? '') === segment.value ? 'bg-accent text-ink-white' : 'bg-surface-cards text-ink-gray-8 hover:bg-surface-gray-2'"
			:aria-pressed="(model ?? '') === segment.value"
			:data-segment="segment.value || 'default'"
			@click="model = segment.value"
		>
			<Icon :name="segment.icon" :size="14" />
			<span class="max-sm:hidden">{{ segment.label }}</span>
		</button>
	</div>
</template>
