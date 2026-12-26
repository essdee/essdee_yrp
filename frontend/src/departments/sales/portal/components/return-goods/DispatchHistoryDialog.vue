<script setup>
import { computed, ref, watch } from "vue"
import { getDispatchHistory } from "@/api/return-goods"
import { formatCurrency, formatDate, formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { useToastStore } from "@/stores/toast"

/** Fusion DispatchHistoryDialog: the item's dispatches newest first until they cover the return, and the
 * newest dispatch's rate per size against the entry's current rate. */
const props = defineProps({
	name: { type: String, required: true },
	/** The grid row clicked: its template, and per size the amount and billing quantity. */
	item: { type: Object, default: null },
	canApply: Boolean,
})
const emit = defineEmits(["use-rate"])
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const history = ref(null)
const isLoading = ref(false)
const cell = "border-b border-outline-gray-1 px-2 py-1.5"
const rows = computed(() => history.value?.rows ?? [])
const slips = computed(() => history.value?.packing_slips ?? [])
const comparison = computed(() => {
	const rates = {}
	for (const row of rows.value) if (rates[row.size] == null) rates[row.size] = row.rate
	return Object.entries(rates)
		.filter(([, rate]) => rate)
		.map(([size, rate]) => {
			const billing = props.item?.billing?.[size]
			const current = billing ? Math.round(((props.item.amount?.[size] ?? 0) / billing) * 100) / 100 : 0
			return { size, dispatched: rate, current, difference: Math.round((rate - current) * 100) / 100 }
		})
})
const ratesMatch = computed(() => comparison.value.every((row) => row.difference === 0))

async function load() {
	isLoading.value = true
	history.value = null
	try {
		history.value = await getDispatchHistory(props.name, props.item.product)
	} catch (error) {
		toast.error("Error", error?.message || "Failed to load dispatch history")
	} finally {
		isLoading.value = false
	}
}

function useRate() {
	emit("use-rate", { product: props.item.product, rates: Object.fromEntries(comparison.value.map((row) => [row.size, row.dispatched])) })
	open.value = false
}

watch(() => [open.value, props.name, props.item?.product], ([isOpen]) => isOpen && props.item && load(), { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" title="Dispatch History" icon="clock" size="wide">
		<p v-if="isLoading" class="py-8 text-center text-sm text-ink-gray-5">Loading dispatch history…</p>
		<div v-else-if="slips.length" class="flex flex-col gap-3" data-dispatch-history>
			<p class="text-sm font-semibold text-ink-gray-9">{{ item?.product_name }}</p>
			<template v-if="comparison.length">
				<table class="w-full text-sm">
					<thead class="text-xs text-ink-gray-5">
						<tr>
							<th :class="cell" class="text-left">Size</th>
							<th :class="cell" class="text-right">Dispatched</th>
							<th :class="cell" class="text-right">Current</th>
							<th :class="cell" class="text-right">Difference</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in comparison" :key="row.size">
							<td :class="cell">{{ row.size }}</td>
							<td :class="cell" class="text-right tabular-nums">{{ formatCurrency(row.dispatched) }}</td>
							<td :class="cell" class="text-right tabular-nums">{{ formatCurrency(row.current) }}</td>
							<td :class="[cell, row.difference ? 'text-ink-red-4' : 'text-ink-green-3']" class="text-right tabular-nums">{{ formatCurrency(row.difference) }}</td>
						</tr>
					</tbody>
				</table>
				<p v-if="ratesMatch" class="text-xs font-medium text-ink-green-3">Rates match</p>
				<p class="text-xs text-ink-gray-5">Rate per {{ history.billing_uom }} from each variant’s latest remaining dispatch</p>
			</template>
			<p v-else class="text-sm text-ink-gray-5">Dispatch history found but no rate data available</p>
			<div class="overflow-x-auto rounded-md border border-outline-gray-1">
				<table class="w-full text-sm" data-variant-history>
					<thead class="text-xs text-ink-gray-5">
						<tr>
							<th :class="cell" class="text-left">Item Variant</th>
							<th :class="cell" class="text-left">Packing Slip</th>
							<th :class="cell" class="text-left">Date</th>
							<th :class="cell" class="text-left">Sales Invoice</th>
							<th :class="cell" class="text-right">Qty ({{ history.billing_uom }})</th>
							<th :class="cell" class="text-right">Value</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in rows" :key="`${row.item_variant}:${row.packing_slip}`">
							<td :class="cell">{{ row.item_variant }}</td>
							<td :class="cell">{{ row.packing_slip }}</td>
							<td :class="cell" class="whitespace-nowrap">{{ formatDate(row.posting_date) }}</td>
							<td :class="cell">{{ row.invoice_no || "-" }}</td>
							<td :class="cell" class="text-right tabular-nums">{{ formatNumber(row.quantity) }}</td>
							<td :class="cell" class="text-right tabular-nums">{{ formatCurrency(row.value) }}</td>
						</tr>
					</tbody>
				</table>
			</div>
			<p class="text-xs text-ink-gray-5">Returned {{ formatNumber(history.returned_qty) }} {{ history.billing_uom }}{{ history.fully_covered ? "" : " — not fully covered by dispatches" }}</p>
		</div>
		<div v-else-if="history" class="py-8 text-center text-ink-gray-5">
			<p class="text-sm font-medium">No dispatch history found</p>
			<p class="mt-1 text-xs">No Packing Slips found for this item and customer</p>
		</div>
		<template #footer>
			<Button variant="outline" @click="open = false">Close</Button>
			<Button v-if="canApply && comparison.length && !ratesMatch" variant="solid" @click="useRate">Use Dispatched Rate</Button>
		</template>
	</Dialog>
</template>
