<script setup>
import { computed, ref, watch } from "vue"
import { cancelAssetMovement, confirmAssetGrn, downloadAssetMovementPdf, getAssetMovement } from "@/api/audit"
import { formatDate, formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { getStatusColor } from "@/config/status"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useToastStore } from "@/stores/toast"
import { ASSET_MOVEMENT as DOCTYPE, useAssetMovementUpdates } from "./fixed-assets"

/** Audit > Asset Transfers detail: view multi-item DC, confirm GRN (full or item-by-item with ERPNext Location link),
 * cancel an In Transit DC with a mandatory reason, or download the 3-signature DC PDF. Live via Socket.IO. */
const emit = defineEmits(["changed"])
const toast = useToastStore()
const { name, isOpen, close } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getAssetMovement, "Failed to load DC")

const grnTarget = ref("")
const selectedItems = ref([])
const isBusy = ref(false)
const isConfirmingCancel = ref(false)
const cancelReason = ref("")
const isDownloading = ref(false)

const pendingItems = computed(() => (data.value?.items ?? []).filter((r) => r.grn_status === "In Transit"))
const canGrn = computed(
	() => data.value?.purpose === "Internal Transfer" && pendingItems.value.length > 0 && data.value?.status !== "Cancelled",
)
const canCancel = computed(() => Boolean(data.value?.can_cancel))
const targetLocationFilters = computed(() =>
	data.value?.source_location ? { name: ["!=", data.value.source_location] } : null,
)

watch(name, (val) => val && load(val), { immediate: true })
watch(data, (doc) => {
	if (!doc) return
	grnTarget.value = doc.target_location || ""
	selectedItems.value = (doc.items ?? []).filter((r) => r.grn_status === "In Transit").map((r) => r.name)
})

const refresh = () => {
	if (isOpen.value && name.value && data.value) load(name.value, { refresh: true })
}
useDoctypeUpdates(DOCTYPE, refresh, { name: () => name.value })
useAssetMovementUpdates(refresh, (payload) => payload.name === name.value)

function toggleItem(itemName) {
	if (selectedItems.value.includes(itemName)) {
		selectedItems.value = selectedItems.value.filter((n) => n !== itemName)
	} else {
		selectedItems.value = [...selectedItems.value, itemName]
	}
}

async function doConfirmGrn() {
	if (!selectedItems.value.length || isBusy.value) return
	isBusy.value = true
	try {
		data.value = await confirmAssetGrn(name.value, {
			target_location: grnTarget.value || undefined,
			item_names: selectedItems.value,
		})
		toast.success("GRN Confirmed", `${data.value.grn_no || data.value.name} · ${data.value.status}`)
		emit("changed")
	} catch {
		// toast shown by API
	} finally {
		isBusy.value = false
	}
}

function openCancel() {
	cancelReason.value = ""
	isConfirmingCancel.value = true
}

async function doCancel() {
	const reason = cancelReason.value.trim()
	if (!reason || isBusy.value) return
	isBusy.value = true
	try {
		data.value = await cancelAssetMovement(name.value, reason)
		isConfirmingCancel.value = false
		toast.success("DC Cancelled", "Assets returned to source location")
		emit("changed")
	} catch {
		// toast shown by API
	} finally {
		isBusy.value = false
	}
}

async function downloadPdf() {
	isDownloading.value = true
	try {
		await downloadAssetMovementPdf(name.value)
	} finally {
		isDownloading.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data ? `Asset DC · ${data.name}` : 'Asset DC'" icon="truck" size="lg">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-16 rounded-lg bg-surface-gray-2" />
			<div class="h-36 rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-asset-movement-detail>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="flex flex-wrap items-center gap-2">
					<IndicatorPill :label="data.status" :color="getStatusColor(DOCTYPE, data.status)" data-dc-status />
					<span class="text-xs font-medium text-ink-gray-6">{{ data.purpose }}</span>
					<span v-if="data.grn_no" class="text-xs font-semibold text-ink-green-3" data-dc-grn-no>GRN {{ data.grn_no }}</span>
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<Button variant="outline" :loading="isDownloading" data-dc-pdf @click="downloadPdf">
						<Icon name="printer" :size="14" />Print DC PDF
					</Button>
					<Button v-if="canCancel" variant="outline" :disabled="isBusy" data-dc-cancel @click="openCancel">
						<Icon name="circleX" :size="14" />Cancel DC
					</Button>
				</div>
			</div>

			<dl class="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-outline-gray-2 bg-outline-gray-2 sm:grid-cols-3">
				<div class="bg-surface-cards p-3">
					<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Date</dt>
					<dd class="mt-0.5 text-sm font-semibold text-ink-gray-9 tabular-nums">{{ formatDate(data.transaction_date) }}</dd>
				</div>
				<div class="bg-surface-cards p-3">
					<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">From Location</dt>
					<dd class="mt-0.5 text-sm font-semibold text-ink-gray-9">{{ data.source_location }}</dd>
				</div>
				<div class="bg-surface-cards p-3">
					<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">To Location</dt>
					<dd class="mt-0.5 text-sm font-semibold text-ink-gray-9">{{ data.target_location || (data.purpose === "Outward Disposal" ? "External" : "Pending GRN") }}</dd>
				</div>
				<div class="bg-surface-cards p-3">
					<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Issued By</dt>
					<dd class="mt-0.5 text-sm text-ink-gray-9">{{ data.issued_by_name || data.issued_by || "-" }}</dd>
				</div>
				<div class="bg-surface-cards p-3">
					<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Receiver / Party</dt>
					<dd class="mt-0.5 text-sm text-ink-gray-9">{{ data.receiver_name || "-" }}</dd>
				</div>
				<div class="bg-surface-cards p-3">
					<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Reason</dt>
					<dd class="mt-0.5 text-sm text-ink-gray-9">{{ data.reason || "-" }}</dd>
				</div>
			</dl>
			<p v-if="data.remarks" class="text-sm text-ink-gray-7">{{ data.remarks }}</p>
			<div v-if="data.status === 'Cancelled'" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-xs text-ink-red-4" data-dc-cancelled-banner>
				<p class="font-semibold">Cancelled{{ data.cancelled_by_name ? ` by ${data.cancelled_by_name}` : "" }}{{ data.cancelled_on ? ` on ${formatDatetime(data.cancelled_on)}` : "" }}</p>
				<p v-if="data.cancel_reason" class="mt-0.5">{{ data.cancel_reason }}</p>
			</div>

			<section class="flex flex-col gap-2" data-dc-items>
				<h3 class="text-sm font-semibold text-ink-gray-9">Assets ({{ data.items.length }})</h3>
				<ul class="flex flex-col gap-2">
					<li
						v-for="row in data.items"
						:key="row.name"
						class="flex items-start gap-2.5 rounded-lg border border-outline-gray-2 bg-surface-white p-3"
						:data-dc-item-row="row.asset_code"
					>
						<input
							v-if="canGrn && row.grn_status === 'In Transit'"
							type="checkbox"
							class="mt-1 size-4 accent-accent"
							:checked="selectedItems.includes(row.name)"
							@change="toggleItem(row.name)"
						/>
						<div class="min-w-0 flex-1">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<p class="text-sm font-semibold text-ink-gray-9">{{ row.asset_code }}</p>
								<IndicatorPill :label="row.grn_status" :color="getStatusColor(DOCTYPE, row.grn_status)" />
							</div>
							<p class="text-xs text-ink-gray-7">{{ row.asset_name || "No name" }} · Qty {{ row.qty }}</p>
							<p class="mt-0.5 text-xs text-ink-gray-5">
								{{ row.source_location }} → {{ row.target_location || (data.purpose === "Outward Disposal" ? "Outward" : "In Transit") }}
								<template v-if="row.received_on"> · Received {{ formatDatetime(row.received_on) }}</template>
							</p>
						</div>
					</li>
				</ul>
			</section>

			<section v-if="canGrn" class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-dc-grn-box>
				<h3 class="text-sm font-semibold text-ink-gray-9">Confirm GRN</h3>
				<LinkInput
					v-model="grnTarget"
					doctype="Location"
					query-key="asset_location"
					:filters="targetLocationFilters"
					label="Target Location"
					placeholder="Search destination location"
					required
					data-dc-grn-target
				/>
				<div class="flex justify-end">
					<Button
						variant="solid"
						:disabled="!selectedItems.length || !grnTarget"
						:loading="isBusy"
						data-dc-confirm-grn
						@click="doConfirmGrn"
					>
						<Icon name="circleCheck" :size="14" />Confirm GRN ({{ selectedItems.length }})
					</Button>
				</div>
			</section>
		</div>
		<template #actions>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>

	<Dialog :open="isConfirmingCancel" title="Cancel DC" size="sm" @update:open="(v) => !v && !isBusy && (isConfirmingCancel = false)">
		<div class="flex flex-col gap-3">
			<p class="text-sm text-ink-gray-7">Cancel {{ data?.name }}? Every asset on this DC will return to {{ data?.source_location }}.</p>
			<Textarea
				v-model="cancelReason"
				label="Reason for cancellation"
				rows="2"
				placeholder="e.g. Wrong asset picked or dispatch postponed"
				required
				data-dc-cancel-reason
			/>
		</div>
		<template #actions>
			<Button variant="outline" :disabled="isBusy" @click="isConfirmingCancel = false">Keep DC</Button>
			<Button variant="danger" :disabled="!cancelReason.trim()" :loading="isBusy" data-dc-cancel-confirm @click="doCancel">Cancel DC</Button>
		</template>
	</Dialog>
</template>
