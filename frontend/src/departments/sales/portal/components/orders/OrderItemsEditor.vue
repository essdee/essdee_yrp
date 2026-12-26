<script setup>
import { computed, ref } from "vue"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import OrderItemDialog from "./OrderItemDialog.vue"
import { getQuantityLabel, getTotalBoxes, toGrid } from "./editor"

/** Fusion OrderItemsEditor: size grid of the order lines with Add, Edit and Delete; the stock entry editor
 * shows a Lot per line instead of the multiplier. */
const props = defineProps({
	sizeTypes: { type: Object, default: () => ({}) },
	editable: { type: Boolean, default: true },
	uom: { type: String, default: "Boxes" },
	hasComments: { type: Boolean, default: true },
	hasMultiplier: { type: Boolean, default: true },
	showLot: Boolean,
	allowedItems: { type: Array, default: () => [] },
	title: { type: String, default: "Order Items" },
})
const emit = defineEmits(["update:sizeTypes"])
const items = defineModel({ type: Array, default: () => [] })

const isDialogOpen = ref(false)
const editingIndex = ref(-1)
const selectedKey = ref("")

const grid = computed(() => toGrid(items.value, props.sizeTypes))
const selectedIndex = computed(() => items.value.findIndex((item) => item.key === selectedKey.value))
const quantityLabel = computed(() => getQuantityLabel(props.uom))
const trailingColumns = computed(() => [
	...(props.hasMultiplier ? [{ key: "multiplier", label: "Mult." }] : []),
	...(props.showLot ? [{ key: "lot", label: "Lot", type: "text", width: 140 }] : []),
])

function openCreate() {
	editingIndex.value = -1
	isDialogOpen.value = true
}

function editSelected() {
	if (selectedIndex.value < 0) return
	editingIndex.value = selectedIndex.value
	isDialogOpen.value = true
}

function deleteSelected() {
	if (selectedIndex.value < 0) return
	items.value = items.value.filter((_, index) => index !== selectedIndex.value)
	selectedKey.value = ""
}

function saveItem({ size_types: sizeTypes, ...item }) {
	if (sizeTypes) emit("update:sizeTypes", { ...props.sizeTypes, ...sizeTypes })
	const next = [...items.value]
	if (editingIndex.value >= 0) next.splice(editingIndex.value, 1, item)
	else next.push(item)
	items.value = next
	selectedKey.value = item.key
}
</script>

<template>
	<section class="rounded-md border border-outline-gray-2 bg-surface-cards p-3" data-order-items>
		<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-base font-semibold text-ink-gray-9">{{ title }}</h2>
				<p class="text-xs text-ink-gray-5">{{ items.length }} item row{{ items.length === 1 ? "" : "s" }}</p>
			</div>
			<div v-if="editable" class="flex gap-2">
				<Button v-if="selectedIndex >= 0" variant="outline" @click="editSelected"><Icon name="pencil" :size="14" />Edit</Button>
				<Button v-if="selectedIndex >= 0" variant="outline" class="text-ink-red-4" @click="deleteSelected">
					<Icon name="trash" :size="14" />Delete
				</Button>
				<Button variant="solid" @click="openCreate"><Icon name="plus" :size="14" />Add Item</Button>
			</div>
		</div>

		<ItemSizeGrid
			v-if="items.length"
			:grid="grid"
			:header-types="Object.keys(sizeTypes)"
			:sortable="false"
			:quantity-label="quantityLabel"
			:trailing-columns="trailingColumns"
			:clickable="editable"
			:selected-key="selectedKey"
			compact
			@row-click="selectedKey = $event.key"
		/>
		<p v-else class="py-12 text-center text-base font-semibold text-ink-gray-9" data-empty-items>No items</p>

		<div v-if="items.length" class="mt-3 grid grid-cols-2 overflow-hidden rounded-md border border-outline-gray-2 text-center text-xs" data-items-footer>
			<p class="flex items-center justify-center gap-1.5 border-r border-outline-gray-1 px-2 py-2">
				<span class="text-ink-gray-5">Item Rows:</span><span class="font-semibold text-ink-gray-9">{{ items.length }}</span>
			</p>
			<p class="flex items-center justify-center gap-1.5 px-2 py-2">
				<span class="text-ink-gray-5">{{ quantityLabel }}:</span><span class="font-semibold text-ink-gray-9">{{ getTotalBoxes(items) }}</span>
			</p>
		</div>

		<OrderItemDialog
			v-model:open="isDialogOpen"
			:initial-item="editingIndex >= 0 ? items[editingIndex] : null"
			:uom="uom"
			:has-comments="hasComments"
			:has-multiplier="hasMultiplier"
			:show-lot="showLot"
			:allowed-items="allowedItems"
			@save="saveItem"
		/>
	</section>
</template>
