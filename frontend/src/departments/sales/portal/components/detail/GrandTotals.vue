<script setup>
/** Legacy grand total strip under the item grid, e.g. "Boxes: 12  Pieces: 4  Cartons: 3". */
defineProps({
	items: { type: Array, required: true },
	/** Fusion's left-hand note, e.g. the Packing Slip's schemes. */
	caption: { type: String, default: "" },
})

const tones = { blue: "text-ink-blue-3", orange: "text-ink-orange-3", gray: "text-ink-gray-9" }
</script>

<template>
	<div
		class="mt-2 flex flex-wrap items-center justify-end gap-x-5 gap-y-1 rounded-md border border-outline-gray-1 bg-surface-blue-1 px-3 py-2 text-xs sm:text-sm"
		data-grand-total
	>
		<span v-if="caption" class="mr-auto min-w-0 truncate text-xs text-ink-gray-5" :title="caption" data-grand-total-caption>{{ caption }}</span>
		<span v-for="item in items" :key="item.label" class="text-ink-gray-8">
			{{ item.label }}: <strong class="tabular-nums" :class="tones[item.tone] ?? tones.gray">{{ item.value }}</strong>
		</span>
	</div>
</template>
