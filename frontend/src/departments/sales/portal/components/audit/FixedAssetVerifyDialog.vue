<script setup>
import { computed, reactive, ref, watch } from "vue"
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui"
import { portalTarget } from "@/utils/portal-target"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { getStatusColor } from "@/config/status"
import AuditComments from "./AuditComments.vue"
import { ASSET_CONDITIONS, ASSET_TAG_CHECKS, ASSET_VERIFICATION_ITEM } from "./fixed-assets"

/** Full Asset Verification & Edit Dialog opened by tapping any asset tile.
 * - Status selection stays in local draft state until explicit Save (never auto-moves tile).
 * - Inline Moved location picker + Transfer DC trigger + Clear Verification reset.
 * - Full asset details editing + Camera & Gallery thumbnail & proof photo uploads (stably mounted hidden inputs). */
const props = defineProps({
	open: Boolean,
	asset: { type: Object, default: null },
	location: { type: String, default: "" },
	readonly: Boolean,
	isSaving: Boolean,
	isClearing: Boolean,
	isUploading: Boolean,
	isUploadingImage: Boolean,
})
const emit = defineEmits([
	"update:open",
	"save",
	"clear",
	"transfer",
	"add-photos",
	"delete-photo",
	"set-main-photo",
	"upload-image",
	"delete-image",
	"view-photo",
	"comments-changed",
])

const RESULTS = [
	{ value: "Found", label: "Found", icon: "circleCheck", active: "border-ink-green-3 bg-surface-green-1 text-ink-green-3 font-semibold" },
	{ value: "Moved", label: "Moved", icon: "moveRight", active: "border-ink-blue-3 bg-surface-blue-1 text-ink-blue-3 font-semibold" },
	{ value: "Not Found", label: "Not Found", icon: "circleX", active: "border-ink-red-4 bg-surface-red-1 text-ink-red-4 font-semibold" },
	{ value: "Damaged / Scrap", label: "Damaged / Scrap", icon: "warning", active: "border-ink-orange-3 bg-surface-orange-1 text-ink-orange-3 font-semibold" },
]
const MENU_ITEM =
	"flex w-full items-center gap-2 rounded-[0.4rem] px-2.5 py-2 text-left text-[13px] font-medium text-ink-gray-8 hover:bg-surface-gray-2 focus-visible:outline-none"

const hydratedItem = ref(null)
const confirmingClear = ref(false)
const openProofKey = ref(null)

// Hidden file inputs stably mounted inside dialog body (never inside PopoverPortal, never sr-only)
const thumbCameraInputRef = ref(null)
const thumbGalleryInputRef = ref(null)
const proofCameraInputRef = ref(null)
const proofGalleryInputRef = ref(null)

const draft = reactive({
	result: "",
	new_location: "",
	condition: "",
	tag_check: "",
	found_qty: "",
	remark: "",
})

const editForm = reactive({
	asset_name: "",
	asset_type: "",
	make: "",
	model: "",
	serial_no: "",
	qty: "1",
	description: "",
	asset_value: "",
})

function hydrate(src) {
	confirmingClear.value = false
	openProofKey.value = null
	if (!src) {
		hydratedItem.value = null
		return
	}
	hydratedItem.value = src.item
	const savedResult = src.result && src.result !== "Pending" ? src.result : ""
	Object.assign(draft, {
		result: savedResult,
		new_location: src.new_location || "",
		condition: src.condition || "",
		tag_check: src.tag_check || "",
		found_qty: savedResult ? String(src.found_qty ?? "") : String(src.qty ?? 1),
		remark: src.remark || "",
	})
	Object.assign(editForm, {
		asset_name: src.asset_name || "",
		asset_type: src.asset_type || "",
		make: src.make || "",
		model: src.model || "",
		serial_no: src.serial_no || "",
		qty: String(src.qty ?? 1),
		description: src.description || "",
		asset_value: src.asset_value != null && src.asset_value !== "" ? String(src.asset_value) : "",
	})
}

watch(
	() => [props.open, props.asset?.item],
	([isOpen, item]) => {
		if (!isOpen) {
			hydratedItem.value = null
			confirmingClear.value = false
			openProofKey.value = null
			return
		}
		if (props.asset && item !== hydratedItem.value) {
			hydrate(props.asset)
		}
	},
	{ immediate: true },
)

const isInTransit = computed(() => props.asset?.asset_status === "In Transit")
const isDisposed = computed(() => props.asset?.asset_status === "Disposed")
const hasSavedResult = computed(() => Boolean(props.asset?.result && props.asset.result !== "Pending"))
const hasValueField = computed(() => Boolean(props.asset && "asset_value" in props.asset))
const origBookQty = computed(() => Number(props.asset?.qty ?? 1) || 1)
const effectiveBookQty = computed(() => {
	const n = Number(editForm.qty)
	return Number.isInteger(n) && n >= 1 ? n : origBookQty.value
})
const qtyDiff = computed(() => {
	if (draft.result === "Not Found") return effectiveBookQty.value
	if (draft.found_qty === "") return 0
	return effectiveBookQty.value - Number(draft.found_qty)
})
const moveLocationFilters = computed(() => ({ name: ["!=", props.location] }))
const proofPhotos = computed(() => (Array.isArray(props.asset?.photos) ? props.asset.photos : []))
const canTransfer = computed(() => !props.readonly && Boolean(props.asset) && !isInTransit.value && !isDisposed.value)
const validationError = computed(() => {
	if (draft.result === "Moved" && !draft.new_location) return "Select the actual location where this asset was found."
	const qtyNum = Number(editForm.qty)
	if (!Number.isInteger(qtyNum) || qtyNum < 1) return "Book Qty must be a whole number of at least 1."
	if (draft.result !== "Not Found" && draft.found_qty !== "") {
		const fNum = Number(draft.found_qty)
		if (!Number.isInteger(fNum) || fNum < 0 || fNum > effectiveBookQty.value) {
			return `Physical Qty must be a whole number between 0 and ${effectiveBookQty.value}.`
		}
	}
	return ""
})
const canSave = computed(() => !props.readonly && !props.isSaving && !props.isClearing && !validationError.value)

function selectResult(status) {
	if (props.readonly) return
	if (status === "Moved" && isInTransit.value) return
	draft.result = draft.result === status ? "" : status
	if (draft.result === "Not Found") {
		draft.found_qty = "0"
	} else if (draft.result && draft.found_qty === "0" && origBookQty.value > 0) {
		draft.found_qty = String(effectiveBookQty.value)
	}
	if (draft.result === "Damaged / Scrap" && !draft.condition) {
		draft.condition = "Scrap"
	}
}

function buildCorrections() {
	if (!props.asset) return undefined
	const changes = {}
	if (editForm.asset_name.trim() !== (props.asset.asset_name || "").trim() && editForm.asset_name.trim()) {
		changes.asset_name = editForm.asset_name.trim()
	}
	if (editForm.asset_type && editForm.asset_type !== (props.asset.asset_type || "")) {
		changes.asset_type = editForm.asset_type
	}
	if (editForm.make.trim() !== (props.asset.make || "").trim()) changes.make = editForm.make.trim()
	if (editForm.model.trim() !== (props.asset.model || "").trim()) changes.model = editForm.model.trim()
	if (editForm.serial_no.trim() !== (props.asset.serial_no || "").trim()) changes.serial_no = editForm.serial_no.trim()
	if (editForm.description.trim() !== (props.asset.description || "").trim()) changes.description = editForm.description.trim()
	if (Number(editForm.qty) !== origBookQty.value && Number(editForm.qty) >= 1) changes.qty = Number(editForm.qty)
	if (hasValueField.value && editForm.asset_value !== String(props.asset.asset_value ?? "")) {
		if (editForm.asset_value !== "") changes.asset_value = Number(editForm.asset_value)
	}
	return Object.keys(changes).length ? changes : undefined
}

function submitSave() {
	if (!canSave.value) return
	emit("save", {
		result: draft.result,
		new_location: draft.result === "Moved" ? draft.new_location : undefined,
		condition: draft.condition,
		tag_check: draft.tag_check,
		found_qty: draft.result === "Not Found" ? 0 : draft.found_qty !== "" ? Number(draft.found_qty) : undefined,
		remark: draft.remark,
		corrections: buildCorrections(),
	})
}

function requestClear() {
	confirmingClear.value = true
}

function confirmClear() {
	confirmingClear.value = false
	emit("clear")
}

function closeDialog() {
	emit("update:open", false)
}

function pickThumbnail(event) {
	const [file] = event.target.files ?? []
	event.target.value = ""
	if (file) emit("upload-image", file)
}

function pickProofs(event) {
	const files = [...(event.target.files ?? [])]
	event.target.value = ""
	if (files.length) emit("add-photos", files)
}

function proofKey(photo) {
	return photo.file || photo.file_url
}

function viewThumbnail() {
	if (!props.asset?.image) return
	emit("view-photo", {
		url: props.asset.image,
		name: props.asset.image.split("/").pop() || `${props.asset.asset_code}.jpg`,
	})
}

function viewProof(photo) {
	openProofKey.value = null
	emit("view-photo", {
		url: photo.file_url,
		name: photo.file_name || photo.file_url.split("/").pop() || `${props.asset.asset_code}.jpg`,
		owner_name: photo.owner_name || "",
	})
}

function setProofAsMain(photo) {
	openProofKey.value = null
	emit("set-main-photo", photo)
}

function deleteProof(photo) {
	openProofKey.value = null
	emit("delete-photo", photo)
}
</script>

<template>
	<Dialog
		:open="open && Boolean(asset)"
		:title="asset ? asset.asset_code : 'Asset Verification'"
		:description="asset?.asset_name || ''"
		size="panel"
		@update:open="(val) => !val && closeDialog()"
	>
		<template #header-extra>
			<IndicatorPill
				v-if="asset?.asset_status === 'In Transit'"
				label="In Transit"
				color="orange"
				data-verify-in-transit-pill
			/>
			<IndicatorPill
				v-if="asset"
				:label="draft.result || 'Pending'"
				:color="getStatusColor('EYP Asset Verification Result', draft.result || 'Pending')"
				data-verify-status-pill
			/>
		</template>

		<div v-if="asset" class="flex flex-col gap-4" data-fixed-asset-verify-dialog>
			<!-- Stably mounted hidden file inputs (never inside PopoverPortal, never sr-only) -->
			<input
				v-if="!readonly"
				ref="thumbCameraInputRef"
				type="file"
				accept="image/*"
				capture="environment"
				class="hidden"
				:disabled="isUploadingImage"
				data-verify-thumbnail-camera-input
				@change="pickThumbnail"
			/>
			<input
				v-if="!readonly"
				ref="thumbGalleryInputRef"
				type="file"
				accept="image/*"
				class="hidden"
				:disabled="isUploadingImage"
				data-verify-thumbnail-gallery-input
				@change="pickThumbnail"
			/>
			<input
				v-if="!readonly"
				ref="proofCameraInputRef"
				type="file"
				accept="image/*"
				capture="environment"
				class="hidden"
				:disabled="isUploading"
				data-verify-proof-camera-input
				@change="pickProofs"
			/>
			<input
				v-if="!readonly"
				ref="proofGalleryInputRef"
				type="file"
				accept="image/*"
				multiple
				class="hidden"
				:disabled="isUploading"
				data-verify-proof-gallery-input
				@change="pickProofs"
			/>

			<!-- Asset Summary + Thumbnail Strip -->
			<section class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-white p-3">
				<div class="flex flex-wrap items-start gap-3">
					<button
						v-if="asset.image"
						type="button"
						class="group relative block size-16 shrink-0 overflow-hidden rounded-lg border border-outline-gray-2 bg-surface-gray-1 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
						:aria-label="`View photo of ${asset.asset_code}`"
						data-verify-thumbnail-preview
						@click="viewThumbnail"
					>
						<img :src="asset.image" :alt="asset.asset_name || asset.asset_code" class="size-full object-cover" />
						<span class="pointer-events-none absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition-opacity group-hover:opacity-100">
							<Icon name="eye" :size="16" />
						</span>
					</button>
					<div
						v-else
						class="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-outline-gray-3 bg-surface-gray-1 text-ink-gray-4"
						data-verify-thumbnail-empty
					>
						<Icon name="package" :size="24" />
					</div>

					<div class="min-w-0 flex-1">
						<div class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
							<div>
								<span class="text-ink-gray-5">Book Location:</span>
								<span class="ml-1 font-medium text-ink-gray-9">{{ location }}</span>
							</div>
							<div v-if="asset.current_location && asset.current_location !== location">
								<span class="text-ink-gray-5">Current Location:</span>
								<span class="ml-1 font-medium text-ink-blue-3">{{ asset.current_location }}</span>
							</div>
							<div v-if="asset.sub_unit">
								<span class="text-ink-gray-5">Sub Unit:</span>
								<span class="ml-1 font-medium text-ink-gray-8">{{ asset.sub_unit }}</span>
							</div>
							<div v-if="asset.fixed_asset_code">
								<span class="text-ink-gray-5">FA Code:</span>
								<span class="ml-1 font-medium text-ink-gray-8 tabular-nums">{{ asset.fixed_asset_code }}</span>
							</div>
							<div v-if="asset.mapping_status">
								<span class="text-ink-gray-5">FAR Status:</span>
								<span class="ml-1 font-medium text-ink-gray-8">{{ asset.mapping_status }}</span>
							</div>
							<div v-if="hasSavedResult && asset.checked_by_name" class="col-span-2">
								<span class="text-ink-gray-5">Verified by:</span>
								<span class="ml-1 font-medium text-ink-gray-8">{{ asset.checked_by_name }}</span>
							</div>
						</div>

						<div v-if="!readonly" class="mt-2.5 flex flex-wrap items-center gap-1.5">
							<button
								type="button"
								class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-2.5 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2 disabled:cursor-not-allowed disabled:opacity-60"
								:disabled="isUploadingImage"
								data-verify-thumbnail-camera
								@click="thumbCameraInputRef?.click()"
							>
								<Spinner v-if="isUploadingImage" :size="12" /><Icon v-else name="camera" :size="13" />Thumbnail Camera
							</button>
							<button
								type="button"
								class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-2.5 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2 disabled:cursor-not-allowed disabled:opacity-60"
								:disabled="isUploadingImage"
								data-verify-thumbnail-gallery
								@click="thumbGalleryInputRef?.click()"
							>
								<Icon name="image" :size="13" />Gallery
							</button>
							<Button
								v-if="asset.image"
								type="button"
								variant="ghost"
								size="sm"
								class="text-ink-red-4"
								:disabled="isUploadingImage"
								data-verify-thumbnail-delete
								@click="emit('delete-image')"
							>
								<Icon name="trash" :size="13" />Delete
							</Button>
						</div>
					</div>
				</div>

				<p v-if="isInTransit" class="flex items-center gap-1.5 rounded-md border border-outline-amber-2 bg-surface-amber-1 px-2.5 py-1.5 text-xs text-ink-amber-4">
					<Icon name="truck" :size="14" class="shrink-0" />
					This asset is currently In Transit on an open Transfer DC — confirm or cancel its DC instead of marking it Moved.
				</p>
			</section>

			<!-- Section 1: Physical Verification -->
			<section class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-verify-section-status>
				<div class="flex items-center justify-between gap-2">
					<h3 class="text-sm font-semibold text-ink-gray-9">1. Physical Verification</h3>
					<span v-if="!draft.result && !readonly" class="text-[11px] text-ink-gray-5">Select a status and tap Save to process</span>
				</div>

				<div class="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Verification Result">
					<button
						v-for="item in RESULTS"
						:key="item.value"
						type="button"
						:disabled="readonly || (item.value === 'Moved' && isInTransit)"
						:aria-pressed="draft.result === item.value"
						:class="
							draft.result === item.value
								? item.active
								: 'border-outline-gray-3 bg-surface-white text-ink-gray-8 hover:bg-surface-gray-1'
						"
						class="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 py-2 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
						:data-verify-result-option="item.value"
						@click="selectResult(item.value)"
					>
						<Icon :name="item.icon" :size="15" />
						<span class="truncate">{{ item.label }}</span>
					</button>
				</div>

				<div v-if="draft.result === 'Moved'" class="rounded-md border border-outline-blue-2 bg-surface-blue-1/40 p-2.5" data-verify-moved-location-wrap>
					<LinkInput
						v-model="draft.new_location"
						doctype="Location"
						query-key="asset_location"
						:filters="moveLocationFilters"
						label="Actual Location (asset will move here on Save)"
						placeholder="Search target location"
						:disabled="readonly"
						required
						data-verify-new-location
					/>
				</div>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
					<div class="flex flex-col gap-1">
						<Input
							v-model="draft.found_qty"
							label="Physical Qty"
							type="number"
							min="0"
							:max="effectiveBookQty"
							step="1"
							inputmode="numeric"
							:disabled="readonly || draft.result === 'Not Found'"
							data-verify-found-qty
						/>
						<span v-if="qtyDiff !== 0" class="text-[11px] font-semibold text-ink-amber-4 tabular-nums" data-verify-qty-diff>
							Qty diff: {{ qtyDiff > 0 ? `-${qtyDiff}` : `+${Math.abs(qtyDiff)}` }} (Book {{ effectiveBookQty }})
						</span>
					</div>
					<Select
						v-model="draft.condition"
						label="Condition"
						:options="ASSET_CONDITIONS"
						placeholder="Not noted"
						:disabled="readonly"
						data-verify-condition
					/>
					<Select
						v-model="draft.tag_check"
						label="Tag Check"
						:options="ASSET_TAG_CHECKS"
						placeholder="Not noted"
						:disabled="readonly"
						data-verify-tag-check
					/>
				</div>

				<Textarea
					v-model="draft.remark"
					label="Verification Remark"
					rows="2"
					placeholder="Notes about location, tag, damage, or discrepancy…"
					:disabled="readonly"
					data-verify-remark
				/>
			</section>

			<!-- Section 2: Verification Proof Photos & Comments -->
			<section class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-verify-section-photos>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h3 class="text-sm font-semibold text-ink-gray-9">2. Verification Proof Photos ({{ proofPhotos.length }})</h3>
					<div v-if="!readonly" class="flex flex-wrap items-center gap-1.5">
						<button
							type="button"
							class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-white px-3 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2 disabled:cursor-not-allowed disabled:opacity-60"
							:disabled="isUploading"
							data-verify-proof-camera
							@click="proofCameraInputRef?.click()"
						>
							<Spinner v-if="isUploading" :size="12" /><Icon v-else name="camera" :size="14" />Camera
						</button>
						<button
							type="button"
							class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-white px-3 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2 disabled:cursor-not-allowed disabled:opacity-60"
							:disabled="isUploading"
							data-verify-proof-gallery
							@click="proofGalleryInputRef?.click()"
						>
							<Icon name="image" :size="14" />Gallery
						</button>
					</div>
				</div>

				<div v-if="proofPhotos.length" class="flex flex-wrap items-center gap-2.5" data-verify-proof-list>
					<div
						v-for="proof in proofPhotos"
						:key="proofKey(proof)"
						class="group relative size-16 shrink-0"
						:data-verify-proof-item="proofKey(proof)"
					>
						<PopoverRoot
							:open="openProofKey === proofKey(proof)"
							@update:open="(v) => (openProofKey = v ? proofKey(proof) : openProofKey === proofKey(proof) ? null : openProofKey)"
						>
							<PopoverTrigger
								type="button"
								class="relative block size-16 overflow-hidden rounded-md border border-outline-gray-2 bg-surface-gray-1 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
								:aria-label="`Proof photo actions for ${proof.file_name || asset.asset_code}`"
								data-verify-proof-trigger
							>
								<img :src="proof.file_url" :alt="proof.file_name || `Proof photo of ${asset.asset_code}`" class="size-full object-cover" loading="lazy" />
								<span class="pointer-events-none absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition-opacity group-hover:opacity-100">
									<Icon name="eye" :size="15" />
								</span>
							</PopoverTrigger>
							<PopoverPortal :to="portalTarget">
								<PopoverContent
									side="top"
									align="start"
									:side-offset="6"
									class="z-[1100] w-48 overflow-hidden rounded-lg border border-outline-gray-1 bg-surface-cards p-1 text-ink-gray-8 shadow-lg"
									data-verify-proof-popover
									@close-auto-focus.prevent
								>
									<button type="button" :class="MENU_ITEM" data-verify-proof-view @click="viewProof(proof)">
										<Icon name="eye" :size="14" class="text-ink-gray-5" />View photo
									</button>
									<button v-if="!readonly" type="button" :class="MENU_ITEM" :disabled="isUploading || isUploadingImage" data-verify-proof-set-main @click="setProofAsMain(proof)">
										<Icon name="star" :size="14" class="text-ink-gray-5" />Set as thumbnail
									</button>
									<button v-if="!readonly" type="button" :class="[MENU_ITEM, 'text-ink-red-4']" :disabled="isUploading" data-verify-proof-delete @click="deleteProof(proof)">
										<Icon name="trash" :size="14" />Delete photo
									</button>
								</PopoverContent>
							</PopoverPortal>
						</PopoverRoot>
					</div>
				</div>
				<p v-else class="text-xs text-ink-gray-5">No proof photos attached yet. Photos upload immediately without closing this dialog.</p>

				<AuditComments
					:doctype="ASSET_VERIFICATION_ITEM"
					:name="asset.item"
					:comments="asset.comments ?? []"
					:readonly="readonly"
					@changed="emit('comments-changed')"
				/>
			</section>

			<!-- Section 3: Editable Asset Details -->
			<section class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-verify-section-details>
				<h3 class="text-sm font-semibold text-ink-gray-9">3. Asset Details</h3>
				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<Input v-model="editForm.asset_name" label="Asset Name" :disabled="readonly" data-verify-edit-name />
					<LinkInput
						v-model="editForm.asset_type"
						doctype="EYP Asset Type"
						query-key="active"
						label="Asset Type"
						placeholder="Search asset type"
						:disabled="readonly"
						data-verify-edit-type
					/>
					<Input v-model="editForm.make" label="Make / Brand" :disabled="readonly" data-verify-edit-make />
					<Input v-model="editForm.model" label="Model" :disabled="readonly" data-verify-edit-model />
					<Input v-model="editForm.serial_no" label="Serial Number" :disabled="readonly" data-verify-edit-serial />
					<Input v-model="editForm.qty" label="Book Qty" type="number" min="1" step="1" :disabled="readonly" data-verify-edit-qty />
					<Input
						v-if="hasValueField"
						v-model="editForm.asset_value"
						label="Asset Value"
						type="number"
						min="0"
						:disabled="readonly"
						data-verify-edit-value
					/>
					<div class="sm:col-span-2">
						<Textarea
							v-model="editForm.description"
							label="Asset Description"
							rows="2"
							:disabled="readonly"
							data-verify-edit-description
						/>
					</div>
				</div>
			</section>

			<p v-if="validationError && !readonly" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-xs font-medium text-ink-red-4" data-verify-validation-error>
				{{ validationError }}
			</p>
		</div>

		<template #actions>
			<div v-if="confirmingClear" class="flex w-full flex-wrap items-center justify-between gap-2" data-verify-clear-confirm-bar>
				<p class="text-xs font-medium text-ink-red-4">Reset this asset back to Not Processed?</p>
				<div class="flex items-center gap-2">
					<Button variant="outline" size="sm" :disabled="isClearing" data-verify-clear-cancel @click="confirmingClear = false">Keep</Button>
					<Button
						variant="solid"
						size="sm"
						class="!bg-ink-red-4 !text-white hover:!opacity-90"
						:loading="isClearing"
						data-verify-clear-confirm
						@click="confirmClear"
					>
						Yes, Clear Verification
					</Button>
				</div>
			</div>
			<div v-else class="flex w-full flex-wrap items-center justify-between gap-2">
				<div class="flex flex-wrap items-center gap-2">
					<Button
						v-if="!readonly && hasSavedResult"
						type="button"
						variant="outline"
						class="text-ink-red-4"
						:disabled="isSaving || isClearing"
						data-verify-clear
						@click="requestClear"
					>
						<Icon name="rotateCcw" :size="14" />Clear Verification
					</Button>
					<Button
						v-if="canTransfer"
						type="button"
						variant="outline"
						:disabled="isSaving || isClearing"
						data-verify-transfer
						@click="emit('transfer')"
					>
						<Icon name="truck" :size="14" />Transfer
					</Button>
				</div>
				<div class="flex items-center gap-2">
					<Button type="button" variant="outline" :disabled="isSaving || isClearing" data-verify-cancel @click="closeDialog">
						{{ readonly ? "Close" : "Cancel" }}
					</Button>
					<Button
						v-if="!readonly"
						type="button"
						variant="solid"
						:disabled="!canSave"
						:loading="isSaving"
						data-verify-save
						@click="submitSave"
					>
						<Icon name="save" :size="14" />Save
					</Button>
				</div>
			</div>
		</template>
	</Dialog>
</template>
