<script setup>
import { computed } from "vue"
import { formatNumber } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"
import { getCategoryRows } from "./sales-rep"

/** Fusion's Category Breakdown: boxes per product (item template), bars relative to the largest, share of
 * the total; `emptyText` shows when the window has visits but no ordered boxes. */
const props = defineProps({
	categories: { type: Array, required: true },
	emptyText: { type: String, default: "" },
})
const breakdown = computed(() => getCategoryRows(props.categories))
</script>

<template>
	<div v-if="breakdown.rows.length" class="overflow-hidden rounded-xl border border-outline-gray-1 bg-surface-cards" data-category-breakdown>
		<div class="flex items-center justify-between border-b border-outline-gray-1 px-4 py-3">
			<h3 class="flex items-center gap-2 text-sm font-semibold text-ink-gray-9"><Icon name="barChart" :size="16" class="text-accent" />Category Breakdown</h3>
			<span class="flex items-center gap-1.5 text-xs text-ink-gray-5">
				<Icon name="package" :size="12" /><strong class="font-medium text-ink-gray-9 tabular-nums">{{ formatNumber(breakdown.total) }}</strong> total boxes
			</span>
		</div>
		<div class="divide-y divide-outline-gray-1">
			<div v-for="row in breakdown.rows" :key="row.label" class="flex items-center gap-3 px-4 py-2.5" :data-category="row.label">
				<span class="w-28 shrink-0 truncate text-[13px] font-medium text-ink-gray-9 sm:w-36" :title="row.label">{{ row.label }}</span>
				<div class="relative h-6 min-w-0 flex-1 overflow-hidden rounded-sm bg-surface-gray-1">
					<div class="h-full rounded-sm bg-accent/15 transition-[width] duration-300" :style="{ width: `${row.width}%` }" />
					<span class="absolute inset-y-0 left-2 flex items-center text-[11px] font-medium text-accent tabular-nums">{{ formatNumber(row.boxes) }}</span>
				</div>
				<span class="w-12 shrink-0 text-right text-[11px] font-medium text-ink-gray-5 tabular-nums">{{ row.percentage.toFixed(1) }}%</span>
			</div>
		</div>
		<div class="flex items-center gap-3 border-t border-outline-gray-2 bg-accent-soft px-4 py-2.5 text-accent">
			<span class="w-28 shrink-0 text-[13px] font-semibold sm:w-36">Total</span>
			<span class="flex-1 text-[13px] font-bold tabular-nums">{{ formatNumber(breakdown.total) }}</span>
			<span class="w-12 shrink-0 text-right text-[11px] font-semibold">100%</span>
		</div>
	</div>
	<div v-else-if="emptyText" class="rounded-xl border border-outline-gray-1 bg-surface-cards p-5" data-category-breakdown-empty>
		<h3 class="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-gray-9"><Icon name="barChart" :size="16" class="text-ink-gray-5" />Category Breakdown</h3>
		<p class="text-xs text-ink-gray-5">{{ emptyText }}</p>
	</div>
</template>
