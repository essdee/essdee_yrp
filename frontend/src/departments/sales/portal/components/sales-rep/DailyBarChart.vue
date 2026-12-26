<script setup>
import { computed } from "vue"
import { formatDate } from "@/components/list/format"
import { getStackedBars } from "./sales-rep"

/** Fusion's Summary bar charts (Attendance, Visits): one stacked bar per day, a value axis and a legend.
 * `series` stack bottom up: `[{ key, label, values, tone }]`, `tone` a background class. */
const props = defineProps({
	title: { type: String, required: true },
	dates: { type: Array, required: true },
	series: { type: Array, required: true },
})
const chart = computed(() => getStackedBars(props.dates, props.series))
/** Fusion's axis keeps every label; long windows show every nth so the dates stay readable. */
const labelEvery = computed(() => Math.max(1, Math.ceil(chart.value.bars.length / 10)))
</script>

<template>
	<div class="rounded-xl border border-outline-gray-1 bg-surface-cards p-4" :data-day-chart="title">
		<h3 class="mb-3 text-sm font-semibold text-ink-gray-9">{{ title }}</h3>
		<div class="flex h-[280px] flex-col">
			<div class="flex min-h-0 flex-1 gap-2">
				<div class="flex flex-col justify-between pb-6 text-right text-[11px] text-ink-gray-5 tabular-nums" aria-hidden="true">
					<span v-for="tick in chart.ticks" :key="tick" class="-translate-y-1/2 leading-none">{{ tick }}</span>
				</div>
				<div class="relative flex min-w-0 flex-1 flex-col">
					<div class="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between" aria-hidden="true">
						<span v-for="tick in chart.ticks" :key="tick" class="border-t border-dashed border-outline-gray-1" />
					</div>
					<div class="relative flex min-h-0 flex-1 items-end gap-1 border-b border-outline-gray-3" role="list" :aria-label="`${title} per day`">
						<div
							v-for="bar in chart.bars"
							:key="bar.date"
							class="flex h-full min-w-0 flex-1 flex-col-reverse items-center"
							role="listitem"
							:title="`${formatDate(bar.date)}: ${bar.segments.map((segment) => `${segment.label} ${segment.value}`).join(', ')}`"
							:data-chart-day="bar.date"
						>
							<div v-for="segment in bar.segments" :key="segment.key" class="w-full max-w-8 last:rounded-t-xs" :class="segment.tone" :style="{ height: `${segment.height}%` }" />
						</div>
					</div>
					<div class="flex h-6 gap-1 pt-1 text-[10px] text-ink-gray-5">
						<span v-for="(bar, index) in chart.bars" :key="bar.date" class="min-w-0 flex-1 truncate text-center">
							{{ index % labelEvery ? "" : formatDate(bar.date) }}
						</span>
					</div>
				</div>
			</div>
			<div class="mt-3 flex justify-center gap-4 text-xs text-ink-gray-6">
				<span v-for="item in series" :key="item.key" class="flex items-center gap-1.5"><span class="h-2.5 w-5 rounded-xs" :class="item.tone" />{{ item.label }}</span>
			</div>
		</div>
	</div>
</template>
