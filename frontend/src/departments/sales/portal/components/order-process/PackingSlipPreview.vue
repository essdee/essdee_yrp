<script setup>
import { computed } from "vue"
import { formatNumber } from "@/components/list/format"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { itemsToGrid } from "@/components/detail/grid/grid"
import LinkTitle from "@/components/ui/LinkTitle.vue"
import Icon from "@/components/ui/Icon.vue"
import { getTotalBoxes } from "./process"

/** Fusion PackingSlipCreationPreview: the slip as it will print, before it is created. */
const props = defineProps({
	form: { type: Object, required: true },
	items: { type: Array, default: () => [] },
	sizeTypes: { type: Object, default: () => ({}) },
	customerName: { type: String, default: "" },
	totalBoxes: { type: Number, default: 0 },
	previewDate: { type: Date, default: () => new Date() },
})

const unique = (values) => [...new Set(values.filter((value) => value !== null && value !== undefined && value !== ""))]
const keyOf = (item) => item._client_key || item.key
/** Fusion prints sized items and attribute items as separate sections. */
const sections = computed(() => {
	const sized = props.items.filter((item) => props.sizeTypes[item.size_type])
	const others = props.items.filter((item) => !props.sizeTypes[item.size_type])
	return [
		{ key: "size-type", title: "Size Type Items", items: sized },
		{ key: "attribute", title: "Attribute Items", items: others },
	].filter((section) => section.items.length).map((section) => ({ ...section, grid: itemsToGrid(section.items.map((item) => ({ ...item, comment: "" })), props.sizeTypes, keyOf) }))
})
const TRAILING = [
	{ key: "multiplier", label: "Multiplier", width: 70 },
	{ key: "carton", label: "Cartons", width: 72 },
	{ key: "total_boxes", label: "Total Boxes", width: 72 },
	{ key: "scheme", label: "Scheme", width: 68 },
]
const orderTypes = computed(() => unique(props.items.map((item) => item.order_type)).join(", "))
const totalCartons = computed(() => {
	if (props.form.disableCarton) return 0
	const numbers = unique(props.items.flatMap((item) => item.carton_nos ?? []))
	return numbers.length || props.items.reduce((total, item) => total + Math.max(0, Number(item.carton || 0)), 0)
})
const pad = (value) => String(value).padStart(2, "0")
const previewDateText = computed(() => {
	const date = props.previewDate
	const hours = date.getHours()
	const time = `${pad(hours % 12 || 12)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${hours >= 12 ? "PM" : "AM"}`
	return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${time}`
})
const reference = computed(() => [
	["Packing Slip No", "To be generated"],
	["Date", previewDateText.value],
	["Order Sheet Nos", unique(props.items.map((item) => item.order_sheet_no)).join(", ") || "—"],
	["Transport", props.form.transport || "--"],
])
const footer = computed(() => [
	["Customer", props.customerName || props.form.customer],
	["Sales Partner", props.form.salesPartner],
	["Price List", props.form.priceList],
	["Checked By", ""],
	["Dispatch From", props.form.dispatchLocation, "Warehouse"],
	["Packing Team", props.form.packingTeam],
])

function cartons(item) {
	return props.form.disableCarton ? "Disabled" : Number(item.carton || 0)
}

const card = "overflow-hidden rounded-lg border border-outline-gray-2 bg-surface-cards"
</script>

<template>
	<article class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3" data-packing-preview>
		<header :class="card" class="p-3">
			<div class="flex flex-wrap items-baseline gap-2">
				<h3 class="text-base font-semibold text-ink-gray-9">Packing Slip</h3>
				<span v-if="orderTypes" class="text-sm text-ink-gray-5">({{ orderTypes }})</span>
			</div>
			<div class="mt-2 grid gap-3 md:grid-cols-2">
				<div>
					<p class="flex items-center gap-1 text-xs font-semibold text-ink-gray-5"><Icon name="mapPin" :size="14" />Deliver To</p>
					<p class="mt-1 text-sm whitespace-pre-line text-ink-gray-8">{{ form.deliverTo || "--" }}</p>
				</div>
				<dl class="grid gap-1 text-sm">
					<div v-for="[label, value] in reference" :key="label" class="grid grid-cols-[130px_1fr] gap-2">
						<dt class="text-ink-gray-5">{{ label }}:</dt>
						<dd class="text-ink-gray-8">{{ value }}</dd>
					</div>
				</dl>
			</div>
		</header>

		<section v-for="section in sections" :key="section.key" :class="card">
			<h3 class="border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2 text-sm font-semibold text-ink-gray-9">{{ section.title }}</h3>
			<ItemSizeGrid
				:grid="section.grid"
				:header-types="Object.keys(sizeTypes)"
				:trailing-columns="TRAILING"
				:sortable="false"
				:widths="{ item: 160, slot: 58, attribute: 72 }"
				quantity-label="Boxes"
				compact
			>
				<template #cell="{ value }">{{ Number(value) ? formatNumber(Number(value)) : "—" }}</template>
				<template #total="{ group: { item } }">{{ formatNumber(getTotalBoxes(item)) }}</template>
				<template #trailing="{ group: { item }, column }">
					<template v-if="column.key === 'multiplier'">{{ formatNumber(item.multiplier || 1) }}</template>
					<span v-else-if="column.key === 'carton'" :title="(item.carton_nos ?? []).join(', ') || undefined">{{ cartons(item) }}</span>
					<span v-else-if="column.key === 'total_boxes'" class="font-semibold">{{ formatNumber(getTotalBoxes(item) * Number(item.multiplier || 1)) }}</span>
					<template v-else>{{ item.scheme || "—" }}</template>
				</template>
			</ItemSizeGrid>
		</section>

		<section :class="card" class="grid gap-3 p-3 sm:grid-cols-3">
			<div data-preview-schemes>
				<p class="text-xs font-medium text-ink-gray-5">Schemes</p>
				<p class="mt-1 font-semibold text-ink-gray-9">{{ unique(form.schemes ?? []).join(", ") || "—" }}</p>
			</div>
			<div data-preview-cartons>
				<p class="text-xs font-medium text-ink-gray-5">Total Cartons</p>
				<p class="mt-1 font-semibold text-ink-gray-9">{{ form.disableCarton ? "Disabled" : formatNumber(totalCartons) }}</p>
			</div>
			<div data-preview-total>
				<p class="text-xs font-medium text-ink-gray-5">Grand Total</p>
				<p class="mt-1 font-semibold text-ink-gray-9">{{ formatNumber(totalBoxes) }} boxes</p>
			</div>
		</section>

		<section :class="card" class="p-3">
			<h3 class="text-sm font-semibold text-ink-gray-9">Packing Slip Comments</h3>
			<p class="mt-1 whitespace-pre-wrap text-ink-gray-8">{{ form.comments || "—" }}</p>
		</section>

		<footer :class="card">
			<h3 class="border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2 text-sm font-semibold text-ink-gray-9">Additional Information</h3>
			<dl class="grid sm:grid-cols-2 lg:grid-cols-3">
				<div v-for="[label, value, doctype] in footer" :key="label" class="border-b border-outline-gray-1 p-3">
					<dt class="text-xs font-medium text-ink-gray-5">{{ label }}</dt>
					<dd class="mt-1 font-medium text-ink-gray-8"><LinkTitle v-if="doctype" :doctype="doctype" :value="value" /><template v-else>{{ value || "—" }}</template></dd>
				</div>
			</dl>
		</footer>
	</article>
</template>
