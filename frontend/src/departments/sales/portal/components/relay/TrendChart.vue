<script setup>
import { computed } from "vue"
import { getGroupedBars } from "./dashboard"

/** Last 7 days: messages in and replies as grouped bars per day; failed sends as a red count under each day,
 * because a campaign's failures would flatten the bars. */
const props = defineProps({ trend: { type: Array, required: true } })
const SERIES = [
	{ key: "incoming", label: "Messages in", tone: "bg-accent/35" },
	{ key: "replies", label: "Replies", tone: "bg-accent" },
]
const chart = computed(() => getGroupedBars(props.trend, SERIES))
const dayLabel = (date) => new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })
</script>

<template>
	<section class="min-w-0 rounded-lg border border-outline-gray-1 bg-surface-cards p-4" data-trend-chart>
		<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-sm font-semibold text-ink-gray-9">Last 7 days</h2>
			<div class="flex flex-wrap gap-3 text-xs text-ink-gray-6">
				<span v-for="item in SERIES" :key="item.key" class="flex items-center gap-1.5"><span class="size-2.5 rounded-xs" :class="item.tone" />{{ item.label }}</span>
				<span class="flex items-center gap-1.5"><span class="size-2.5 rounded-xs bg-ink-red-3" />Failed</span>
			</div>
		</div>
		<div class="flex h-56 gap-2">
			<div class="flex flex-col justify-between pb-11 text-right text-[11px] text-ink-gray-5 tabular-nums" aria-hidden="true">
				<span v-for="tick in chart.ticks" :key="tick" class="flex h-0 items-center justify-end leading-none">{{ tick.toLocaleString() }}</span>
			</div>
			<div class="relative flex min-w-0 flex-1 flex-col">
				<div class="pointer-events-none absolute inset-x-0 top-0 bottom-11 flex flex-col justify-between" aria-hidden="true">
					<span v-for="tick in chart.ticks" :key="tick" class="border-t border-dashed border-outline-gray-1" />
				</div>
				<div class="relative flex min-h-0 flex-1 items-end gap-1 border-b border-outline-gray-3 sm:gap-3" role="list" aria-label="Messages in and replies per day">
					<div
						v-for="day in chart.days"
						:key="day.date"
						class="flex h-full min-w-0 flex-1 items-end justify-center gap-0.5"
						role="listitem"
						:title="`${dayLabel(day.date)}: ${day.bars.map((bar) => `${bar.label} ${bar.value}`).join(', ')}`"
						:data-chart-day="day.date"
					>
						<div v-for="bar in day.bars" :key="bar.key" class="w-full max-w-5 rounded-t-xs" :class="bar.tone" :style="{ height: `${bar.height}%` }" :data-bar="bar.key" />
					</div>
				</div>
				<div class="flex h-11 gap-1 pt-1 sm:gap-3">
					<div v-for="day in trend" :key="day.date" class="min-w-0 flex-1 text-center leading-tight">
						<p class="truncate text-[10px] text-ink-gray-5">{{ dayLabel(day.date) }}</p>
						<p class="truncate text-[10px] font-semibold tabular-nums" :class="day.failed ? 'text-ink-red-4' : 'text-ink-gray-4'" :data-failed="day.date">
							{{ (day.failed ?? 0).toLocaleString() }}
						</p>
					</div>
				</div>
			</div>
		</div>
	</section>
</template>
