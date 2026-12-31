<script setup>
import { computed } from "vue"
import { copyText } from "@/utils/clipboard"

const props = defineProps({
	title: { type: String, required: true },
	entries: { type: Array, required: true },
	columns: { type: Number, default: 4 },
	/** Fusion PackingSlipAdditionalInformation: 12px "Label: value" lines, no card. */
	compact: Boolean,
})

const visible = computed(() =>
	props.entries.filter(({ value }) => value !== null && value !== undefined && value !== ""),
)
const columnClass = { 3: "md:grid-cols-3", 4: "md:grid-cols-4" }
</script>

<template>
	<section v-if="visible.length && compact" class="text-xs text-ink-gray-8" data-info-grid data-compact>
		<h3 class="mb-1 font-semibold text-ink-gray-9">{{ title }}</h3>
		<dl class="grid grid-cols-1 gap-x-6 gap-y-0.5 sm:grid-cols-2" :class="columnClass[columns]">
			<div v-for="entry in visible" :key="entry.label" class="flex min-w-0 gap-1">
				<dt class="shrink-0 text-ink-gray-6">{{ entry.label }}:</dt>
				<dd class="min-w-0 font-medium break-words">{{ entry.value }}</dd>
			</div>
		</dl>
	</section>
	<section v-else-if="visible.length" class="rounded-lg border border-outline-gray-2 bg-surface-white p-4" data-info-grid>
		<h3 class="mb-3 text-base font-semibold text-ink-gray-9">{{ title }}</h3>
		<dl class="grid grid-cols-2 gap-x-6 gap-y-3" :class="columnClass[columns]">
			<div v-for="entry in visible" :key="entry.label" class="min-w-0">
				<dt class="text-xs text-ink-gray-5">{{ entry.label }}</dt>
				<dd class="mt-0.5">
					<button
						type="button"
						class="max-w-full cursor-copy rounded-xs text-left text-base font-medium break-words text-ink-gray-9 hover:underline focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
						:title="`Copy ${entry.label}`"
						@click="copyText(entry.value)"
					>
						{{ entry.value }}
					</button>
				</dd>
			</div>
		</dl>
	</section>
</template>
