<script setup>
import { computed } from "vue"
import { getPointCardText } from "./agent"
import PointsChart from "./PointsChart.vue"

/** Fusion's AgentPointsTab head: the three equal cards (received in green, shared/redeemed in red), the daily
 * chart (not in the customer Balance view) and, in the retailer Summary view, the requests table title and hint. */
const props = defineProps({
	config: { type: Object, required: true },
	result: { type: Object, required: true },
	values: { type: Object, required: true },
})
const isRetailer = computed(() => props.config.pointsMode === "retailer")
const VALUE_TONES = { danger: "text-ink-red-4", success: "text-ink-green-3" }
</script>

<template>
	<div class="flex flex-col gap-2">
		<div class="grid gap-2 sm:grid-cols-3" data-report-summary>
			<div v-for="tile in result.summary ?? []" :key="tile.key" class="min-w-0 rounded-lg border border-outline-gray-1 bg-surface-cards p-3" :data-summary-tile="tile.key">
				<p class="text-[11px] text-ink-gray-5">{{ tile.label }}</p>
				<p class="truncate text-lg font-semibold tabular-nums" :class="VALUE_TONES[tile.tone] ?? 'text-ink-gray-9'">{{ getPointCardText(tile) }}</p>
			</div>
		</div>
		<PointsChart v-if="values.view !== 'balance'" :chart="result.chart" :title="isRetailer ? 'Daily Points Summary' : 'Points Received vs Shared (Date-wise)'" />
		<div v-if="isRetailer && values.view !== 'transactions'" class="px-1">
			<p class="text-sm font-semibold text-ink-gray-9">Pending and Rejected Requests by Customer</p>
			<p class="text-xs text-ink-gray-5">Select a customer to view its request details.</p>
		</div>
	</div>
</template>
