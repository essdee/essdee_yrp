<script setup>
import { attributeSubtitle } from "@/utils/item-attributes"
import { onBeforeUnmount, ref, watch } from "vue"
import Icon from "@/components/ui/Icon.vue"
import { cellKey, clubRanges, displayPrice, getCellState, isEditableUnit, normalizeUom, priceFactor, storedPrice } from "./grid"

/** Fusion ItemPriceGrid: one table per size sequence, a row per template and secondary attributes.
 * Tables render when they scroll near the view; the pinned Item Name column stays while sizes scroll. */
const props = defineProps({
	groups: { type: Array, required: true },
	edits: { type: Object, required: true },
	isEditable: Boolean,
	displayUom: { type: String, default: "" },
	orderUom: { type: String, default: "" },
})
const emit = defineEmits(["edit", "fill"])

const EAGER_TABLES = 3
const CELL_TONES = {
	changed: "border-accent bg-surface-blue-1",
	invalid: "border-outline-red-3 bg-surface-red-1",
	"": "border-outline-gray-2 bg-surface-white hover:border-outline-gray-4 focus:border-accent",
}
const READ_ONLY = "cursor-not-allowed border-outline-gray-2 bg-surface-gray-2"
const isPinned = ref(true)
const shown = ref(new Set())
const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(reveal, { rootMargin: "600px" })

function reveal(entries) {
	const next = new Set(shown.value)
	for (const entry of entries) {
		if (!entry.isIntersecting) continue
		next.add(Number(entry.target.dataset.index))
		observer.unobserve(entry.target)
	}
	shown.value = next
}

function isShown(index) {
	return !observer || index < EAGER_TABLES || shown.value.has(index)
}

function watchPlaceholder(element) {
	if (element && observer) observer.observe(element)
}

watch(() => props.groups, () => { shown.value = new Set() })
onBeforeUnmount(() => observer?.disconnect())

function summarizePrices(row) {
	const cells = row.cells.map((cell) => {
		const value = displayPrice(row, cell, props.edits, props.displayUom)
		return { size: cell.size, rate: value === "" ? null : value }
	})
	return clubRanges(cells).map(({ start, end, rate }) => `${start === end ? start : `${start} - ${end}`}: ${rate ?? "—"}`).join("; ")
}

function isReadOnly(row, cell) {
	return !props.isEditable || !isEditableUnit(row, cell, props.displayUom) || priceFactor(row, props.displayUom, cell) === null
}

/** The order unit's price under an editable per-piece cell, such as "Box 705"; empty without a conversion. */
function orderPrice(row, cell) {
	if (!props.orderUom || isReadOnly(row, cell) || normalizeUom(props.orderUom) === normalizeUom(cell.stock_uom || row.price_uom)) return ""
	const price = displayPrice(row, cell, props.edits, props.orderUom)
	return price === "" ? "" : `${props.orderUom} ${price}`
}

function fill(row, event) {
	emit("fill", row, event.target.value)
	event.target.value = ""
}
</script>

<template>
	<div class="flex flex-col gap-6" data-price-grid>
		<template v-for="(group, index) in groups" :key="group.size_range + JSON.stringify(group.sizes)">
			<section v-if="isShown(index)" class="overflow-x-auto rounded-2xl border border-outline-gray-2 bg-surface-cards shadow-sm" :data-size-range="group.size_range">
				<table class="w-full border-separate border-spacing-0">
					<caption class="p-3 text-left font-semibold">{{ group.size_range || "No size range" }}</caption>
					<thead>
						<tr class="bg-surface-gray-1">
							<th
								class="min-w-[170px] border-b border-outline-gray-1 bg-surface-gray-1 p-3 text-left text-xs font-bold tracking-wider text-ink-gray-8 uppercase sm:min-w-[240px] sm:p-4"
								:class="isPinned && 'sticky left-0 z-10'"
							>
								<span class="flex items-center justify-between gap-2">
									Item Name
									<button type="button" class="text-ink-gray-5 hover:text-ink-gray-8" :aria-label="isPinned ? 'Unpin Item Name' : 'Pin Item Name'" :title="isPinned ? 'Unpin Item Name' : 'Pin Item Name'" data-price-pin @click="isPinned = !isPinned">
										<Icon :name="isPinned ? 'pinOff' : 'pin'" :size="13" />
									</button>
								</span>
							</th>
							<th v-for="size in group.sizes" :key="size" class="min-w-[90px] border-b border-outline-gray-1 p-3 text-center text-xs font-bold tracking-wider text-ink-gray-8 uppercase sm:min-w-[110px] sm:p-4">
								{{ size === 'default' ? 'Price' : size }}
							</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in group.templates" :key="row.template + JSON.stringify(row.attributes || {})" class="transition-colors hover:bg-surface-gray-1">
							<td class="border-r border-b border-outline-gray-1 bg-surface-cards p-3 text-sm font-medium text-ink-gray-9 sm:p-4" :class="isPinned && 'sticky left-0 z-10'" :title="summarizePrices(row)">
								{{ row.item_name }}
								<span v-if="attributeSubtitle(row.attributes)" class="block text-xs text-ink-gray-5">{{ attributeSubtitle(row.attributes) }}</span>
								<span v-if="row.cells.some((cell) => cell.has_extra_price)" class="block text-xs font-semibold text-ink-amber-3" title="This item has more than one price in this list. Saving its price keeps only one." data-price-extra>2 prices</span>
								<input
									v-if="row.cells.some((cell) => !isReadOnly(row, cell))"
									type="number"
									min="0"
									step="0.01"
									placeholder="Fill"
									class="mt-1 h-7 w-24 rounded-md border border-outline-gray-2 bg-surface-white px-2 text-xs outline-none focus:border-accent"
									:aria-label="`Fill ${row.item_name}`"
									title="Type a per-piece price and press Enter to set it in every size of this row"
									data-price-fill
									@keydown.enter.prevent="fill(row, $event)"
								/>
							</td>
							<td v-for="cell in row.cells" :key="cell.size" class="border-r border-b border-outline-gray-1 p-1.5 last:border-r-0 sm:p-2">
								<div v-if="cell.item && row.is_free" class="flex h-10 items-center justify-center rounded-lg bg-surface-gray-2 text-xs font-semibold text-ink-gray-6" data-price-free>Free</div>
								<input
									v-else-if="cell.item"
									type="number"
									min="0"
									step="0.01"
									placeholder="0"
									class="h-9 w-full rounded-lg border text-center text-sm font-semibold text-ink-gray-9 outline-none placeholder:text-ink-gray-4 [appearance:textfield] sm:h-10 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
									:class="isReadOnly(row, cell) ? READ_ONLY : CELL_TONES[getCellState(row, cell, edits)]"
									:value="displayPrice(row, cell, edits, displayUom)"
									:readonly="isReadOnly(row, cell)"
									:aria-label="`${row.item_name} ${cell.size}`"
									@input="emit('edit', cellKey(row, cell), storedPrice($event.target.value, row, displayUom, cell))"
								/>
								<div v-else class="flex h-10 items-center justify-center text-sm text-ink-gray-5">-</div>
								<span class="mt-0.5 block text-center text-[11px] text-ink-gray-5 empty:hidden" data-price-order>{{ orderPrice(row, cell) }}</span>
							</td>
						</tr>
					</tbody>
				</table>
			</section>
			<div v-else :ref="watchPlaceholder" :data-index="index" class="rounded-2xl border border-dashed border-outline-gray-2" :style="{ height: `${60 + group.templates.length * 56}px` }" data-price-placeholder />
		</template>
	</div>
</template>
