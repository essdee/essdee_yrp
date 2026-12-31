<script setup>
import { computed } from "vue"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { formatNumber } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"

/** Fusion CartonSlipView: each carton's items and its grand total, read-only. */
const props = defineProps({
	cartonSlip: { type: Object, default: null },
	orderType: { type: String, default: "" },
})

const numbers = computed(() => Object.keys(props.cartonSlip ?? {}).sort((a, b) => Number(a) - Number(b)))

function cartonHeader(number) {
	return [`Carton ${number}/${numbers.value.length}`, props.orderType].filter(Boolean).join(" · ")
}
</script>

<template>
	<div v-if="numbers.length" class="flex flex-col gap-2" data-carton-slip-view>
		<div v-for="number in numbers" :key="number" class="overflow-hidden rounded-lg border border-outline-gray-2" data-carton>
			<div class="flex items-center justify-center gap-1.5 border-b border-outline-gray-1 bg-accent-soft px-3 py-1.5 text-center">
				<Icon name="package" :size="13" class="shrink-0 text-accent" />
				<span class="text-xs font-semibold text-ink-gray-9">{{ cartonHeader(number) }}</span>
			</div>
			<div class="overflow-auto px-2 py-1.5">
				<ItemSizeGrid :grid="cartonSlip[number].grid" :header-types="Object.keys(cartonSlip[number].grid.size_types)" quantity-label="Boxes" :sortable="false" compact />
			</div>
			<div class="flex items-center justify-end border-t border-outline-gray-1 bg-surface-gray-1 px-3 py-1 text-xs text-ink-gray-8">
				Grand Total:&nbsp;<strong class="text-accent tabular-nums">{{ formatNumber(cartonSlip[number].gr_tot) }}</strong>
			</div>
		</div>
	</div>
</template>
