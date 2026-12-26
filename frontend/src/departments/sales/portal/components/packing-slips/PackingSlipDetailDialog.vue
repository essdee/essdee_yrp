<script setup>
import { computed, ref, watch } from "vue"
import { getPackingSlip } from "@/api/packing-slips"
import DispatchFooter from "@/components/detail/DispatchFooter.vue"
import DocumentAudit from "@/components/detail/DocumentAudit.vue"
import PackingSlipPrintHeader from "./PackingSlipPrintHeader.vue"
import PackingSlipOrderDialog from "./PackingSlipOrderDialog.vue"
import GrandTotals from "@/components/detail/GrandTotals.vue"
import InfoGrid from "@/components/detail/InfoGrid.vue"
import ItemSizeGridSection from "@/components/detail/grid/ItemSizeGridSection.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { useBootStore } from "@/stores/boot"
import CartonSlipView from "./CartonSlipView.vue"
import { getAdditionalInfo, getGrandTotals, getTimestamps } from "./detail"
import PackingSlipCommercialActions from "./PackingSlipCommercialActions.vue"
import PackingSlipInternalComment from "./PackingSlipInternalComment.vue"
import PackingSlipSettlement from "./PackingSlipSettlement.vue"
import PackingSlipWorkflowActions from "./PackingSlipWorkflowActions.vue"
import { INVOICE_BADGE_COLORS, INVOICE_JOB_STATES, PACKING_SLIP_STATUS_COLORS } from "./status"
import { TYPE_BADGE_COLORS } from "./workflow"

/** Fusion PackingSlipDetailDialog on a YRP Delivery Note. */
const TRAILING_COLUMNS = [
	{ key: "multiplier", label: "Mult.", boxesOnly: true },
	{ key: "cartons", label: "Cartons", title: (group) => group.carton_nos?.join(", ") },
	{ key: "total_boxes", label: "Total Boxes", width: 72, boxesOnly: true, tone: "font-medium text-ink-blue-3" },
	{ key: "scheme", label: "Scheme", width: 60, hideZero: true, tone: "text-ink-gray-5" },
]

const emit = defineEmits(["changed"])
const { name, isOpen } = useRouteDocument()
const selectedOrder = ref("")
const boot = useBootStore()
const showCartonSlip = ref(false)

const { data, isLoading, isRefreshing, error, load, isLoadedFor } = useDetailLoader(getPackingSlip, "Failed to load packing slip details")
const detail = computed(() => data.value?.detail)
const slipType = computed(() => detail.value?.packing_slip_type ?? "Ordinary")
const isJobRunning = computed(() => INVOICE_JOB_STATES.includes(detail.value?.invoice_status))
const isJobFailed = computed(() => detail.value?.invoice_status === "Failed")
const showInternalComment = computed(() => Boolean(boot.isInternal || detail.value?.is_internal_user))
const cartonCount = computed(() => Object.keys(data.value?.carton_slip ?? {}).length)
const headerTitle = computed(() => (showCartonSlip.value ? `Summary Of Carton Slip (${cartonCount.value})` : "Packing Slip"))

function openOrder(order) {
	selectedOrder.value = order
}


function refresh() {
	return load(name.value, { refresh: true })
}

function onChanged() {
	emit("changed")
	refresh()
}

watch(name, (value) => {
	showCartonSlip.value = false
	selectedOrder.value = ""
	if (value) load(value)
}, { immediate: true })
</script>

<template>
	<Dialog v-model:open="isOpen" title="Packing Slip Details" icon="package" size="wide">
		<template v-if="detail && !isLoading" #header-extra>
			<IndicatorPill :label="detail.status" :color="PACKING_SLIP_STATUS_COLORS[detail.status] ?? 'gray'" />
			<IndicatorPill v-if="detail.invoice_status" :label="detail.invoice_status" :color="INVOICE_BADGE_COLORS[detail.invoice_status] ?? 'gray'" />
			<IndicatorPill :label="`${slipType} PS`" :color="TYPE_BADGE_COLORS[slipType]" :data-packing-slip-type="slipType" />
			<span v-if="detail.is_cancelled" class="text-xs font-medium text-ink-red-4">(Cancelled)</span>
			<Button v-if="data.carton_slip" variant="outline" data-carton-toggle @click="showCartonSlip = !showCartonSlip">
				{{ showCartonSlip ? "Packing Slip" : "Carton Slip" }}
			</Button>
		</template>

		<p v-if="isLoading" class="py-10 text-center text-sm text-ink-gray-5" aria-busy="true">Loading packing slip details…</p>
		<div v-else-if="error" class="grid justify-items-center gap-1 py-10 text-center" role="alert">
			<p class="text-sm font-semibold text-ink-gray-9">{{ error }}</p>
			<p class="text-sm text-ink-gray-5">Failed to load packing slip details</p>
		</div>

		<div v-else-if="detail" class="flex flex-col gap-4" data-packing-slip-detail>
			<PackingSlipPrintHeader :title="headerTitle" :detail="detail" :letter-head="data.letter_head" />
			<CartonSlipView v-if="showCartonSlip" :carton-slip="data.carton_slip" :order-type="detail.order_type" />
			<ItemSizeGridSection
				v-else
				:grid="data.grid"
				:header-types="Object.keys(data.grid.size_types)"
				set="original"
				quantity-prefix=""
				:trailing-columns="TRAILING_COLUMNS"
				clickable
				compact
				:sortable="false"
				@row-click="(group) => group.links.sales_order?.[0] && openOrder(group.links.sales_order[0])"
			>
				<template #totals>
					<GrandTotals :items="getGrandTotals(data.totals)" :caption="data.totals.schemelist" />
				</template>
			</ItemSizeGridSection>
			<p v-if="detail.comments" class="text-xs text-ink-gray-5" data-ps-comments>
				<span class="font-medium">Packing Slip Comments:</span> {{ detail.comments }}
			</p>
			<InfoGrid title="Additional Information:" :entries="getAdditionalInfo(detail)" :columns="3" compact />
			<p v-if="detail.remarks" class="text-xs text-ink-gray-7" data-ps-remarks><span class="font-semibold">Remarks:</span> {{ detail.remarks }}</p>
			<p v-if="detail.cancel_reason" class="rounded-md bg-surface-red-1 px-2 py-1.5 text-xs text-ink-red-4" data-cancel-reason>
				<span class="font-semibold">Cancellation Reason:</span> {{ detail.cancel_reason }}
			</p>
			<PackingSlipInternalComment v-if="showInternalComment" :name="detail.name" :comment="detail.internal_comment || ''" @saved="refresh" />

			<div v-if="isJobRunning || isJobFailed" class="flex items-center gap-2 rounded-md border border-outline-gray-2 px-3 py-2 text-xs" data-invoice-job>
				<template v-if="isJobRunning">
					<Spinner :size="14" class="shrink-0 text-ink-amber-3" />
					<span class="font-medium text-ink-amber-3">{{ detail.invoice_status }}…</span>
				</template>
				<template v-else>
					<span class="shrink-0 font-semibold text-ink-red-4">Invoice job failed</span>
					<span v-if="detail.invoice_job_error" class="truncate text-ink-red-4/80" :title="detail.invoice_job_error">{{ detail.invoice_job_error }}</span>
				</template>
				<Button variant="outline" class="ml-auto shrink-0" :loading="isRefreshing" @click="refresh">
					<Icon name="refresh" :size="13" />Refresh
				</Button>
			</div>

			<PackingSlipSettlement :detail="detail" @changed="onChanged" @refreshed="refresh" />

			<DispatchFooter :warehouse="detail.dispatch_from" :timestamps="getTimestamps(detail)" />
			<DocumentAudit :doc="detail" :user-info="detail.user_info" />
		</div>

		<PackingSlipOrderDialog v-if="selectedOrder" v-model:name="selectedOrder" />

		<template v-if="isLoadedFor(name) && detail" #footer>
			<div class="flex w-full flex-wrap items-center justify-end gap-2 max-md:max-h-[min(30dvh,13rem)] max-md:overflow-y-auto" data-packing-slip-actions>
				<PackingSlipWorkflowActions :detail="detail" @changed="onChanged" />
				<PackingSlipCommercialActions :detail="detail" @changed="onChanged" @printed="refresh" />
			</div>
		</template>
	</Dialog>
</template>
