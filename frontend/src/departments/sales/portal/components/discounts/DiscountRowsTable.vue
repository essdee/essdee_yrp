<script setup>
import Icon from "@/components/ui/Icon.vue"
import { DISCOUNT_TYPES, moveDiscountRow } from "./discounts"

/** Fusion discount lines: name, type, percentage or amount, and their order (applied top to bottom). */
defineProps({
	percentLabel: { type: String, default: "%" },
	namePlaceholder: { type: String, default: "" },
	emptyMessage: { type: String, default: "" },
	/** Fusion Edit Discounts keeps the remove button in the Order column; the dialogs give it its own. */
	mergedActions: Boolean,
})
const rows = defineModel("rows", { type: Array, required: true })

const input =
	"h-8 w-full min-w-0 rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-sm text-ink-gray-8 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1 disabled:text-ink-gray-4"
const iconButton = "grid size-7 place-items-center rounded-sm text-ink-gray-5 hover:bg-surface-gray-2 disabled:opacity-30"

function move(index, offset) {
	rows.value = moveDiscountRow(rows.value, index, offset)
}

function remove(index) {
	rows.value = rows.value.filter((_, position) => position !== index)
}
</script>

<template>
	<div class="overflow-auto rounded-md border border-outline-gray-2" data-discount-rows>
		<table class="w-full min-w-[650px] table-fixed border-collapse text-sm">
			<thead class="bg-surface-gray-1 text-xs text-ink-gray-5">
				<tr>
					<th class="p-2 text-left font-semibold">Name</th>
					<th class="w-48 p-2 text-left font-semibold">Type</th>
					<th class="w-24 p-2 text-right font-semibold">{{ percentLabel }}</th>
					<th class="w-32 p-2 text-right font-semibold">Amount</th>
					<th class="p-2 text-center font-semibold" :class="mergedActions ? 'w-32' : 'w-24'">Order</th>
					<th v-if="!mergedActions" class="w-10" />
				</tr>
			</thead>
			<tbody>
				<tr v-if="!rows.length && emptyMessage">
					<td :colspan="mergedActions ? 5 : 6" class="px-3 py-6 text-center text-ink-gray-5">{{ emptyMessage }}</td>
				</tr>
				<tr v-for="(row, index) in rows" :key="index" class="border-t border-outline-gray-1" data-discount-row>
					<td class="p-2"><input v-model="row.discount_name" :class="input" :placeholder="namePlaceholder" aria-label="Discount name" /></td>
					<td class="p-2">
						<select v-model="row.discount_type" :class="input" aria-label="Discount type">
							<option v-for="option in DISCOUNT_TYPES" :key="option.value" :value="option.value">{{ option.label }}</option>
						</select>
					</td>
					<td class="p-2">
						<input
							v-model.number="row.discount_percentage"
							type="number"
							min="0"
							:class="input"
							class="text-right"
							:disabled="row.discount_type !== 'Based on Percentage'"
							aria-label="Discount percentage"
						/>
					</td>
					<td class="p-2">
						<input
							v-model.number="row.discount_amount"
							type="number"
							min="0"
							step="0.01"
							:class="input"
							class="text-right"
							:disabled="row.discount_type === 'Based on Percentage'"
							aria-label="Discount amount"
						/>
					</td>
					<td class="p-2">
						<div class="flex justify-center gap-1">
							<button type="button" :class="iconButton" title="Move discount up" :disabled="index === 0" @click="move(index, -1)">
								<Icon name="arrowUp" :size="15" />
							</button>
							<button type="button" :class="iconButton" title="Move discount down" :disabled="index === rows.length - 1" @click="move(index, 1)">
								<Icon name="arrowDown" :size="15" />
							</button>
							<button v-if="mergedActions" type="button" :class="iconButton" class="text-ink-red-4 hover:bg-surface-red-1" title="Remove discount" @click="remove(index)">
								<Icon name="trash" :size="15" />
							</button>
						</div>
					</td>
					<td v-if="!mergedActions" class="p-2 text-center">
						<button type="button" :class="iconButton" class="text-ink-red-4 hover:bg-surface-red-1" title="Remove discount" @click="remove(index)">
							<Icon name="trash" :size="15" />
						</button>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
