<script setup>
import { computed } from "vue"
import Icon from "@/components/ui/Icon.vue"
import { getFilterChips } from "./filters"

const props = defineProps({
	filters: { type: Array, required: true },
	values: { type: Object, required: true },
})

const emit = defineEmits(["remove", "clear"])
const chips = computed(() => getFilterChips(props.filters, props.values))
const hasRemovable = computed(() => chips.value.some((chip) => chip.removable))
</script>

<template>
	<div v-if="chips.length" class="flex flex-wrap items-center gap-1.5" data-applied-filters>
		<span class="text-xs font-medium text-ink-gray-5">Applied filters</span>
		<span
			v-for="chip in chips"
			:key="chip.fieldname"
			class="inline-flex max-w-full items-center gap-1 rounded-md border border-outline-gray-2 bg-surface-gray-1 py-1 pr-1 pl-2.5 text-sm text-ink-gray-8"
			:class="!chip.removable && 'pr-2.5'"
			data-filter-chip
		>
			<span class="truncate">{{ chip.text }}</span>
			<button
				v-if="chip.removable"
				type="button"
				class="grid size-5 shrink-0 place-items-center rounded-full text-ink-gray-5 hover:bg-surface-gray-3 hover:text-ink-gray-8 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
				:aria-label="`Remove ${chip.text}`"
				@click="emit('remove', chip.fieldname)"
			>
				<Icon name="close" :size="12" />
			</button>
		</span>
		<button
			v-if="hasRemovable"
			type="button"
			class="rounded-xs px-1 text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
			@click="emit('clear')"
		>
			Clear all
		</button>
	</div>
</template>
