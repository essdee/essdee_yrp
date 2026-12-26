<script setup>
import { computed } from "vue"
import { formatNumber } from "@/components/list/format"
import { getFlowSegments } from "./dashboard"

/** Fusion's Order Flow: ordered boxes, one stacked bar and its legend. */
const props = defineProps({ totals: { type: Object, required: true } })
const segments = computed(() => getFlowSegments(props.totals))
</script>

<template>
	<div class="flex min-h-[280px] flex-col justify-center p-5 max-sm:min-h-[220px] max-sm:p-4" data-order-flow>
		<div class="mb-5 flex flex-col">
			<span class="text-[1.8rem] leading-none font-semibold text-ink-gray-9 tabular-nums">{{ formatNumber(totals.ordered) }}</span>
			<small class="mt-1.5 text-xs text-ink-gray-5">Ordered boxes</small>
		</div>
		<div class="flex h-[30px] overflow-hidden rounded-lg border border-outline-gray-2 bg-surface-gray-2" aria-label="Order status breakdown">
			<div
				v-for="segment in segments"
				:key="segment.key"
				class="min-w-0 transition-[width] duration-200 not-first:border-l-2 not-first:border-surface-cards"
				:class="segment.color"
				:style="{ width: `${segment.percentage}%` }"
				:title="`${segment.label}: ${formatNumber(segment.value)} boxes (${segment.percentage.toFixed(1)}%)`"
				:data-flow-segment="segment.key"
			/>
		</div>
		<div class="mt-4 grid grid-cols-3 gap-2 max-sm:grid-cols-2">
			<div v-for="segment in segments" :key="segment.key" class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 text-xs text-ink-gray-5">
				<span class="size-2 rounded-full" :class="segment.color" />
				<span>{{ segment.label }}</span>
				<strong class="font-semibold text-ink-gray-9 tabular-nums">{{ formatNumber(segment.value) }}</strong>
			</div>
		</div>
	</div>
</template>
