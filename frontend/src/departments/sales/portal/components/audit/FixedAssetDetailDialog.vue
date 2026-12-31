<script setup>
import { computed, ref, watch } from "vue"
import { deleteFixedAsset, getFixedAsset } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { formatCurrency, formatDate, formatDatetime } from "@/components/list/format"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { getStatusColor } from "@/config/status"
import { can } from "@/permissions"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"
import AssetPhotoDialog from "./AssetPhotoDialog.vue"
import FixedAssetFormDialog from "./FixedAssetFormDialog.vue"
import { formatLastVerified } from "./fixed-asset-register"
import { useAssetMovementUpdates, useAssetRegisterUpdates } from "./fixed-assets"

/** Audit > Asset Register detail: every field of one asset (value, vendor, invoice and voucher only when the server
 * sends them, i.e. to the Accounts Manager), its latest verification and its location history (newest first). */
const DOCTYPE = "EYP Fixed Asset"
const FIELDS = [
	["asset_code", "Asset Code"],
	["fixed_asset_code", "Fixed Asset Code"],
	["asset_name", "Name"],
	["asset_type", "Asset Type"],
	["sub_unit", "Sub Unit"],
	["location", "Location"],
	["asset_status", "Asset Status"],
	["mapping_status", "Mapping Status"],
	["machine_type", "Machine Type"],
	["make", "Make"],
	["model", "Model"],
	["serial_no", "Serial No"],
	["year_of_purchase", "Year of Purchase"],
	["qty", "Qty"],
	["far_status", "FAR Status"],
	["hsn_code", "HSN Code"],
	["split_from", "Split From"],
	["asset_value", "Asset Value", formatCurrency],
	["vendor", "Vendor"],
	["invoice_no", "Invoice No"],
	["invoice_date", "Invoice Date", formatDate],
	["voucher_no", "Voucher No"],
]
const emit = defineEmits(["changed"])
const boot = useBootStore()
const toast = useToastStore()
const { name, isOpen, close } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getFixedAsset, "Failed to load the asset")
const canEdit = computed(() => can("components.fixedAssets.create"))
const canDelete = computed(() => {
	if (!data.value) return false
	if (typeof data.value.can_delete_asset === "boolean") return data.value.can_delete_asset
	return boot.user === "Administrator" || (Array.isArray(boot.roles) && boot.roles.includes("System Manager"))
})
const isEditing = ref(false)
const confirmingDelete = ref(false)
const isDeleting = ref(false)
const deleteError = ref("")
const viewingPhoto = ref(null)
/** Only the fields the server sent; an empty one shows "-". */
const fields = computed(() =>
	FIELDS.filter(([fieldname]) => data.value && fieldname in data.value).map(([fieldname, label, format]) => {
		const value = data.value[fieldname]
		const empty = value === null || value === undefined || value === ""
		return { fieldname, label, text: empty ? "-" : format ? format(value) : String(value) }
	}),
)
const history = computed(() => data.value?.location_history ?? [])

watch(
	name,
	(value) => {
		confirmingDelete.value = false
		deleteError.value = ""
		if (value) load(value)
	},
	{ immediate: true },
)

/** A result moving the asset, a DC/GRN, or an upload re-reads it live over Socket.IO. */
const refresh = () => {
	if (isOpen.value && name.value && data.value && !isDeleting.value) load(name.value, { refresh: true })
}
function onSaved(updated) {
	data.value = updated
	emit("changed")
}

async function confirmDelete() {
	if (!data.value || !canDelete.value || isDeleting.value) return
	isDeleting.value = true
	deleteError.value = ""
	const code = data.value.asset_code || data.value.name
	try {
		await deleteFixedAsset(data.value.name)
		toast.success("Asset deleted", code)
		confirmingDelete.value = false
		emit("changed")
		close()
	} catch (err) {
		deleteError.value = err?.message || "Could not delete the asset"
	} finally {
		isDeleting.value = false
	}
}

useDoctypeUpdates(DOCTYPE, refresh, { name: () => name.value })
useAssetMovementUpdates(refresh)
useAssetRegisterUpdates(refresh)
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data ? `Fixed Asset · ${data.asset_code}` : 'Fixed Asset'" icon="package" size="lg">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[64px] rounded-lg bg-surface-gray-2" />
			<div class="h-[160px] rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-fixed-asset-detail>
			<div class="flex flex-wrap items-center gap-3">
				<button
					v-if="data.image"
					type="button"
					class="group relative block size-16 shrink-0 overflow-hidden rounded-lg border border-outline-gray-2 bg-surface-gray-1"
					:aria-label="`View photo of ${data.asset_name || data.asset_code}`"
					data-fixed-asset-thumbnail
					@click="viewingPhoto = { url: data.image, name: data.image.split('/').pop() || `${data.asset_code}.jpg` }"
				>
					<img :src="data.image" :alt="data.asset_name || data.asset_code" class="size-full object-cover" />
					<span class="pointer-events-none absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition-opacity group-hover:opacity-100">
						<Icon name="eye" :size="18" />
					</span>
				</button>
				<div
					v-else
					class="grid size-16 shrink-0 place-items-center rounded-lg border border-outline-gray-2 bg-surface-gray-1 text-ink-gray-4"
					data-fixed-asset-thumbnail-empty
				>
					<Icon name="package" :size="24" />
				</div>
				<div class="min-w-0 flex-1">
					<p class="truncate text-base font-semibold text-ink-gray-9" data-fixed-asset-name>{{ data.asset_name || data.asset_code }}</p>
					<div class="mt-1 flex flex-wrap items-center gap-1.5">
						<IndicatorPill v-if="data.asset_status" :label="data.asset_status" :color="getStatusColor('EYP Fixed Asset Status', data.asset_status)" data-fixed-asset-status />
						<IndicatorPill v-if="data.condition" :label="data.condition" :color="getStatusColor('EYP Fixed Asset Condition', data.condition)" data-fixed-asset-condition />
					</div>
				</div>
				<div class="flex shrink-0 items-center gap-1.5">
					<Button v-if="canEdit" variant="outline" size="sm" data-fixed-asset-edit @click="isEditing = true">
						<Icon name="pencil" :size="14" />Edit
					</Button>
					<Button
						v-if="canDelete"
						variant="outline"
						size="sm"
						class="border-outline-red-2 text-ink-red-4 hover:bg-surface-red-1"
						:disabled="isDeleting"
						data-fixed-asset-delete
						@click="confirmingDelete = true; deleteError = ''"
					>
						<Icon name="trash" :size="14" />Delete
					</Button>
				</div>
			</div>
			<div
				v-if="canDelete && confirmingDelete"
				class="flex flex-col gap-2 rounded-lg border border-outline-red-2 bg-surface-red-1 p-3"
				role="alert"
				data-fixed-asset-delete-confirm-bar
			>
				<p class="text-sm font-medium text-ink-red-4">
					Permanently delete <b>{{ data.asset_code }}</b>? This cannot be undone.
				</p>
				<p v-if="deleteError" class="text-xs text-ink-red-4" data-fixed-asset-delete-error>{{ deleteError }}</p>
				<div class="flex flex-wrap items-center justify-end gap-2">
					<Button variant="outline" size="sm" :disabled="isDeleting" data-fixed-asset-delete-cancel @click="confirmingDelete = false; deleteError = ''">
						Cancel
					</Button>
					<Button
						variant="solid"
						size="sm"
						class="bg-ink-red-4 text-white hover:bg-ink-red-4/90"
						:loading="isDeleting"
						data-fixed-asset-delete-confirm
						@click="confirmDelete"
					>
						Delete Asset
					</Button>
				</div>
			</div>
			<p class="flex items-center gap-1.5 text-sm text-ink-gray-6" data-fixed-asset-last-verified>
				<Icon name="shieldCheck" :size="14" class="shrink-0" />
				Last verified: {{ formatLastVerified(data) }}
			</p>

			<dl class="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-outline-gray-2 bg-outline-gray-2 sm:grid-cols-2">
				<div v-for="field in fields" :key="field.fieldname" class="bg-surface-cards p-3" :data-fixed-asset-field="field.fieldname">
					<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">{{ field.label }}</dt>
					<dd class="mt-0.5 text-sm break-words text-ink-gray-9">{{ field.text }}</dd>
				</div>
			</dl>
			<p v-if="data.description" class="text-sm whitespace-pre-line text-ink-gray-7" data-fixed-asset-description>{{ data.description }}</p>

			<section class="flex flex-col gap-2" data-fixed-asset-history>
				<h3 class="text-base font-semibold text-ink-gray-9">Location history</h3>
				<p v-if="!history.length" class="text-sm text-ink-gray-5">No location changes</p>
				<ul class="flex flex-col gap-2">
					<li v-for="(move, index) in history" :key="index" class="flex flex-col gap-1 rounded-lg border border-outline-gray-2 bg-surface-white p-3" data-fixed-asset-move>
						<p class="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink-gray-9">
							<Icon name="mapPin" :size="14" class="shrink-0 text-ink-gray-5" />
							<span>{{ move.from_location || "-" }}</span>
							<Icon name="moveRight" :size="14" class="shrink-0 text-ink-gray-5" />
							<span>{{ move.to_location || "-" }}</span>
						</p>
						<p class="pl-5 text-xs text-ink-gray-6">{{ move.user_name || move.user }} · {{ formatDatetime(move.on) }}</p>
					</li>
				</ul>
			</section>
		</div>
		<template #actions>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>
	<FixedAssetFormDialog v-if="canEdit && data" v-model="isEditing" :asset="data" @saved="onSaved" />
	<AssetPhotoDialog :photo="viewingPhoto" @close="viewingPhoto = null" />
</template>
