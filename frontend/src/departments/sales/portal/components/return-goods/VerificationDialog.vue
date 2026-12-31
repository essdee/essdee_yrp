<script setup>
import { computed, ref, watch } from "vue"
import { downloadVerification, getVerification, verifyReturnGoods } from "@/api/return-goods"
import { formatCurrency, formatDate, formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { useToastStore } from "@/stores/toast"

/** Fusion VerificationDialog: each returned item against the customer's dispatches, newest first, with the
 * slip, invoice, date and rate of every row Verify makes. */
const props = defineProps({ name: { type: String, required: true }, canVerify: Boolean })
const emit = defineEmits(["verified"])
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const data = ref(null)
const isLoading = ref(false)
const isBusy = ref(false)
const items = computed(() => data.value?.items ?? [])
const anyMissingRate = computed(() => items.value.some((item) => item.rows.some((row) => !row.rate)))
const sumOf = (rows, test) => rows.filter(test).reduce((total, row) => total + row.quantity * row.billing_factor, 0)
const rowAmount = (row) => (row.quantity || 0) * (row.rate || 0)
const totalAmount = (rows) => rows.reduce((total, row) => total + rowAmount(row), 0)
const COLUMNS = ["Variant", "UOM", "Qty", "Date", "Source Packing Slip / Sales Invoice", "Rate", "Scheme", "Amount"]

async function load() {
	isLoading.value = true
	data.value = null
	try {
		data.value = await getVerification(props.name)
	} catch (error) {
		toast.error("Error", error?.message || "Failed to load verification data")
	} finally {
		isLoading.value = false
	}
}

async function verify() {
	isBusy.value = true
	try {
		await verifyReturnGoods(props.name)
		toast.success("Verified", `${props.name} has been verified`)
		open.value = false
		emit("verified")
	} catch (error) {
		toast.error("Verify Failed", error?.message || "Failed to verify")
	} finally {
		isBusy.value = false
	}
}

async function download() {
	try {
		await downloadVerification(props.name)
	} catch (error) {
		toast.error("Download Failed", error?.message || "Failed to download PDF")
	}
}

watch(open, (isOpen) => isOpen && load())
</script>

<template>
	<Dialog v-model:open="open" title="Return Goods Verification" :description="name" icon="shieldCheck" size="document">
		<p v-if="isLoading" class="py-8 text-center text-sm text-ink-gray-5">Loading return goods verification…</p>
		<div v-else-if="items.length" class="flex flex-col gap-4" data-verification>
			<p class="text-xs text-ink-gray-5">
				Each returned item is matched to the customer's own dispatch packing slips, newest first. Every chunk shows which packing slip and sales invoice it
				came from, its original dispatch date and rate. Quantity returned beyond everything ever dispatched is shown as
				<span class="font-medium text-ink-red-4">Over-returned</span> and priced at the last known per-unit rate. Review, then confirm to verify.
			</p>
			<section v-for="item in items" :key="item.key" class="rounded-md border border-outline-gray-2">
				<header class="flex flex-wrap items-center justify-between gap-2 border-b border-outline-gray-2 bg-surface-gray-1 px-3 py-2 text-sm">
					<span class="font-medium">{{ item.product_name }}</span>
					<span class="flex gap-3 text-xs text-ink-gray-5 tabular-nums">
						<span>Returned <b class="text-ink-gray-9">{{ formatNumber(item.returned_qty) }}</b></span>
						<span>Dispatched <b class="text-ink-gray-9">{{ formatNumber(item.dispatched_qty) }}</b></span>
						<span>{{ data.billing_uom }}</span>
					</span>
				</header>
				<div class="flex flex-col gap-2 p-3">
					<div class="flex flex-wrap gap-2 text-xs font-medium tabular-nums">
						<span class="rounded-md bg-surface-green-1 px-2 py-1 text-ink-green-3">Sold {{ formatNumber(sumOf(item.rows, (row) => row.source_packing_slip)) }} {{ data.billing_uom }}</span>
						<span v-if="sumOf(item.rows, (row) => row.is_over_return)" class="rounded-md bg-surface-red-1 px-2 py-1 text-ink-red-4">
							Over-returned {{ formatNumber(sumOf(item.rows, (row) => row.is_over_return)) }} {{ data.billing_uom }}
						</span>
						<span v-if="sumOf(item.rows, (row) => !row.source_packing_slip && !row.is_over_return)" class="rounded-md bg-surface-gray-2 px-2 py-1 text-ink-gray-6">
							Loose pieces {{ formatNumber(sumOf(item.rows, (row) => !row.source_packing_slip && !row.is_over_return)) }}
						</span>
					</div>
					<div class="overflow-x-auto rounded-md border border-outline-gray-2">
						<table class="w-full border-collapse text-xs" :aria-label="`${item.product_name} dispatch split`">
							<thead class="bg-surface-gray-1">
								<tr><th v-for="(column, index) in COLUMNS" :key="column" scope="col" class="whitespace-nowrap px-2 py-1.5 font-semibold" :class="index === 2 || index >= 5 ? 'text-right' : 'text-left'">{{ column }}</th></tr>
							</thead>
							<tbody>
								<tr v-for="(row, index) in item.rows" :key="row.name || index" class="border-t border-outline-gray-2" :class="row.is_over_return ? 'bg-surface-red-1' : ''">
									<td class="px-2 py-1 font-medium">
										{{ row.item_variant || row.item_name }}
										<span v-if="row.is_over_return" class="ml-1 font-medium text-ink-red-4">Over-returned</span>
									</td>
									<td class="px-2 py-1">{{ row.uom || '—' }}</td>
									<td class="px-2 py-1 text-right tabular-nums">{{ formatNumber(row.quantity) }}</td>
									<td class="whitespace-nowrap px-2 py-1 tabular-nums">{{ formatDate(row.posting_date) || '—' }}</td>
									<td class="px-2 py-1 text-ink-gray-5">
										<div v-if="row.source_packing_slip">PS: {{ row.source_packing_slip }}</div>
										<div v-if="row.source_sales_invoice">SI: {{ row.source_sales_invoice }}</div>
										<span v-if="!row.source_packing_slip && !row.source_sales_invoice">—</span>
									</td>
									<td class="px-2 py-1 text-right tabular-nums">{{ formatCurrency(row.rate) }}</td>
									<td class="px-2 py-1 text-right tabular-nums">
										<template v-if="row.scheme_amount != null || row.scheme_per_unit != null">
											<div>{{ formatCurrency(row.scheme_amount) }}</div>
											<div v-if="row.scheme_per_unit != null" class="text-2xs text-ink-gray-5">{{ formatCurrency(row.scheme_per_unit) }}/unit</div>
										</template>
										<span v-else>—</span>
									</td>
									<td class="px-2 py-1 text-right font-medium tabular-nums">{{ formatCurrency(rowAmount(row)) }}</td>
								</tr>
								<tr v-if="!item.rows.length"><td colspan="8" class="px-2 py-3 text-center text-ink-gray-5">No split rows.</td></tr>
							</tbody>
							<tfoot v-if="item.rows.length" class="border-t border-outline-gray-2 font-semibold">
								<tr><td colspan="7" class="px-2 py-1.5 text-right">Total</td><td class="px-2 py-1.5 text-right tabular-nums">{{ formatCurrency(totalAmount(item.rows)) }}</td></tr>
							</tfoot>
						</table>
					</div>
				</div>
			</section>
			<p v-if="anyMissingRate" class="rounded-md bg-surface-amber-1 px-3 py-2 text-xs text-ink-amber-3">
				Some chunks have no qualifying Sales Invoice; their rate is 0. You can adjust prices after verifying.
			</p>
		</div>
		<div v-else-if="data" class="py-12 text-center text-sm font-medium text-ink-gray-5">No items to verify</div>
		<template #footer>
			<Button variant="outline" @click="open = false">{{ canVerify && data?.status === "Draft" ? "Cancel" : "Close" }}</Button>
			<Button v-if="items.length" variant="outline" @click="download"><Icon name="download" :size="14" />Download PDF</Button>
			<Button v-if="canVerify && data?.status === 'Draft'" variant="solid" :loading="isBusy" @click="verify">Verify</Button>
		</template>
	</Dialog>
</template>
