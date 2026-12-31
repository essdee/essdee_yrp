<script setup>
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { getInvoicePdfUrl } from "@/api/invoices"
import * as api from "@/api/return-goods"
import FieldGrid from "@/components/detail/FieldGrid.vue"
import ItemSizeGridSection from "@/components/detail/grid/ItemSizeGridSection.vue"
import { formatDatetime, formatNumber, formatCurrency } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { CREDIT_NOTE_ACTION, getTabForStatus } from "@/config/lists/return-goods"
import { statusColors } from "@/config/status"
import { canAccessItem } from "@/permissions"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { useItemSizesStore } from "@/stores/item-sizes"
import { useToastStore } from "@/stores/toast"
import ApprovalPreviewDialog from "./ApprovalPreviewDialog.vue"
import ChecklistDialog from "./ChecklistDialog.vue"
import DispatchHistoryDialog from "./DispatchHistoryDialog.vue"
import ExchangeDialog from "./ExchangeDialog.vue"
import ReturnGoodsPricing from "./ReturnGoodsPricing.vue"
import ReceiptTypeDialog from "./ReceiptTypeDialog.vue"
import InvoiceScanDialog from "./InvoiceScanDialog.vue"
import VerificationDialog from "./VerificationDialog.vue"
import { getConfirm, getFields, getReturnTotals } from "./return-goods"

/** Fusion ReturnGoodsDetailDialog: the entry, its items by size, pricing, linked slips and the workflow. */
const ACTIONS = {
	verify: api.verifyReturnGoods,
	submitForApproval: api.submitForApproval,
	revertApproval: api.revertApproval,
	createPS: api.createReturnPackingSlip,
	cancelReturnPS: api.cancelReturnPackingSlip,
	cancelExchangePS: api.cancelExchangePackingSlip,
	submitJE: api.submitJournalEntry,
}

const emit = defineEmits(["changed"])
const { name, isOpen } = useRouteDocument()
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const { data: detail, isLoading, error, load, isLoadedFor } = useDetailLoader(api.getReturnGoods, "Failed to fetch return goods details")
const itemSizes = useItemSizesStore()
const { data: itemGrid, isLoading: sizesLoading, error: sizesError, load: loadSizes } = useDetailLoader(async (name) => {
	const [grid] = await Promise.all([api.getReturnGoodsGrid(name), itemSizes.ensureLoaded()])
	return grid
}, "Failed to load item sizes")
const grid = computed(() => itemSizes.withSizes(detail.value?.grid ?? itemGrid.value))
watch(detail, (value) => { if (value) loadSizes(value.name) })
const actions = computed(() => detail.value?.actions ?? {})
const fields = computed(() => (detail.value ? getFields(detail.value) : []))
const showPrices = computed(() => detail.value && detail.value.status !== "Draft")
const totals = computed(() => getReturnTotals({ ...detail.value, grid: grid.value }))
const trailing = computed(() => [
	{ key: "carton_no", label: "Carton", width: 64 },
	{ key: "comment", label: "Comments", width: 140 },
	...(showPrices.value ? [{ key: "amount", label: "Amount", width: 104, tone: "text-right font-medium text-ink-blue-3" }] : []),
])
const getGroupTotal = (group) => Object.values(group.amount ?? {}).reduce((total, amount) => total + Number(amount || 0), 0)
const pricing = ref(null)
const confirm = ref(null)
const busy = ref(false)
const dialog = ref("")
const cancelReason = ref("")
const historyItem = ref(null)

function refresh() {
	emit("changed")
	return load(name.value, { refresh: true })
}

function ask(action) {
	confirm.value = { action, ...getConfirm(action, detail.value) }
}

async function run(action) {
	const text = getConfirm(action, detail.value)
	busy.value = true
	try {
		await ACTIONS[action](detail.value.name)
		toast.success(...text.success)
		confirm.value = null
		await refresh()
	} catch (failure) {
		toast.error(text.failTitle, failure?.message || "Action failed")
	} finally {
		busy.value = false
	}
}

async function cancelEntry() {
	const reason = cancelReason.value.trim()
	if (!reason) return toast.error("Validation", "Cancellation reason is required")
	busy.value = true
	try {
		await api.cancelReturnGoods(detail.value.name, reason)
		toast.success("Cancelled", `${detail.value.name} has been cancelled`)
		dialog.value = ""
		await refresh()
	} catch (failure) {
		toast.error("Cancellation Failed", failure?.message || "Cancellation failed")
	} finally {
		busy.value = false
	}
}

function openHistory(group) {
	if (!actions.value.dispatch_history || !group.product) return
	historyItem.value = group
	dialog.value = "history"
}

/** Fusion "Use dispatched rate": the dispatch's per-size rates into the price editor. */
function useDispatchedRate({ product, rates: sizeRates }) {
	const rates = {}
	for (const line of detail.value.line_items) {
		if (line.product === product && sizeRates[line.size] != null) rates[`${line.item_variant}__${line.uom}`] = sizeRates[line.size]
	}
	pricing.value?.setRates(rates)
}

function openCreditNote() {
	window.open(getInvoicePdfUrl(detail.value.credit_note), "_blank", "noopener")
}

/** Fusion /return_goods/credit_note/:rg (System Manager): the list behind shows the entry's status tab, and
 * the entry's Credit Note opens over it, else a toast. */
function openRouteCreditNote() {
	if (route.query.action !== CREDIT_NOTE_ACTION || !detail.value) return
	const { action: _action, ...query } = route.query
	const tab = getTabForStatus(detail.value.status)
	router.replace({ query: { ...query, ...(tab === "draft" ? {} : { tab }) } })
	if (!canAccessItem({ access: { policy: "routePolicies.returnGoodsCreditNote" } })) return
	if (detail.value.credit_note) dialog.value = "creditNote"
	else toast.error("Credit Note Unavailable", "This Return Goods entry has no historical Credit Note to open or adjust.")
}

watch(name, (value) => value && load(value).then(openRouteCreditNote), { immediate: true })
</script>

<template>
	<Dialog v-model:open="isOpen" :title="detail?.name || 'Return Goods'" icon="rotateCcw" size="wide">
		<template v-if="detail && !isLoading" #header-extra>
			<IndicatorPill :label="detail.status" :color="statusColors['EYP Return Goods'][detail.status] ?? 'gray'" />
			<IndicatorPill v-if="detail.type" :label="detail.type" :color="statusColors['Return Goods Type'][detail.type] ?? 'gray'" />
		</template>

		<p v-if="isLoading" class="py-10 text-center text-sm text-ink-gray-5" aria-busy="true">Loading return goods details…</p>
		<div v-else-if="error" class="grid justify-items-center gap-1 py-10 text-center" role="alert">
			<p class="text-sm font-semibold text-ink-gray-9">{{ error }}</p>
			<p class="text-sm text-ink-gray-5">Failed to load return goods details</p>
		</div>

		<div v-else-if="detail" class="flex flex-col gap-4" data-return-goods-detail>
			<p
				v-if="detail.rejection_reason && ['Rejected', 'Verified'].includes(detail.status)"
				class="rounded-md bg-surface-red-1 px-3 py-2 text-xs"
				data-rejection-reason
			>
				<span class="font-semibold text-ink-red-4">Previously Rejected:</span> {{ detail.rejection_reason }}
			</p>
			<FieldGrid :fields="fields" :columns="5" uppercase>
				<template #field-action="{ field }">
					<Button v-if="field.label === 'Customer Receipt Type' && actions.edit_receipt_type" variant="ghost" aria-label="Edit Customer Receipt Type" @click="dialog = 'receiptType'">Edit</Button>
				</template>
			</FieldGrid>
			<div v-if="detail.customer_delivery_address || detail.customer_delivery_address_detail" class="flex items-start gap-2 rounded-md border border-outline-gray-2 px-3 py-2 text-sm" data-delivery-address>
				<Icon name="mapPin" :size="14" class="mt-0.5 shrink-0 text-ink-gray-5" />
				<div>
					<p class="text-xs tracking-wide text-ink-gray-5 uppercase">Delivery Address</p>
					<p v-if="detail.customer_delivery_address" class="font-semibold">{{ detail.customer_delivery_address }}</p>
					<p v-if="detail.customer_delivery_address_detail" class="whitespace-pre-line">{{ detail.customer_delivery_address_detail }}</p>
				</div>
			</div>
			<p class="text-xs font-semibold tracking-wide text-ink-gray-5 uppercase">Items</p>
			<p v-if="sizesLoading" class="py-6 text-center text-sm text-ink-gray-5" role="status">Preparing item sizes…</p>
			<div v-else-if="sizesError" class="rounded-md border border-outline-gray-2 p-4" role="alert" data-size-error>
				<p class="mb-2 text-sm">{{ sizesError }}</p><Button variant="outline" @click="loadSizes(name)">Retry loading sizes</Button>
			</div>
			<ItemSizeGridSection
				v-else-if="grid"
				:grid="grid"
				:trailing-columns="trailing"
				:clickable="actions.dispatch_history"
				compact
				show-zero
				:sortable="false"
				@row-click="openHistory"
			>
				<template #trailing="{ group, column }">
					<span v-if="column.key === 'comment'" class="block text-left whitespace-pre-wrap break-words">{{ group.comment || "-" }}</span>
					<template v-else-if="column.key === 'amount'">{{ formatCurrency(getGroupTotal(group)) }}</template>
					<template v-else>{{ group[column.key] || "-" }}</template>
				</template>
				<template #totals>
					<div class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-gray-1 px-3 py-2 text-sm" data-return-totals>
						<span class="text-xs text-ink-gray-5">{{ totals.items }} item{{ totals.items === 1 ? "" : "s" }}</span>
						<span class="flex flex-wrap gap-5">
							<span>Boxes: <strong class="text-ink-blue-3 tabular-nums">{{ formatNumber(detail.total_boxes || 0) }}</strong></span>
							<span>Pieces: <strong class="text-ink-blue-3 tabular-nums">{{ formatNumber(detail.total_pieces || 0) }}</strong></span>
							<span>Cartons: <strong class="text-ink-blue-3 tabular-nums">{{ formatNumber(detail.no_of_cartons || 0) }}</strong></span>
							<span v-if="showPrices">Total: <strong class="text-ink-blue-3 tabular-nums">{{ formatCurrency(totals.boxAmount + totals.pieceAmount) }}</strong></span>
						</span>
					</div>
				</template>
			</ItemSizeGridSection>
			<ReturnGoodsPricing v-if="showPrices" ref="pricing" :detail="detail" :grid="grid" :editable="actions.price" @saved="refresh" />

			<div v-if="detail.return_packing_slip || detail.exchange_packing_slip || detail.credit_note" class="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-outline-gray-2 px-3 py-2 text-sm" data-linked-slips>
				<span v-if="detail.return_packing_slip" class="flex items-center gap-2">
					<span class="text-ink-gray-5">Return PS:</span>
					<RouterLink :to="{ name: 'packing-slips-detail', params: { name: detail.return_packing_slip } }" class="font-medium underline">{{ detail.return_packing_slip }}</RouterLink>
					<Button v-if="actions.cancel_return_ps" variant="danger-outline" :disabled="busy" @click="ask('cancelReturnPS')">Cancel</Button>
				</span>
				<span v-if="detail.credit_note"><span class="text-ink-gray-5">CN: </span>{{ detail.credit_note }} <span v-if="detail.credit_note_status">({{ detail.credit_note_status }})</span></span>
				<span v-if="detail.exchange_packing_slip" class="flex items-center gap-2">
					<span class="text-ink-gray-5">Exchange PS:</span>
					<RouterLink :to="{ name: 'packing-slips-detail', params: { name: detail.exchange_packing_slip } }" class="font-medium underline">{{ detail.exchange_packing_slip }}</RouterLink>
					<Button v-if="actions.cancel_exchange_ps" variant="danger-outline" :disabled="busy" @click="ask('cancelExchangePS')">Cancel</Button>
				</span>
				<span v-if="detail.exchange_customer"><span class="text-ink-gray-5">Exchange Customer: </span>{{ detail.exchange_customer_name || detail.exchange_customer }}</span>
			</div>
			<p v-if="detail.comments" class="text-xs text-ink-gray-7"><span class="font-medium">Comments:</span> {{ detail.comments }}</p>
			<p v-if="detail.cancel_reason" class="rounded-md bg-surface-red-1 px-2 py-1.5 text-xs text-ink-red-4"><span class="font-semibold">Cancellation Reason:</span> {{ detail.cancel_reason }}</p>
			<p class="flex flex-wrap gap-x-4 text-xs text-ink-gray-5" data-audit>
				<span>Created: {{ formatDatetime(detail.creation) }}</span>
				<span v-if="detail.created_by">By: {{ detail.created_by }}</span>
				<span v-if="detail.verified_by">Verified By: {{ detail.verified_by }}</span>
				<span v-if="detail.verified_at">Verified: {{ formatDatetime(detail.verified_at) }}</span>
				<span v-if="detail.opened_at">Opened: {{ formatDatetime(detail.opened_at) }}</span>
			</p>
		</div>

		<template v-if="isLoadedFor(name) && detail" #footer>
			<div class="flex w-full flex-wrap items-center gap-2" data-return-goods-actions>
				<Button v-if="detail.credit_note" variant="outline" @click="dialog = 'creditNote'"><Icon name="eye" :size="14" />Show CN</Button>
				<Button v-if="detail.credit_note" variant="outline" @click="openCreditNote"><Icon name="externalLink" :size="14" />Open CN</Button>
				<Button v-if="actions.cancel" variant="danger-outline" :disabled="busy" @click="(cancelReason = ''), (dialog = 'cancel')"><Icon name="ban" :size="14" />Cancel</Button>
				<Button v-if="actions.revert_approval" variant="warning" :disabled="busy" @click="ask('revertApproval')"><Icon name="rotateCcw" :size="14" />Revert Approval</Button>
				<span class="ml-auto flex flex-wrap items-center gap-2">
					<Button v-if="actions.edit" variant="outline" @click="router.push({ name: 'return-goods-edit', params: { name: detail.name } })"><Icon name="pencil" :size="14" />Edit</Button>
					<Button v-if="actions.verify" variant="solid" :disabled="busy" @click="ask('verify')"><Icon name="circleCheck" :size="14" />Verify</Button>
					<Button v-if="actions.sales_verify" variant="outline" @click="dialog = 'verification'"><Icon name="shieldCheck" :size="14" />Return Goods Verification</Button>
					<Button v-if="actions.price && pricing" variant="solid" :loading="pricing.isSaving" :disabled="busy || !pricing.canSave" data-save-prices @click="pricing.save()"><Icon name="save" :size="14" />Save Prices</Button>
					<Button v-if="actions.submit_for_approval" variant="solid" :disabled="busy || !pricing?.isPriced" @click="ask('submitForApproval')"><Icon name="send" :size="14" />Submit for Approval</Button>
					<Button v-if="actions.approve" variant="warning" @click="dialog = 'approval'"><Icon name="checkSquare" :size="14" />Review &amp; Approve</Button>
					<Button v-if="actions.create_ps" variant="solid" :disabled="busy" @click="ask('createPS')"><Icon name="package" :size="14" />Generate Return Packing Slip</Button>
					<Button v-if="actions.submit_je" variant="solid" :loading="busy" @click="run('submitJE')">Submit Journal Entry</Button>
					<Button v-if="detail.can_scan" variant="outline" data-scan-document @click="dialog = 'invoice'"><Icon :name="detail.has_scanned_document ? 'search' : 'upload'" :size="14" />{{ detail.has_scanned_document ? "Review Document" : "Upload Document" }}</Button>
					<Button v-if="detail.can_scan && ['Verified', 'Rejected'].includes(detail.status)" variant="outline" :disabled="busy" data-verify-invoice @click="dialog = 'invoice'"><Icon name="fileText" :size="14" />Verify Invoice</Button>
					<Button v-if="actions.exchange" variant="warning" @click="dialog = 'exchange'"><Icon name="package" :size="14" />Create Exchange PS</Button>
					<Button v-if="actions.checklist" variant="solid" @click="dialog = 'checklist'"><Icon name="checkSquare" :size="14" />Checklist</Button>
				</span>
			</div>
		</template>
	</Dialog>

	<Dialog v-if="confirm" :open="Boolean(confirm)" :title="confirm.title" size="sm" @update:open="(open) => !open && (confirm = null)">
		<p class="text-sm text-ink-gray-8" data-confirm-message>{{ confirm.message }}</p>
		<template #footer>
			<Button variant="ghost" :disabled="busy" @click="confirm = null">Cancel</Button>
			<Button :variant="confirm.danger ? 'danger' : 'solid'" :loading="busy" @click="run(confirm.action)">Confirm</Button>
		</template>
	</Dialog>
	<Dialog :open="dialog === 'cancel'" title="Cancel Return Goods" size="sm" @update:open="(open) => !open && (dialog = '')">
		<p class="mb-3 text-sm text-ink-gray-7">Enter the reason for cancelling {{ detail?.name }}. This is recorded in the audit trail.</p>
		<Textarea v-model="cancelReason" label="Cancellation Reason" required rows="3" />
		<template #footer>
			<Button variant="ghost" :disabled="busy" @click="dialog = ''">Close</Button>
			<Button variant="danger" :loading="busy" @click="cancelEntry">Cancel Return Goods</Button>
		</template>
	</Dialog>
	<template v-if="detail">
		<ReceiptTypeDialog :open="dialog === 'receiptType'" :name="detail.name" :receipt-type="detail.customer_receipt_type" @update:open="(open) => !open && (dialog = '')" @saved="refresh" />
		<InvoiceScanDialog :open="dialog === 'invoice'" :name="detail.name" :readonly="Boolean(detail.is_historical)" @update:open="(open) => !open && (dialog = '')" />
		<ApprovalPreviewDialog :open="dialog === 'approval'" :name="detail.name" @update:open="(open) => !open && (dialog = '')" @done="refresh" />
		<ExchangeDialog :open="dialog === 'exchange'" :name="detail.name" @update:open="(open) => !open && (dialog = '')" @done="refresh" />
		<ChecklistDialog :open="dialog === 'checklist'" :detail="detail" @update:open="(open) => !open && (dialog = '')" @saved="refresh" />
		<VerificationDialog :open="dialog === 'verification'" :name="detail.name" :can-verify="actions.verify" @update:open="(open) => !open && (dialog = '')" @verified="refresh" />
		<DispatchHistoryDialog
			:open="dialog === 'history'"
			:name="detail.name"
			:item="historyItem"
			:can-apply="actions.apply_dispatch_rate && actions.price"
			@update:open="(open) => !open && (dialog = '')"
			@use-rate="useDispatchedRate"
		/>
		<Dialog :open="dialog === 'creditNote'" :title="`Credit Note — ${detail.credit_note}`" size="full" @update:open="(open) => !open && (dialog = '')">
			<iframe v-if="dialog === 'creditNote' && detail.credit_note" :src="getInvoicePdfUrl(detail.credit_note)" title="Credit Note" class="h-[75vh] w-full border-0" />
			<template #footer><Button variant="outline" @click="openCreditNote">Download PDF</Button><Button variant="outline" @click="dialog = ''">Close</Button></template>
		</Dialog>
	</template>
</template>
