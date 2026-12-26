<script setup>
import { computed } from "vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"

/** Fusion's PPO & Lot Status card above the projection matrix: each PPO's progress from its lot links and
 * each lot's stage from its work orders. */
const props = defineProps({
	config: { type: Object, required: true },
	result: { type: Object, required: true },
	values: { type: Object, required: true },
})
const STAGE_COLORS = { Completed: "green", Packing: "green", Stitching: "blue", Cutting: "orange" }
const rows = computed(() => props.result.chart?.ppos ?? [])
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 })

/** "LOT-1 - Cutting, LOT-2 - Packing" as one pill per lot. */
function getStages(text) {
	return (text || "").split(", ").filter(Boolean).map((part) => {
		const [name, stage] = part.split(" - ")
		return { name, stage, color: STAGE_COLORS[stage] ?? "gray" }
	})
}
</script>

<template>
	<section v-if="rows.length" class="rounded-lg border border-outline-gray-1 bg-surface-cards" data-ppo-status>
		<header class="flex items-center justify-between gap-3 border-b border-outline-gray-1 px-3 py-2">
			<div>
				<p class="text-sm font-semibold text-ink-gray-9">PPO &amp; Lot Status</p>
				<p class="text-[11px] text-ink-gray-5">PPO progress comes from lot linkage; each lot stage comes from its work orders</p>
			</div>
			<span class="text-[11px] text-ink-gray-5">{{ rows.length }} PPOs</span>
		</header>
		<div class="max-h-64 overflow-auto">
			<table class="w-full min-w-[48rem] text-left text-xs">
				<thead class="sticky top-0 bg-surface-gray-1 text-ink-gray-6">
					<tr>
						<th class="px-3 py-2 font-medium">PPO</th>
						<th class="px-3 py-2 font-medium">PPO Status</th>
						<th class="px-3 py-2 font-medium">Lot Link</th>
						<th class="px-3 py-2 font-medium">Linked Lots</th>
						<th class="px-3 py-2 font-medium">Lot / Work Order Status</th>
						<th class="px-3 py-2 text-right font-medium">Projected</th>
						<th class="px-3 py-2 text-right font-medium">FG Inward</th>
						<th class="px-3 py-2 text-right font-medium">WIP</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in rows" :key="row.ppo" class="border-t border-outline-gray-1" :data-ppo="row.ppo">
						<td class="px-3 py-2 font-medium text-ink-gray-9">{{ row.ppo }}</td>
						<td class="px-3 py-2"><IndicatorPill :label="row.ppo_status" :color="row.ppo_status === 'Started' ? 'green' : 'gray'" /></td>
						<td class="px-3 py-2"><IndicatorPill :label="row.lot_link_status" :color="row.lot_link_status === 'Linked' ? 'blue' : 'gray'" /></td>
						<td class="px-3 py-2 text-ink-gray-7">{{ row.linked_lots }}</td>
						<td class="px-3 py-2">
							<div v-if="row.lot_stages" class="flex flex-wrap gap-1">
								<IndicatorPill v-for="lot in getStages(row.lot_stages)" :key="lot.name" :label="`${lot.name} · ${lot.stage}`" :color="lot.color" />
							</div>
							<span v-else class="text-ink-gray-5">No work order stage</span>
						</td>
						<td class="px-3 py-2 text-right tabular-nums">{{ number.format(row.projected ?? 0) }}</td>
						<td class="px-3 py-2 text-right tabular-nums">{{ number.format(row.achieved ?? 0) }}</td>
						<td class="px-3 py-2 text-right tabular-nums">{{ number.format(row.pending ?? 0) }}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>
</template>
