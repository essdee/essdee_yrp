<script setup>
import { displayAttributeValues } from "@/utils/item-attributes"
/** Fusion CrcRatioRow: one metric block, the label on its first combination row. */
const props = defineProps({
	entries: { type: Array, default: () => [] },
	label: { type: String, default: "" },
	/** int, float4 or float6 for the cells; `totalFormat` also takes none (---). */
	format: { type: String, default: "int" },
	totalFormat: { type: String, default: "int" },
	cellKeys: { type: Array, required: true },
	attributeNames: { type: Array, default: () => [] },
	bold: Boolean,
})

const DIGITS = { float4: 4, float6: 6 }

function formatValue(value, format) {
	if (format === "none") return "---"
	const number = Number(value) || 0
	return format in DIGITS ? number.toFixed(DIGITS[format]) : String(number)
}

const cell = "border border-outline-gray-1 px-2 py-1"
const emphasis = () => (props.bold ? "font-semibold text-ink-gray-9" : "")
</script>

<template>
	<tr v-for="(entry, index) in entries" :key="`${label}-${index}`" data-crc-row>
		<td :class="cell" class="whitespace-nowrap">
			<span v-if="index === 0" class="text-[11px] font-semibold text-ink-gray-8" :class="emphasis()">{{ label }}</span>
		</td>
		<td v-for="(value, position) in displayAttributeValues(entry.attributes, attributeNames)" :key="`a-${position}`" :class="[cell, emphasis()]" class="whitespace-nowrap text-ink-gray-5">{{ value }}</td>
		<td v-for="key in cellKeys" :key="`q-${key}`" :class="[cell, emphasis()]" class="text-right tabular-nums">{{ formatValue(entry.qty[key], format) }}</td>
		<td :class="[cell, emphasis()]" class="text-right tabular-nums">{{ formatValue(entry.total, totalFormat) }}</td>
		<td :class="cell" class="text-center text-ink-gray-5">---</td>
	</tr>
</template>
