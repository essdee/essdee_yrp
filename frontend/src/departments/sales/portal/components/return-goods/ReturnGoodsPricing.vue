<script setup>
import { computed, reactive, ref, watch } from "vue"
import { updatePrices } from "@/api/return-goods"
import { getSizeColumns } from "@/components/detail/grid/grid"
import ItemSizeGridSection from "@/components/detail/grid/ItemSizeGridSection.vue"
import SizeHeader from "@/components/detail/grid/SizeHeader.vue"
import { formatCurrency, formatNumber, formatDate } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Select from "@/components/ui/Select.vue"
import { useToastStore } from "@/stores/toast"
import { getEstimate, getGroupAmount, getPriceGroups, getRateRows, hasAllRates, signedAmount, toRates } from "./return-goods"

/** Fusion price edit mode (Verified or Rejected, Accounts): the Size-wise Rates per billing UOM, the deductions,
 * the expected tax and the estimated Credit Note, then the CN Value summary. Save Prices sits in the dialog footer. */
const props = defineProps({
	detail: { type: Object, required: true },
	grid: { type: Object, default: null },
	editable: Boolean,
})
const emit = defineEmits(["saved"])

const toast = useToastStore()
const groups = computed(() => getPriceGroups(props.detail.line_items))
const rateRows = computed(() => getRateRows(props.grid, groups.value))
const headers = computed(() => getSizeColumns(props.grid?.size_types ?? {}, (rateRows.value ?? []).map((row) => row.size_type)))
const rates = ref({})
const deductions = ref([])
const taxAmount = ref(0)
const draft = reactive({ type: "", amount: 0 })
const isSaving = ref(false)
const savedDeductions = computed(() => (props.detail.deductions ?? []).reduce((total, row) => total + Number(row.amount || 0), 0))
const estimate = computed(() => getEstimate(groups.value, rates.value, deductions.value, taxAmount.value))
const isPriced = computed(() => hasAllRates(groups.value, rates.value))
const canSave = computed(() => props.editable && isPriced.value && !isSaving.value)
const input =
	"h-control w-24 rounded-sm border border-outline-gray-2 bg-surface-cards px-1 text-right text-sm tabular-nums focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
const cell = "border-b border-outline-gray-1 px-2 py-1.5"
const heading = "mb-2 text-xs font-semibold tracking-wide text-ink-gray-5 uppercase"
const DISPATCH_COLUMNS = [{ key: "posting_date", label: "Dispatch Date" }, { key: "source", label: "Packing Slip · Invoice" }]
const DISPATCH_TRAILING = [{ key: "amount", label: "Amount", width: 104 }, { key: "is_overwritten", label: "Overwritten", width: 84 }]

function reset() {
	rates.value = Object.fromEntries(groups.value.map((group) => [group.key, group.unit_rate]))
	deductions.value = (props.detail.deductions ?? []).map((row) => ({ ...row }))
	taxAmount.value = props.detail.checklist_tax_amount || 0
}

function amountOf(keys) {
	return groups.value.filter((group) => keys.includes(group.key)).reduce((total, group) => total + getGroupAmount(group, rates.value), 0)
}

/** Fusion setEditedSizeRate: one size's rate prices it in every UOM. */
function setCellRate(keys, value) {
	rates.value = { ...rates.value, ...Object.fromEntries(keys.map((key) => [key, value])) }
}

function addDeduction() {
	const amount = Number(draft.amount)
	if (!draft.type || !(amount > 0)) return
	deductions.value.push({ deduction_type: draft.type, amount })
	Object.assign(draft, { type: "", amount: 0 })
}

async function save() {
	isSaving.value = true
	try {
		await updatePrices(props.detail.name, toRates(groups.value, rates.value), deductions.value, Number(taxAmount.value) || 0)
		toast.success("Saved", "Prices and deductions saved successfully")
		emit("saved")
	} catch (error) {
		toast.error("Save Failed", error?.message || "Failed to save prices")
	} finally {
		isSaving.value = false
	}
}

watch(() => [props.detail.name, props.detail.modified, props.editable], reset, { immediate: true })
/** Fusion "Use dispatched rate": billing-UOM rates per price group key. */
function setRates(values) {
	rates.value = { ...rates.value, ...values }
}

defineExpose({ setRates, save, canSave, isSaving, isPriced })
</script>

<template>
	<section class="flex flex-col gap-3" data-return-goods-pricing>
		<div v-if="rateRows" data-size-wise-rates>
			<p :class="heading">Size-wise Rates <span class="font-normal normal-case">(per {{ detail.billing_uom }})</span></p>
			<div class="overflow-x-auto rounded-md border border-outline-gray-2">
				<table class="w-max min-w-full text-xs">
					<thead class="bg-surface-gray-1 text-ink-gray-5">
						<tr>
							<th :class="cell" class="min-w-44 text-left">Item Name</th>
							<th v-for="column in headers" :key="column.slot" :class="cell" class="min-w-28 text-center"><SizeHeader :lines="column.lines" /></th>
							<th :class="cell" class="min-w-28 text-right">Amount</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in rateRows" :key="row.product" data-rate-row>
							<td :class="cell" class="font-medium">{{ row.product_name }}</td>
							<td v-for="column in headers" :key="column.slot" :class="cell" class="text-center">
								<template v-if="row.cells[column.index]">
									<input
										v-if="editable"
										:value="rates[row.cells[column.index][0]]"
										type="number"
										min="0"
										step="0.01"
										placeholder="0"
										:class="input"
										:aria-label="`Rate for ${row.product_name} ${column.lines.join(' ')}`"
										@input="setCellRate(row.cells[column.index], $event.target.value === '' ? '' : Number($event.target.value))"
									/>
									<span v-else class="tabular-nums">{{ formatCurrency(rates[row.cells[column.index][0]]) }}</span>
								</template>
								<span v-else class="text-ink-gray-3">-</span>
							</td>
							<td :class="cell" class="text-right font-medium text-ink-blue-3 tabular-nums">{{ formatCurrency(amountOf(row.cells.flat().filter(Boolean))) }}</td>
						</tr>
					</tbody>
					<tfoot class="bg-surface-gray-1">
						<tr>
							<td :colspan="headers.length + 1" :class="cell" class="text-right font-semibold">Grand Total</td>
							<td :class="cell" class="text-right font-bold text-ink-blue-3 tabular-nums">{{ formatCurrency(estimate.cnValue) }}</td>
						</tr>
					</tfoot>
				</table>
			</div>
		</div>

		<div v-else class="overflow-x-auto rounded-md border border-outline-gray-2" data-price-groups>
			<p class="border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2 text-xs font-semibold tracking-wide text-ink-gray-5 uppercase">
				Pricing
				<span class="font-normal normal-case">(one rate per {{ detail.billing_uom }} per item/size — distributed across the dispatched rates)</span>
			</p>
			<table class="w-full min-w-max text-sm">
				<thead class="text-xs text-ink-gray-5">
					<tr>
						<th :class="cell" class="text-left">Item</th>
						<th :class="cell" class="text-left">Size</th>
						<th :class="cell" class="text-center">UOM</th>
						<th :class="cell" class="text-right">Qty</th>
						<th :class="cell" class="text-right">Rate / {{ detail.billing_uom }}</th>
						<th :class="cell" class="text-right">Amount</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="group in groups" :key="group.key" data-price-group>
						<td :class="cell">{{ group.product_name }}</td>
						<td :class="cell">{{ group.size || "-" }}</td>
						<td :class="cell" class="text-center">{{ group.uom }}</td>
						<td :class="cell" class="text-right tabular-nums">{{ formatNumber(group.quantity) }}</td>
						<td :class="cell" class="text-right">
							<input v-if="editable" v-model.number="rates[group.key]" type="number" min="0" step="0.01" placeholder="0" :class="input" :aria-label="`Rate for ${group.item_variant}`" />
							<span v-else class="tabular-nums">{{ formatCurrency(group.unit_rate) }}</span>
						</td>
						<td :class="cell" class="text-right font-medium text-ink-blue-3 tabular-nums">{{ formatCurrency(getGroupAmount(group, rates)) }}</td>
					</tr>
				</tbody>
			</table>
		</div>

		<details v-if="detail.line_items.some((line) => line.posting_date || line.source_packing_slip || line.source_sales_invoice)" class="text-xs" data-dispatch-splits>
			<summary class="cursor-pointer text-ink-gray-5 select-none">Dispatch breakdown ({{ detail.line_items.length }} batch{{ detail.line_items.length === 1 ? "" : "es" }})</summary>
			<ItemSizeGridSection v-if="grid?.dispatch" class="mt-2" :grid="grid.dispatch" :extra-columns="DISPATCH_COLUMNS" :trailing-columns="DISPATCH_TRAILING" :sortable="false" compact>
				<template #extra="{ group, column }">
					<span v-if="column.key === 'posting_date'" class="tabular-nums">{{ group.posting_date ? formatDate(group.posting_date) : "—" }}</span>
					<span v-else class="block break-words text-2xs leading-tight">{{ [group.source_packing_slip, group.source_sales_invoice].filter(Boolean).join(" · ") || "—" }}</span>
				</template>
				<template #trailing="{ group, column }">
					<template v-if="column.key === 'amount'">{{ formatCurrency(Object.values(group.amount ?? {}).reduce((total, value) => total + Number(value || 0), 0)) }}</template>
					<template v-else>{{ group.is_overwritten ? "Yes" : "No" }}</template>
				</template>
			</ItemSizeGridSection>
		</details>

		<div v-if="editable" class="border-t border-outline-gray-1 pt-3" data-deductions>
			<p :class="heading">Deductions</p>
			<div class="flex flex-col gap-1.5">
				<div v-for="(row, index) in deductions" :key="index" class="flex items-center gap-2 text-sm">
					<div class="min-w-0 flex-1"><Select v-model="row.deduction_type" placeholder="Select type" :options="detail.deduction_types" /></div>
					<input v-model.number="row.amount" type="number" min="0" placeholder="Amount" :class="input" aria-label="Deduction amount" />
					<Button variant="ghost" :aria-label="`Remove ${row.deduction_type}`" @click="deductions.splice(index, 1)"><Icon name="trash" :size="12" /></Button>
				</div>
				<div class="flex items-center gap-2">
					<div class="min-w-0 flex-1"><Select v-model="draft.type" placeholder="Select deduction type" :options="detail.deduction_types" /></div>
					<input v-model.number="draft.amount" type="number" min="0" placeholder="Amount" :class="input" aria-label="New deduction amount" />
					<Button variant="subtle" aria-label="Add deduction" :disabled="!draft.type || !(Number(draft.amount) > 0)" @click="addDeduction"><Icon name="plus" :size="14" /></Button>
				</div>
			</div>
			<label class="mt-3 flex items-center justify-between gap-2 border-t border-outline-gray-1 pt-3 text-sm">
				<span class="text-ink-gray-5">Tax Amount</span>
				<span class="flex items-center gap-1 text-ink-gray-5">₹<input v-model.number="taxAmount" type="number" min="0" step="0.01" placeholder="0" :class="input" /></span>
			</label>
			<dl v-if="estimate.cnValue > 0" class="mt-3 grid gap-1 border-t border-outline-gray-1 pt-3 text-sm" data-cn-estimate>
				<div class="flex justify-between"><dt class="text-ink-gray-5">Estimated CN Value</dt><dd class="font-semibold tabular-nums">{{ formatCurrency(estimate.cnValue) }}</dd></div>
				<div v-if="estimate.totalDeductions" class="flex justify-between">
					<dt class="text-ink-gray-5">{{ estimate.totalDeductions > 0 ? "Less" : "Add" }}: Deductions</dt>
					<dd class="tabular-nums" :class="estimate.totalDeductions > 0 ? 'text-ink-red-4' : 'text-ink-green-3'">{{ signedAmount(estimate.totalDeductions) }}</dd>
				</div>
				<div class="flex justify-between border-t border-outline-gray-1 pt-1 text-base"><dt class="font-semibold">Estimated Final CN</dt><dd class="font-bold text-ink-blue-3 tabular-nums">{{ formatCurrency(estimate.finalCn) }}</dd></div>
				<template v-if="Number(taxAmount) > 0">
					<div class="flex justify-between"><dt class="text-ink-gray-5">+ Tax Amount</dt><dd class="tabular-nums">{{ formatCurrency(Number(taxAmount)) }}</dd></div>
					<div class="flex justify-between border-t border-outline-gray-1 pt-1 text-base"><dt class="font-semibold">Estimated CN Total</dt><dd class="font-bold text-ink-green-3 tabular-nums">{{ formatCurrency(estimate.total) }}</dd></div>
				</template>
			</dl>
		</div>
		<div v-else-if="detail.deductions.length" class="border-t border-outline-gray-1 pt-3" data-deductions>
			<p :class="heading">Deductions</p>
			<ul class="flex flex-col gap-1 text-sm">
				<li v-for="(row, index) in detail.deductions" :key="`${row.deduction_type}-${index}`" class="flex justify-between">
					<span>{{ row.deduction_type }}</span>
					<span class="font-medium tabular-nums" :class="row.amount > 0 ? 'text-ink-red-4' : 'text-ink-green-3'">{{ row.amount ? signedAmount(row.amount) : "-" }}</span>
				</li>
				<li class="flex justify-between border-t border-outline-gray-1 pt-1">
					<span class="font-medium text-ink-gray-5">Total Deductions</span>
					<span class="font-semibold tabular-nums" :class="savedDeductions > 0 ? 'text-ink-red-4' : 'text-ink-green-3'">{{ savedDeductions ? signedAmount(savedDeductions) : "-" }}</span>
				</li>
			</ul>
		</div>

		<dl v-if="detail.cn_value" class="grid gap-1 rounded-md bg-surface-gray-1 px-3 py-3 text-sm" data-cn-summary>
			<div class="flex justify-between"><dt class="text-ink-gray-5">CN Value</dt><dd class="font-semibold tabular-nums">{{ formatCurrency(detail.cn_value) }}</dd></div>
			<div v-if="detail.total_deductions" class="flex justify-between">
				<dt class="text-ink-gray-5">{{ detail.total_deductions > 0 ? "Less" : "Add" }}: Deductions</dt>
				<dd class="tabular-nums" :class="detail.total_deductions > 0 ? 'text-ink-red-4' : 'text-ink-green-3'">{{ signedAmount(detail.total_deductions) }}</dd>
			</div>
			<div class="flex justify-between border-t border-outline-gray-2 pt-1 text-base"><dt class="font-semibold">Estimated Final CN Value</dt><dd class="font-bold text-ink-blue-3 tabular-nums">{{ formatCurrency(detail.final_cn_value) }}</dd></div>
			<div v-if="detail.checklist_tax_amount && !detail.cn_total_taxes" class="flex justify-between"><dt class="text-ink-gray-5">+ Expected Tax Amount</dt><dd class="font-medium tabular-nums">{{ formatCurrency(detail.checklist_tax_amount) }}</dd></div>
			<div v-if="detail.checklist_tax_amount && !detail.cn_grand_total" class="flex justify-between border-t border-outline-gray-2 pt-1 text-base">
				<dt class="font-semibold">Estimated CN Total <span class="text-xs font-normal text-ink-gray-5">(incl. tax)</span></dt>
				<dd class="font-bold text-ink-green-3 tabular-nums">{{ formatCurrency((detail.final_cn_value || 0) + detail.checklist_tax_amount) }}</dd>
			</div>
			<div v-if="detail.cn_total_taxes" class="flex justify-between"><dt class="text-ink-gray-5">Taxes &amp; Charges</dt><dd class="font-medium tabular-nums">{{ formatCurrency(detail.cn_total_taxes) }}</dd></div>
			<div v-if="detail.cn_grand_total" class="flex justify-between border-t border-outline-gray-2 pt-1 text-base">
				<dt class="font-semibold">CN Grand Total <span class="text-xs font-normal text-ink-gray-5">(incl. tax)</span></dt>
				<dd class="font-bold text-ink-green-3 tabular-nums">{{ formatCurrency(detail.cn_grand_total) }}</dd>
			</div>
		</dl>
	</section>
</template>
