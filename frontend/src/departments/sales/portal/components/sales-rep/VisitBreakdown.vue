<script setup>
import { computed } from "vue"
import { formatNumber } from "@/components/list/format"
import { getDonutSegments } from "./sales-rep"

/** Fusion's Visit Breakdown donut: With Order and Without Order, the visit count in the centre. */
const props = defineProps({
	withOrder: { type: Number, required: true },
	withoutOrder: { type: Number, required: true },
})
const RADIUS = 15.9155
const segments = computed(() => getDonutSegments(props.withOrder, props.withoutOrder))
const TONES = { with: "stroke-accent", without: "stroke-accent/35" }
const DOTS = { with: "bg-accent", without: "bg-accent/35" }
</script>

<template>
	<div class="rounded-xl border border-outline-gray-1 bg-surface-cards p-4" data-visit-breakdown>
		<h3 class="mb-3 text-sm font-semibold text-ink-gray-9">Visit Breakdown</h3>
		<div class="flex h-[260px] flex-col items-center justify-center gap-3">
			<div class="relative size-[190px]">
				<svg viewBox="0 0 42 42" class="size-full -rotate-90" role="img" :aria-label="`${withOrder} with order, ${withoutOrder} without order`">
					<circle
						v-for="segment in segments"
						:key="segment.key"
						cx="21"
						cy="21"
						:r="RADIUS"
						fill="none"
						stroke-width="5.5"
						:class="TONES[segment.key]"
						:stroke-dasharray="`${segment.share * 100} ${100 - segment.share * 100}`"
						:stroke-dashoffset="-segment.start * 100"
					>
						<title>{{ segment.label }}: {{ segment.value }} ({{ (segment.share * 100).toFixed(1) }}%)</title>
					</circle>
				</svg>
				<div class="absolute inset-0 grid place-content-center text-center">
					<strong class="text-[22px] leading-7 font-bold text-ink-gray-9 tabular-nums">{{ formatNumber(withOrder + withoutOrder) }}</strong>
					<span class="text-[11px] text-ink-gray-5">visits</span>
				</div>
			</div>
			<div class="flex gap-4 text-xs text-ink-gray-6">
				<span v-for="segment in segments" :key="segment.key" class="flex items-center gap-1.5"><span class="size-2.5 rounded-full" :class="DOTS[segment.key]" />{{ segment.label }}</span>
			</div>
		</div>
	</div>
</template>
