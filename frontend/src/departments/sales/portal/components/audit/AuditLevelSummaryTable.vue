<script setup>
import { computed } from "vue"
import { NOT_AUDITED, PERCENT_BAND_CLASSES, formatChange, formatCurrentLevel, formatPercent, getPercentBand } from "./audit"

/** The level summary (Dashboard and an audit's Summary): each location's level %, current level (the lowest level not complete), overall score,
 * change against the previous month and rank, with the colour key. A Not Audited location shows a muted chip. */
const props = defineProps({
	levels: { type: Array, required: true },
	locations: { type: Array, required: true },
})
/** Ranks are "n of" the ranked locations only: a Not Audited location has no rank. */
const rankedCount = computed(() => props.locations.filter((location) => location.rank != null).length)
const changeClass = (change) => (change > 0 ? "text-ink-green-3 font-semibold" : change < 0 ? "text-ink-red-4 font-semibold" : "text-ink-gray-6")
</script>

<template>
	<p v-if="!locations.length" class="text-sm text-ink-gray-5">No locations in this audit</p>
	<div v-else class="overflow-x-auto rounded-md border border-outline-gray-2">
		<table class="w-full min-w-[36rem] text-center text-sm tabular-nums" data-audit-level-table>
			<thead class="bg-surface-gray-1 text-xs font-semibold text-ink-gray-6">
				<tr>
					<th class="sticky left-0 z-10 bg-surface-gray-1 px-3 py-2 text-left">Location</th>
					<th v-for="level in levels" :key="level.level_no" class="px-2 py-2" :title="level.level_name">L{{ level.level_no }}</th>
					<th class="px-2 py-2">Current level</th>
					<th class="px-2 py-2">Score</th>
					<th class="px-2 py-2">Change</th>
					<th class="px-2 py-2">Rank</th>
				</tr>
			</thead>
			<tbody class="divide-y divide-outline-gray-1">
				<tr v-for="location in locations" :key="location.supplier" :data-audit-level-row="location.supplier">
					<td class="sticky left-0 z-10 max-w-40 bg-surface-cards px-3 py-2 text-left">
						<p class="truncate font-medium text-ink-gray-9">{{ location.supplier_name || location.supplier }}</p>
						<p v-if="location.auditors?.length" class="truncate text-xs text-ink-gray-5">{{ location.auditors.join(", ") }}</p>
					</td>
					<td
						v-for="(percent, index) in location.percents"
						:key="index"
						class="px-2 py-2 font-semibold"
						:class="PERCENT_BAND_CLASSES[getPercentBand(percent)]"
						:data-audit-percent="getPercentBand(percent)"
					>
						{{ formatPercent(percent) }}
					</td>
					<td class="px-2 py-2 font-semibold whitespace-nowrap" data-audit-current-level>
						<span v-if="location.status === NOT_AUDITED" class="rounded-xs px-1.5 py-0.5 text-xs font-medium whitespace-nowrap" :class="PERCENT_BAND_CLASSES.nil" data-audit-not-audited>Not audited</span>
						<template v-else>{{ formatCurrentLevel(location.current_level) }}</template>
					</td>
					<td class="px-2 py-2" data-audit-score>{{ formatPercent(location.score) }}</td>
					<td class="px-2 py-2 whitespace-nowrap" :class="changeClass(location.change)" data-audit-change>{{ formatChange(location.change) }}</td>
					<td class="px-2 py-2 font-semibold whitespace-nowrap" data-audit-rank>{{ location.rank ?? "–" }}<span v-if="location.rank != null" class="font-normal text-ink-gray-5"> of {{ rankedCount }}</span></td>
				</tr>
			</tbody>
		</table>
	</div>
	<div class="flex flex-wrap gap-1.5 text-[11px]" aria-label="Colour key">
		<span class="rounded-xs px-1.5 py-0.5" :class="PERCENT_BAND_CLASSES.green">80% and above</span>
		<span class="rounded-xs px-1.5 py-0.5" :class="PERCENT_BAND_CLASSES.orange">60% to 79%</span>
		<span class="rounded-xs px-1.5 py-0.5" :class="PERCENT_BAND_CLASSES.red">Below 60%</span>
		<span class="rounded-xs px-1.5 py-0.5" :class="PERCENT_BAND_CLASSES.nil">– Not audited</span>
	</div>
</template>
