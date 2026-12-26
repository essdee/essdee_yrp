<script setup>
import { computed } from "vue"
import { formatDatetime } from "@/components/list/format"

/** Legacy "Checked By / Dispatch From" grid and the delivery timestamp strip. */
const props = defineProps({
	warehouse: { type: String, default: "" },
	deliveredAt: { type: String, default: "" },
	/** Fusion stage timestamps as `{ label, value }`; replaces the single Delivered entry. */
	timestamps: { type: Array, default: null },
})

const entries = computed(() => (props.timestamps ?? [{ label: "Delivered", value: props.deliveredAt }]).filter((entry) => entry.value))
</script>

<template>
	<div class="overflow-hidden rounded-lg border border-outline-gray-2 text-xs text-ink-gray-5" data-dispatch-footer>
		<div class="grid grid-cols-1 sm:grid-cols-2">
			<div class="border-b border-outline-gray-1 px-4 py-2 sm:border-r sm:border-b-0">Checked By:</div>
			<div class="px-4 py-2">
				Dispatch From: <span class="text-ink-gray-8">{{ warehouse || "---" }}</span>
			</div>
		</div>
		<div v-if="entries.length" class="flex flex-wrap gap-x-5 gap-y-1 border-t border-outline-gray-1 bg-surface-gray-1 px-4 py-2" data-timestamps>
			<span v-for="entry in entries" :key="entry.label">
				{{ entry.label }}: <span class="tabular-nums">{{ formatDatetime(entry.value) }}</span>
			</span>
		</div>
	</div>
</template>
