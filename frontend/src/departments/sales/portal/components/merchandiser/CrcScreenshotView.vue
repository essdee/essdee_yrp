<script setup>
import { isDisplayAttribute, displayAttributeValues } from "@/utils/item-attributes"
import { computed, useTemplateRef } from "vue"
import { formatDate, formatDatetime } from "@/components/list/format"
import { getCellKeys, getOutputRows, toSqlDatetime } from "./crc"

/** Fusion CrcScreenshotView: the off-screen, inline-styled source of the PNG (legacy calculation_result):
 * the header summary and the rounded (or manually rounded) output. */
const props = defineProps({
	crc: { type: Object, required: true },
	header: { type: Object, required: true },
	itemDetail: { type: Object, default: null },
	name: { type: String, default: "" },
})
const root = useTemplateRef("root")
defineExpose({ root })

const cellKeys = computed(() => getCellKeys(props.itemDetail))
const sizeLabels = computed(() => (props.itemDetail?.primary_attribute ? cellKeys.value : ["Default"]))
const rows = computed(() => getOutputRows(props.crc, props.header))
const documentName = computed(() => (props.name || "---") + (props.header.is_final_ratio ? " (Final Ratio)" : ""))
const time = computed(() => formatDatetime(toSqlDatetime(new Date())))

const box = "border: 1px solid #d1d5db; padding: 4px 6px"
</script>

<template>
	<div
		ref="root"
		aria-hidden="true"
		style="position: fixed; left: -10000px; top: 0; box-sizing: border-box; width: 1200px; background: #ffffff; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, Helvetica Neue, sans-serif; color: #212121"
	>
		<div style="font-size: 12px; margin-bottom: 8px; color: #555555">Time: {{ time }}</div>
		<table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 12px">
			<thead>
				<tr style="background: #f5f5f5">
					<th :style="`${box}; text-align: left`">Item Name</th>
					<th :style="`${box}; text-align: left`">Start Date</th>
					<th :style="`${box}; text-align: left`">End Date</th>
					<th :style="`${box}; text-align: right`">Plan Qty</th>
					<th :style="`${box}; text-align: left`">Document</th>
					<th :style="`${box}; text-align: left`">Based On</th>
				</tr>
			</thead>
			<tbody>
				<tr>
					<td :style="box">{{ header.item || "---" }}</td>
					<td :style="box">{{ formatDate(header.start_date) }}</td>
					<td :style="box">{{ formatDate(header.end_date) }}</td>
					<td :style="`${box}; text-align: right`">{{ header.plan_qty || 0 }}</td>
					<td :style="box">{{ documentName }}</td>
					<td :style="box">{{ header.calculation_based_on }}</td>
				</tr>
			</tbody>
		</table>
		<table style="width: 100%; border-collapse: collapse; font-size: 11px">
			<thead>
				<tr style="background: #f5f5f5">
					<th v-for="attribute in (itemDetail?.attributes || []).filter(isDisplayAttribute)" :key="attribute" :style="`${box}; text-align: left`">{{ attribute }}</th>
					<th v-for="label in sizeLabels" :key="label" :style="`${box}; text-align: center`">{{ label }}</th>
					<th :style="`${box}; text-align: center`">Total</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="(entry, index) in rows" :key="index">
					<td v-for="(value, position) in displayAttributeValues(entry.attributes, itemDetail?.attributes)" :key="position" :style="box">{{ value }}</td>
					<td v-for="key in cellKeys" :key="key" :style="`${box}; text-align: right`">{{ entry.qty[key] || 0 }}</td>
					<td :style="`${box}; text-align: right; font-weight: 600`">{{ entry.total || 0 }}</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
