<script setup>
import { computed } from "vue"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { itemsToGrid } from "@/components/detail/grid/grid"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { itemTotal } from "./cartons"

/** Fusion CartonSlipItemsTable: one table for sized lines, one per attribute set otherwise. */
const props = defineProps({
	items: { type: Array, default: () => [] },
	sizeTypes: { type: Object, default: () => ({}) },
	actionable: Boolean,
})

const emit = defineEmits(["assign", "drag-start", "drag-end"])

/** Attribute lines keep their single `default` quantity under Fusion's "Quantity" column. */
const grid = computed(() => itemsToGrid(props.items.map((item) => (props.sizeTypes[item.size_type] ? item : { ...item, qty: { Quantity: item.qty?.default ?? 0 }, primary_attribute_values: [], source: item })), props.sizeTypes))
const trailing = computed(() => (props.actionable ? [{ key: "action", label: "Action", width: 88 }] : []))
const source = (group) => group.item.source ?? group.item
</script>

<template>
	<ItemSizeGrid
		:grid="grid"
		:header-types="Object.keys(sizeTypes)"
		:trailing-columns="trailing"
		:draggable-rows="actionable"
		:sortable="false"
		:widths="{ serial: 44, item: 210, slot: 58, attribute: 90, quantity: 86 }"
		quantity-label="Total Boxes"
		@row-dragstart="(group, event) => emit('drag-start', source(group), event)"
		@row-dragend="emit('drag-end')"
	>
		<template #item="{ group }">
			<div class="flex min-w-0 items-center gap-1.5" data-carton-unassigned-item>
				<Icon v-if="actionable" name="grip" :size="14" class="shrink-0 cursor-grab text-ink-gray-5" />
				<span class="font-medium break-words whitespace-normal text-ink-gray-9">{{ group.product_name }}</span>
			</div>
		</template>
		<template #cell="{ value }">{{ Number(value) || "—" }}</template>
		<template #total="{ group }"><span class="font-semibold text-accent">{{ itemTotal(source(group), sizeTypes) }}</span></template>
		<template v-if="actionable" #trailing="{ group }">
			<Button variant="solid" class="min-h-7 px-2 text-xs" @click="emit('assign', source(group))">
				<Icon name="moveRight" :size="13" />Assign
			</Button>
		</template>
	</ItemSizeGrid>
</template>
