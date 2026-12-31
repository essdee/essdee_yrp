<script setup>
import { isDisplayAttribute, displayAttributeValues } from "@/utils/item-attributes"
import { computed } from "vue"
import Icon from "@/components/ui/Icon.vue"
import CrcRatioRow from "./CrcRatioRow.vue"
import CrcStockChildRow from "./CrcStockChildRow.vue"
import { getCellKeys } from "./crc"

/** Fusion CrcRatioGrid: every metric block, the Stock (Pcs) rows with their under-process entries, the
 * Eventuals and Verification sections and, when manually rounded, the editable Manually Rounded rows. */
const props = defineProps({
	crc: { type: Object, required: true },
	header: { type: Object, required: true },
	itemDetail: { type: Object, default: null },
})
const emit = defineEmits(["add-stock-child", "remove-stock-child", "update-stock-child-qty", "update-stock-child-lot", "update-manually-rounded"])

const cellKeys = computed(() => getCellKeys(props.itemDetail))
const attributeNames = computed(() => (props.itemDetail?.attributes || []).filter(isDisplayAttribute))
const columnCount = computed(() => 3 + attributeNames.value.length + cellKeys.value.length)
const sizeLabels = computed(() => (props.itemDetail?.primary_attribute ? cellKeys.value : ["Default"]))

const BASES = [
	["sales_ratio", "Sales Ratio:", "int", "int"],
	["sales_ratio_perc", "Sales Ratio (%):", "float4", "none"],
	["current_order", "Current Order:", "int", "int"],
	["current_order_ratio", "Current Order (%):", "float4", "none"],
	["order_received", "Order Received:", "int", "none"],
	["order_received_ratio", "Order Received (%):", "float4", "none"],
	["stock", "Stock:", "int", "int"],
	["current_order_pcs", "Current Order (Pcs):", "int", "int"],
	["order_received_pcs", "Order Received (Pcs):", "int", "int"],
]
const EVENTUALS = [
	["evantual_stock_pcs", "Eventual Total Stock (Pcs):", "int", "int"],
	["stock_diff_evantual", "Difference in Eventual Stock (-ve for excess):", "int", "int"],
	["ev_cal1", "", "int", "none"],
	["ev_cal2", "", "float6", "float6"],
	["ev_cal3", "", "float6", "float6"],
]
const VERIFICATIONS = [
	["order_after_dispatch", "After Dispatch Current Order:", "int", "int"],
	["order_after_dispatch_ratio", "After Dispatch Current Order Ratio:", "float6", "none"],
	["req_ratio", "Required Ratio:", "float4", "none"],
	["curr_stock_ratio", "Current Stock Ratio:", "float6", "none"],
	["stock_ratio_after_lot", "Stock Ratio After this Lot:", "float6", "none"],
	["diff_1", "Difference 1:", "float4", "none"],
	["diff_2", "Difference 2:", "float4", "none"],
]

const cell = "border border-outline-gray-1 px-2 py-1"
const th = "border border-outline-gray-2 px-2 py-1 text-[11px] font-semibold tracking-wide whitespace-nowrap uppercase"
const section = "bg-surface-amber-1 px-2 py-1.5 text-[11px] font-semibold tracking-wide text-ink-amber-3 uppercase"
</script>

<template>
	<div class="overflow-x-auto rounded-md border border-outline-gray-2 bg-surface-white" data-crc-grid>
		<table class="w-full min-w-max border-collapse text-xs text-ink-gray-8">
			<thead class="sticky top-0 z-10 bg-surface-gray-2 text-ink-gray-7">
				<tr v-if="itemDetail?.size_type"><th :colspan="columnCount" :class="th" class="text-left" data-crc-size-type>{{ itemDetail.size_type }}</th></tr>
				<tr>
					<th :class="th" class="text-left">Description</th>
					<th v-for="name in attributeNames" :key="`attribute-${name}`" :class="th">{{ name }}</th>
					<th v-for="label in sizeLabels" :key="`size-${label}`" :class="th" class="text-center">{{ label }}</th>
					<th :class="th" class="text-center">Total</th>
					<th :class="th" class="text-center">Lot</th>
				</tr>
			</thead>
			<tbody>
				<CrcRatioRow v-for="[key, label, format, totalFormat] in BASES" :key="key" :entries="crc[key]" :label="label" :format="format" :total-format="totalFormat" :cell-keys="cellKeys" :attribute-names="itemDetail?.attributes" />
				<template v-for="(parent, i) in crc.stock_pcs" :key="`stock-${i}`">
					<tr>
						<td :class="cell" class="whitespace-nowrap">
							<span class="inline-flex items-center gap-1.5">
								<span class="text-[11px] font-semibold text-ink-gray-8">Stock (Pcs):</span>
								<button type="button" class="rounded-sm bg-surface-gray-2 p-1 text-ink-gray-8 hover:bg-surface-gray-3" aria-label="Add stock entry" @click="emit('add-stock-child', i)">
									<Icon name="plus" :size="14" />
								</button>
							</span>
						</td>
						<td v-for="(value, position) in displayAttributeValues(parent.attributes, itemDetail?.attributes)" :key="`a-${position}`" :class="cell" class="whitespace-nowrap text-ink-gray-5">{{ value }}</td>
						<td v-for="key in cellKeys" :key="`q-${key}`" :class="cell" class="text-right tabular-nums">{{ parent.qty[key] || 0 }}</td>
						<td :class="cell" class="text-right font-medium tabular-nums">{{ parent.total || 0 }}</td>
						<td :class="cell" class="text-center text-ink-gray-5">---</td>
					</tr>
					<CrcStockChildRow
						v-for="(child, index) in parent.childrens"
						:key="`child-${i}-${index}`"
						:child="child"
						:cell-keys="cellKeys" :attribute-names="itemDetail?.attributes"
						@update-qty="(key, value) => emit('update-stock-child-qty', i, index, key, value)"
						@update-lot="(value) => emit('update-stock-child-lot', i, index, value)"
						@remove="emit('remove-stock-child', i, index)"
					/>
					<tr>
						<td :class="cell" class="whitespace-nowrap"><span class="text-[11px] font-semibold text-ink-gray-8">Stock Total (Pcs):</span></td>
						<td v-for="(value, position) in displayAttributeValues(crc.stock_tot_pcs[i].attributes, itemDetail?.attributes)" :key="`t-${position}`" :class="cell" class="whitespace-nowrap text-ink-gray-5">{{ value }}</td>
						<td v-for="key in cellKeys" :key="`tq-${key}`" :class="cell" class="text-right tabular-nums">{{ crc.stock_tot_pcs[i].qty[key] || 0 }}</td>
						<td :class="cell" class="text-right font-medium tabular-nums">{{ crc.stock_tot_pcs[i].total || 0 }}</td>
						<td :class="cell" class="text-center text-ink-gray-5">---</td>
					</tr>
				</template>
				<tr>
					<td :colspan="columnCount" :class="section">Eventuals:</td>
				</tr>
				<CrcRatioRow v-for="[key, label, format, totalFormat] in EVENTUALS" :key="key" :entries="crc[key]" :label="label" :format="format" :total-format="totalFormat" :cell-keys="cellKeys" :attribute-names="itemDetail?.attributes" />
				<CrcRatioRow :entries="crc.cutting_ratio" label="Cutting Ratio:" :cell-keys="cellKeys" :attribute-names="itemDetail?.attributes" />
				<CrcRatioRow :entries="crc.cutting_ratio_rounded_100" label="Cutting Ratio Rounded of 100:" :cell-keys="cellKeys" :attribute-names="itemDetail?.attributes" bold />
				<template v-if="header.is_manually_round">
					<tr v-for="(entry, i) in crc.manually_rounded" :key="`manual-${i}`" class="bg-surface-green-1" data-crc-manual>
						<td :class="cell" class="whitespace-nowrap">
							<span v-if="i === 0" class="text-[11px] font-semibold text-ink-gray-8">Manually Rounded:</span>
						</td>
						<td v-for="(value, position) in displayAttributeValues(entry.attributes, itemDetail?.attributes)" :key="`m-${position}`" :class="cell" class="font-semibold whitespace-nowrap text-ink-gray-5">{{ value }}</td>
						<td v-for="key in cellKeys" :key="`mq-${key}`" class="border border-outline-gray-1 px-1.5 py-0.5">
							<input
								type="number"
								:value="entry.qty[key] || 0"
								:aria-label="`Manually rounded ${key}`"
								class="w-20 rounded-sm border border-outline-gray-2 bg-surface-white px-1.5 py-0.5 text-right text-xs font-semibold tabular-nums outline-none focus:border-outline-gray-4"
								@input="emit('update-manually-rounded', i, key, $event.target.value)"
							/>
						</td>
						<td :class="cell" class="text-right font-semibold tabular-nums">{{ entry.total || 0 }}</td>
						<td :class="cell" class="text-center text-ink-gray-5">---</td>
					</tr>
				</template>
				<CrcRatioRow :entries="crc.stock_qty_after_lot" label="Total Quantity After This Lot:" :cell-keys="cellKeys" :attribute-names="itemDetail?.attributes" />
				<tr>
					<td :colspan="columnCount" :class="section">Verification:</td>
				</tr>
				<CrcRatioRow v-for="[key, label, format, totalFormat] in VERIFICATIONS" :key="key" :entries="crc[key]" :label="label" :format="format" :total-format="totalFormat" :cell-keys="cellKeys" :attribute-names="itemDetail?.attributes" />
			</tbody>
		</table>
	</div>
</template>
