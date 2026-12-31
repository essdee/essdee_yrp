<script setup>
import { computed, reactive, ref, watch } from "vue"
import * as api from "@/api/packing-slips"
import InvoicePreviewDialog from "@/components/detail/invoices/InvoicePreviewDialog.vue"
import DiscountRowsTable from "@/components/discounts/DiscountRowsTable.vue"
import { buildDiscountRows, newDiscountRow, splitDiscounts } from "@/components/discounts/discounts"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { can } from "@/permissions"
import { useToastStore } from "@/stores/toast"
import { REPRINT_REASONS, getCommercialActions, getReprintError } from "./workflow"

/** Fusion PackingSlipCommercialActions: Edit Prices, Edit Discounts, Invoice Preview, Show Invoice, Print
 * (one print per enable, else Request Reprint) and the reviewers' pending reprint requests. */
const props = defineProps({ detail: { type: Object, required: true } })
const emit = defineEmits(["changed", "printed"])

const toast = useToastStore()
const mode = ref("")
const loading = ref(false)
const busy = ref(false)
const priceData = ref(null)
const priceRows = ref([])
const previewData = ref(null)
const previewError = ref("")
const isInvoiceOpen = ref(false)
const discountData = ref(null)
const discountRows = ref([])
const freightPerCarton = ref(0)
const printForm = reactive({ reason: "", remarks: "" })
const printRequests = ref([])
const canReview = computed(() => can("components.packingSlipCommercialActions.reviewPrintRequests"))

const actions = computed(() => getCommercialActions(props.detail, can))
const name = computed(() => props.detail.name)
const money = (value) =>
	value == null ? "—" : Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const grandPriceTotal = computed(() =>
	priceRows.value.reduce((sum, row) => sum + (Number(row.billing_quantity) || 0) * (Number(row.billing_price) || 0), 0),
)
const titles = computed(() => ({
	prices: `Edit Prices — ${name.value}`,
	discounts: `Edit Discounts — ${name.value}`,
	preview: `Invoice Preview — ${name.value}`,
	print: `${name.value} Printing`,
	reprint: `Request Reprint — ${name.value}`,
}))
const isOpen = computed({
	get: () => Boolean(mode.value),
	set: (open) => {
		if (!open) mode.value = ""
	},
})

async function openPrices() {
	mode.value = "prices"
	loading.value = true
	try {
		priceData.value = await api.getItemPrices(name.value)
		priceRows.value = (priceData.value?.rows ?? []).map((row) => ({ ...row }))
	} catch (error) {
		toast.error("Prices Failed", error?.message || "Could not load prices")
		mode.value = ""
	} finally {
		loading.value = false
	}
}

async function savePrices() {
	const invalid = priceRows.value.find((row) => !row.is_non_priced && (row.billing_price === "" || row.billing_price == null || Number(row.billing_price) < 0))
	if (invalid) return toast.warn("Invalid Price", `Enter a valid price for ${invalid.item_name}`)
	busy.value = true
	try {
		const prices = priceRows.value
			.filter((row) => !row.is_non_priced)
			.map((row) => ({ item_variant: row.item_variant, billing_price: Number(row.billing_price) }))
		await api.updateItemPrices(name.value, prices)
		toast.success("Prices Saved", "Scheme and deductions were recalculated")
		mode.value = ""
		emit("changed")
	} catch (error) {
		toast.error("Save Failed", error?.message || "Could not update prices")
	} finally {
		busy.value = false
	}
}

async function openDiscounts() {
	mode.value = "discounts"
	loading.value = true
	try {
		discountData.value = await api.getPackingSlipDiscounts(name.value)
		const split = splitDiscounts(discountData.value?.discounts || discountData.value?.default_discounts, discountData.value?.suggested_per_carton, "Customer Default")
		discountRows.value = split.rows
		freightPerCarton.value = split.freightPerCarton
	} catch (error) {
		toast.error("Discounts Failed", error?.message || "Could not load discounts")
		mode.value = ""
	} finally {
		loading.value = false
	}
}

async function saveDiscounts() {
	busy.value = true
	try {
		const rows = buildDiscountRows(discountRows.value, { applyFreight: discountData.value?.apply_freight_charges, freightPerCarton: freightPerCarton.value })
		await api.updatePackingSlipDiscounts(name.value, rows)
		toast.success("Discounts Saved", "Packing slip discounts updated")
		mode.value = ""
		emit("changed")
	} catch (error) {
		toast.error("Save Failed", error?.message || "Could not update discounts")
	} finally {
		busy.value = false
	}
}

async function openPreview() {
	mode.value = "preview"
	loading.value = true
	previewData.value = null
	previewError.value = ""
	try {
		previewData.value = await api.getInvoicePreview(name.value)
	} catch (error) {
		previewError.value = error?.message || "Could not compute invoice preview"
	} finally {
		loading.value = false
	}
}

function openPrint() {
	if (!window.open(api.getPackingSlipPrintUrl(name.value, "html"), "_blank")) throw new Error("Allow pop-ups to open the print dialog")
}

/** Fusion startPrint: the server logs the print it allows, or asks for a reprint request. */
async function print(output) {
	busy.value = true
	try {
		const decision = await api.startPrint(name.value)
		if (decision.outcome === "request-reprint") {
			Object.assign(printForm, { reason: "", remarks: "" })
			mode.value = "reprint"
			return
		}
		if (output === "pdf") await api.downloadPackingSlipPdf(name.value)
		else openPrint()
		mode.value = ""
		emit("printed")
	} catch (error) {
		toast.error("Print Failed", error?.message || "Could not print packing slip")
	} finally {
		busy.value = false
	}
}

async function requestReprint() {
	const invalid = getReprintError(printForm)
	if (invalid) return toast.warn(...invalid)
	busy.value = true
	try {
		await api.requestReprint(name.value, printForm.reason, printForm.remarks)
		toast.success("Reprint Requested", "The reprint request was raised")
		mode.value = ""
		await loadPrintRequests()
	} catch (error) {
		toast.error("Request Failed", error?.message || "Could not request reprint")
	} finally {
		busy.value = false
	}
}

async function loadPrintRequests() {
	if (!canReview.value) return (printRequests.value = [])
	try {
		printRequests.value = (await api.getPrintRequests(name.value))?.print_requests ?? []
	} catch {
		printRequests.value = []
	}
}

async function decidePrintRequest(request, approved) {
	busy.value = true
	try {
		await api.reviewPrintRequest(request, approved)
		toast.success("Request Updated", approved ? "Reprint approved" : "Reprint rejected")
		await loadPrintRequests()
	} catch (error) {
		toast.error("Update Failed", error?.message || "Could not update print request")
	} finally {
		busy.value = false
	}
}

watch(name, loadPrintRequests, { immediate: true })
</script>

<template>
	<div v-if="printRequests.length" class="flex basis-full flex-col gap-2 rounded-md border border-outline-gray-2 p-2" data-print-requests>
		<div v-for="request in printRequests" :key="request.name" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
			<span class="font-medium text-ink-gray-8">{{ request.user }}</span>
			<span class="text-ink-gray-7">{{ request.reason }}</span>
			<span v-if="request.remarks" class="text-ink-gray-5">{{ request.remarks }}</span>
			<span class="ml-auto flex gap-2">
				<Button variant="solid" :disabled="busy" @click="decidePrintRequest(request.name, true)">Accept</Button>
				<Button variant="danger-outline" :disabled="busy" @click="decidePrintRequest(request.name, false)">Reject</Button>
			</span>
		</div>
	</div>
	<div v-if="actions.length" class="contents" data-commercial-actions>
		<Button v-if="actions.includes('editPrices')" variant="outline" @click="openPrices">Edit Prices</Button>
		<Button v-if="actions.includes('editDiscounts')" variant="outline" @click="openDiscounts">Edit Discounts</Button>
		<Button v-if="actions.includes('previewInvoice')" variant="outline" @click="openPreview">Invoice Preview</Button>
		<Button v-if="actions.includes('showInvoice')" variant="outline" @click="isInvoiceOpen = true">Show Invoice</Button>
		<Button v-if="actions.includes('print')" variant="solid" @click="mode = 'print'">Print</Button>
	</div>

	<Dialog v-model:open="isOpen" :title="titles[mode] ?? 'Packing Slip'" :size="{ print: 'sm', discounts: 'lg' }[mode] ?? 'form'">
		<p v-if="loading" class="py-8 text-center text-sm text-ink-gray-5" aria-busy="true">Loading...</p>

		<template v-else-if="mode === 'prices'">
			<p v-if="!priceData?.editable" class="rounded-md border border-surface-amber-3 bg-surface-amber-1 p-3 text-sm text-ink-amber-3">
				Prices cannot be edited in status {{ priceData?.ps_status }}.
			</p>
			<div v-else class="max-h-[55vh] overflow-auto rounded-md border border-outline-gray-2" data-price-grid>
				<table class="w-full min-w-[560px] text-sm">
					<thead class="sticky top-0 bg-surface-gray-1 text-xs text-ink-gray-5">
						<tr>
							<th class="px-3 py-2 text-left">Item</th>
							<th class="px-3 py-2 text-right">Quantity</th>
							<th class="px-3 py-2 text-right">Price</th>
							<th class="px-3 py-2 text-right">Subtotal</th>
						</tr>
					</thead>
					<tbody>
						<tr v-if="!priceRows.length"><td colspan="4" class="px-3 py-6 text-center text-ink-gray-5">No priced items found</td></tr>
						<tr v-for="row in priceRows" :key="row.item_variant" class="border-t border-outline-gray-1">
							<td class="px-3 py-1.5">
								<span class="block truncate">{{ row.item_name }}</span>
								<span v-if="row.is_non_priced" class="text-xs text-ink-gray-5">Non-priced</span>
							</td>
							<td class="px-3 py-1.5 text-right tabular-nums">{{ money(row.billing_quantity) }}</td>
							<td class="px-3 py-1.5 text-right">
								<input
									v-if="!row.is_non_priced"
									v-model="row.billing_price"
									type="number"
									min="0"
									step="0.01"
									class="h-8 w-28 rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-right tabular-nums"
									:aria-label="`Price for ${row.item_name}`"
								/>
								<span v-else class="text-ink-gray-5">—</span>
							</td>
							<td class="px-3 py-1.5 text-right tabular-nums">{{ money(Number(row.billing_quantity || 0) * Number(row.billing_price || 0)) }}</td>
						</tr>
					</tbody>
					<tfoot class="border-t border-outline-gray-2 bg-surface-gray-1 font-semibold">
						<tr>
							<td colspan="3" class="px-3 py-2 text-right">Total</td>
							<td class="px-3 py-2 text-right tabular-nums">{{ money(grandPriceTotal) }}</td>
						</tr>
					</tfoot>
				</table>
			</div>
		</template>

		<div v-else-if="mode === 'discounts'" class="grid min-w-0 gap-4" data-edit-discounts>
			<section v-if="discountData?.apply_freight_charges" class="grid gap-2 rounded-md border border-outline-gray-2 p-3" data-freight>
				<label class="flex max-w-xs flex-col gap-1.5 text-[13px] font-medium text-ink-gray-5">
					Freight per carton
					<input
						v-model.number="freightPerCarton"
						type="number"
						min="0"
						step="0.01"
						class="h-control rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-sm text-ink-gray-8 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
					/>
				</label>
				<div v-if="discountData.history?.length" class="flex flex-wrap gap-2">
					<Button v-for="row in discountData.history" :key="row.name" variant="outline" @click="freightPerCarton = Number(row.per_carton) || 0">
						{{ row.name }} · {{ money(row.per_carton) }}/carton
					</Button>
				</div>
			</section>
			<section class="grid min-w-0 gap-2">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h3 class="text-sm font-semibold text-ink-gray-9">Discount lines</h3>
						<p class="text-xs text-ink-gray-5">Discounts are applied from top to bottom. Reorder them before saving.</p>
					</div>
					<Button variant="outline" @click="discountRows = [...discountRows, newDiscountRow()]"><Icon name="plus" :size="14" />Add Discount</Button>
				</div>
				<DiscountRowsTable v-model:rows="discountRows" name-placeholder="Discount name" empty-message="No discount lines. Add one to begin." merged-actions />
			</section>
		</div>

		<template v-else-if="mode === 'preview'">
			<p v-if="previewError" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4" role="alert">{{ previewError }}</p>
			<template v-else-if="previewData">
				<dl class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-sm" data-invoice-summary>
					<dt class="font-medium text-ink-gray-6">Items Total</dt>
					<dd class="text-right tabular-nums">{{ money(previewData.total) }}</dd>
					<dt class="font-medium text-ink-gray-6">Discount Amount</dt>
					<dd class="text-right tabular-nums">{{ money(previewData.discount_amount) }}</dd>
					<dt class="font-medium text-ink-gray-6">Net Total</dt>
					<dd class="text-right tabular-nums">{{ money(previewData.net_total) }}</dd>
					<dt class="font-medium text-ink-gray-6">Taxes &amp; Charges</dt>
					<dd class="text-right tabular-nums">{{ money(previewData.total_taxes_and_charges) }}</dd>
					<dt class="border-t border-outline-gray-2 pt-2 text-base font-semibold text-ink-gray-9">Grand Total</dt>
					<dd class="border-t border-outline-gray-2 pt-2 text-right text-base font-semibold tabular-nums text-ink-gray-9">
						{{ money(previewData.rounded_total || previewData.grand_total) }}
					</dd>
				</dl>
				<div v-if="previewData.taxes?.length" class="mt-4 max-h-72 overflow-auto rounded-md border border-outline-gray-2">
					<table class="w-full min-w-[520px] text-sm">
						<thead class="bg-surface-gray-1 text-xs text-ink-gray-5">
							<tr>
								<th class="px-3 py-2 text-left">Tax</th>
								<th class="px-3 py-2 text-left">Account</th>
								<th class="px-3 py-2 text-right">Rate</th>
								<th class="px-3 py-2 text-right">Amount</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="tax in previewData.taxes" :key="`${tax.account_head}-${tax.description}`" class="border-t border-outline-gray-1">
								<td class="px-3 py-1.5">{{ tax.description }}</td>
								<td class="px-3 py-1.5">{{ tax.account_head }}</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{{ tax.rate }}%</td>
								<td class="px-3 py-1.5 text-right tabular-nums">{{ money(tax.tax_amount) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</template>
		</template>

		<div v-else-if="mode === 'reprint'" class="grid gap-3" data-reprint-form>
			<Select v-model="printForm.reason" label="Reason" placeholder="Select reason" :options="REPRINT_REASONS" required />
			<Textarea v-model="printForm.remarks" label="Remarks" rows="4" :required="printForm.reason === 'Other(Mention in Remarks)'" />
		</div>

		<div v-else-if="mode === 'print'" class="grid gap-2" data-print-options>
			<Button variant="solid" :loading="busy" @click="print('pdf')">Download PDF</Button>
			<Button variant="outline" :loading="busy" @click="print('print')">Print</Button>
		</div>

		<template #footer>
			<Button v-if="mode === 'prices' && priceData?.editable" variant="solid" :loading="busy" @click="savePrices">Save Prices</Button>
			<Button v-if="mode === 'discounts'" variant="solid" :loading="busy" :disabled="loading" @click="saveDiscounts">Save Discounts</Button>
			<Button v-if="mode === 'reprint'" variant="solid" :loading="busy" @click="requestReprint">Submit Request</Button>
			<Button variant="outline" :disabled="busy" @click="mode = ''">Close</Button>
		</template>
	</Dialog>

	<InvoicePreviewDialog v-model:open="isInvoiceOpen" :packing-slip="detail.name" />
</template>
