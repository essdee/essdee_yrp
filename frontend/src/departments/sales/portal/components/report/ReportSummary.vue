<script setup>
import { getTileText } from "./view"

/** Fusion's report summary cards (Party Outstanding): five per row, two on tablets, one on phones;
 * a `danger` tile (Total Due above zero) is tinted red, a `success` value is green (Points Received). */
defineProps({ tiles: { type: Array, required: true } })
const VALUE_TONES = { danger: "text-ink-red-4", success: "text-ink-green-3" }
</script>

<template>
	<div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5" data-report-summary>
		<div
			v-for="tile in tiles"
			:key="tile.key ?? tile.label"
			class="min-w-0 rounded-lg border p-3"
			:class="tile.tone === 'danger' ? 'border-outline-red-3/30 bg-surface-red-1' : 'border-outline-gray-1 bg-surface-cards'"
			:data-summary-tile="tile.key"
		>
			<p class="text-xs text-ink-gray-5">{{ tile.label }}</p>
			<p class="mt-1 truncate text-lg font-semibold tabular-nums" :class="VALUE_TONES[tile.tone] ?? 'text-ink-gray-9'">{{ getTileText(tile) }}</p>
		</div>
	</div>
</template>
