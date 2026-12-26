<script setup>
import { computed } from "vue"
import { formatNumber } from "@/components/list/format"
import { getPointBars } from "./agent"

/** Fusion's AgentPointsChart: two bars a day of the window (received in green, shared/redeemed in red). */
const props = defineProps({ chart: { type: Object, required: true }, title: { type: String, required: true } })
const data = computed(() => getPointBars(props.chart))
const labelEvery = computed(() => Math.max(1, Math.ceil(data.value.bars.length / 10)))
const TONES = ["bg-surface-green-3", "bg-surface-red-5"]
</script>

<template>
	<div v-if="data.bars.length" class="rounded-lg border border-outline-gray-1 bg-surface-cards p-3" data-points-chart>
		<h3 class="mb-2 text-sm font-semibold text-ink-gray-9">{{ title }}</h3>
		<div class="flex h-[240px] flex-col">
			<div class="flex justify-center gap-4 pb-2 text-xs text-ink-gray-6">
				<span v-for="(name, index) in data.names" :key="name" class="flex items-center gap-1.5"><span class="size-2.5 rounded-xs" :class="TONES[index]" />{{ name }}</span>
			</div>
			<div class="flex min-h-0 flex-1 gap-2">
				<div class="flex flex-col justify-between pb-6 text-right text-[11px] text-ink-gray-5 tabular-nums" aria-hidden="true">
					<span v-for="tick in data.ticks" :key="tick" class="-translate-y-1/2 leading-none">{{ formatNumber(tick) }}</span>
				</div>
				<div class="relative flex min-w-0 flex-1 flex-col">
					<div class="relative flex min-h-0 flex-1 items-end gap-1 border-b border-outline-gray-3" role="list" :aria-label="title">
						<div
							v-for="bar in data.bars"
							:key="bar.date"
							class="flex h-full min-w-0 flex-1 items-end justify-center gap-px"
							role="listitem"
							:title="`${bar.date}: ${data.names.map((name, index) => `${name} ${formatNumber(bar.values[index])}`).join(', ')}`"
							:data-points-day="bar.date"
						>
							<div v-for="(height, index) in bar.heights" :key="index" class="w-full max-w-4 rounded-t-xs" :class="TONES[index]" :style="{ height: `${height}%` }" />
						</div>
					</div>
					<div class="flex h-6 gap-1 pt-1 text-[10px] text-ink-gray-5">
						<span v-for="(bar, index) in data.bars" :key="bar.date" class="min-w-0 flex-1 truncate text-center">{{ index % labelEvery ? "" : bar.date }}</span>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>
