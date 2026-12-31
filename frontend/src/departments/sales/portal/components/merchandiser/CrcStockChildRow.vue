<script setup>
import { displayAttributeValues } from "@/utils/item-attributes"
import Icon from "@/components/ui/Icon.vue"

/** Fusion CrcStockChildRow: one "Stock Under Process (Pcs)" entry with its lot. */
defineProps({
	child: { type: Object, required: true },
	cellKeys: { type: Array, required: true },
	attributeNames: { type: Array, default: () => [] },
	readonly: Boolean,
})
const emit = defineEmits(["update-qty", "update-lot", "remove"])

const cell = "border border-outline-gray-1"
const input =
	"rounded-sm border border-outline-gray-2 bg-surface-white px-1.5 py-0.5 text-xs tabular-nums outline-none focus:border-outline-gray-4 disabled:bg-surface-gray-1 disabled:text-ink-gray-5"
</script>

<template>
	<tr class="bg-surface-gray-1/60" data-crc-stock-child>
		<td :class="cell" class="px-2 py-1 whitespace-nowrap">
			<div class="flex items-center gap-1.5">
				<span class="text-[11px] font-medium text-ink-gray-5">Stock Under Process (Pcs):</span>
				<button v-if="!readonly" type="button" class="rounded-sm p-1 text-ink-red-4 hover:bg-surface-red-1" aria-label="Remove stock entry" @click="emit('remove')">
					<Icon name="trash" :size="12" />
				</button>
			</div>
		</td>
		<td v-for="(value, position) in displayAttributeValues(child.attributes, attributeNames)" :key="`a-${position}`" :class="cell" class="px-2 py-1 whitespace-nowrap text-ink-gray-5">{{ value }}</td>
		<td v-for="key in cellKeys" :key="`q-${key}`" :class="cell" class="px-1.5 py-0.5">
			<input
				type="number"
				:value="child.qty[key] || 0"
				:disabled="readonly"
				:aria-label="`Stock under process ${key}`"
				class="w-20 text-right"
				:class="input"
				@input="emit('update-qty', key, $event.target.value)"
			/>
		</td>
		<td :class="cell" class="px-2 py-1 text-right font-medium tabular-nums">{{ child.total || 0 }}</td>
		<td :class="cell" class="px-1.5 py-0.5">
			<input type="text" :value="child.lot || ''" :disabled="readonly" placeholder="Lot" aria-label="Lot" class="w-24" :class="input" @input="emit('update-lot', $event.target.value)" />
		</td>
	</tr>
</template>
