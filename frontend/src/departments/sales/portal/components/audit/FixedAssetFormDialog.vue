<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { createFixedAsset, deleteFixedAssetImage, updateFixedAsset, uploadFixedAssetImage } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { can } from "@/permissions"
import { useToastStore } from "@/stores/toast"
import { ASSET_CONDITIONS, ASSET_MAPPING_STATUSES } from "./fixed-assets"

/** Audit > Asset Register: create a new Fixed Asset manually (route mode) or edit an existing asset (inline modal
 * mode via `asset` prop). Uses ERPNext Location & EYP Asset Type LinkInputs and supports uploading an asset thumbnail. */
const props = defineProps({
	asset: { type: Object, default: null },
	modelValue: { type: Boolean, default: undefined },
})
const emit = defineEmits(["update:modelValue", "saved", "changed"])
const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const isEdit = computed(() => Boolean(props.asset?.name))
const isModalControlled = computed(() => props.modelValue !== undefined)
const isManager = computed(() => can("components.fixedAssets.create"))
const open = computed({
	get: () => (isModalControlled.value ? props.modelValue : true),
	set: (val) => {
		if (val) return
		if (isModalControlled.value) emit("update:modelValue", false)
		else closeRoute()
	},
})

const form = reactive({
	asset_code: "",
	asset_type: "",
	location: "",
	asset_name: "",
	make: "",
	model: "",
	serial_no: "",
	year_of_purchase: "",
	qty: "1",
	condition: "Running",
	mapping_status: "New Code",
	description: "",
	machine_type: "",
	hsn_code: "",
	asset_value: "",
	vendor: "",
	invoice_no: "",
	invoice_date: "",
	voucher_no: "",
})
const photoFile = ref(null)
const photoPreview = ref("")
const photoRemoved = ref(false)
const photoCameraInputRef = ref(null)
const photoGalleryInputRef = ref(null)
const isSaving = ref(false)
const savingStep = ref("")
const createdAsset = ref(null)
const hydratedKey = ref(null)
const error = ref("")

function revokePreview() {
	if (photoPreview.value && photoPreview.value.startsWith("blob:") && globalThis.URL?.revokeObjectURL) {
		URL.revokeObjectURL(photoPreview.value)
	}
}

function hydrate(src) {
	revokePreview()
	photoFile.value = null
	photoPreview.value = src?.image || ""
	photoRemoved.value = false
	createdAsset.value = null
	savingStep.value = ""
	error.value = ""
	Object.assign(form, {
		asset_code: src?.asset_code || "",
		asset_type: src?.asset_type || "",
		location: src?.location || "",
		asset_name: src?.asset_name || "",
		make: src?.make || "",
		model: src?.model || "",
		serial_no: src?.serial_no || "",
		year_of_purchase: src?.year_of_purchase || "",
		qty: String(src?.qty ?? 1),
		condition: src?.condition || "Running",
		mapping_status: src?.mapping_status || "New Code",
		description: src?.description || "",
		machine_type: src?.machine_type || "",
		hsn_code: src?.hsn_code || "",
		asset_value: src?.asset_value != null && src?.asset_value !== "" ? String(src.asset_value) : "",
		vendor: src?.vendor || "",
		invoice_no: src?.invoice_no || "",
		invoice_date: src?.invoice_date || "",
		voucher_no: src?.voucher_no || "",
	})
}

watch(
	() => [props.asset?.name ?? "__new__", open.value],
	([key, isOpen]) => {
		if (!isOpen) {
			hydratedKey.value = null
			return
		}
		if (key !== hydratedKey.value) {
			hydratedKey.value = key
			hydrate(props.asset)
		}
	},
	{ immediate: true },
)

onBeforeUnmount(revokePreview)

const isLocationLocked = computed(
	() => isEdit.value && (props.asset?.asset_status === "In Transit" || props.asset?.asset_status === "Disposed"),
)
const isValid = computed(() => {
	const qtyNum = Number(form.qty)
	return (
		Boolean(form.asset_type) &&
		Boolean(form.location) &&
		Boolean(form.asset_name.trim()) &&
		Number.isInteger(qtyNum) &&
		qtyNum >= 1
	)
})

function closeRoute() {
	router.replace({ name: "audit", query: { ...route.query, tab: "asset-register" } })
}

function onPickPhoto(event) {
	const [file] = event.target.files ?? []
	event.target.value = ""
	if (!file) return
	revokePreview()
	photoFile.value = file
	photoRemoved.value = false
	photoPreview.value = globalThis.URL?.createObjectURL ? URL.createObjectURL(file) : ""
}

function removePhoto() {
	revokePreview()
	photoFile.value = null
	photoPreview.value = ""
	photoRemoved.value = true
}

async function submit() {
	if (!isValid.value || isSaving.value) return
	isSaving.value = true
	savingStep.value = ""
	error.value = ""
	try {
		let saved
		if (isEdit.value) {
			savingStep.value = "Saving changes…"
			const payload = {
				asset_type: form.asset_type,
				asset_name: form.asset_name.trim(),
				make: form.make.trim(),
				model: form.model.trim(),
				serial_no: form.serial_no.trim(),
				year_of_purchase: form.year_of_purchase.trim(),
				qty: Number(form.qty) || 1,
				condition: form.condition,
				mapping_status: form.mapping_status,
				description: form.description.trim(),
				machine_type: form.machine_type.trim(),
				hsn_code: form.hsn_code.trim(),
			}
			if (!isLocationLocked.value) payload.location = form.location
			if (isManager.value) {
				if (form.asset_value !== "") payload.asset_value = Number(form.asset_value)
				payload.vendor = form.vendor.trim()
				payload.invoice_no = form.invoice_no.trim()
				payload.invoice_date = form.invoice_date || ""
				payload.voucher_no = form.voucher_no.trim()
			}
			saved = await updateFixedAsset(props.asset.name, payload)
			if (photoFile.value) {
				savingStep.value = "Uploading thumbnail…"
				saved = await uploadFixedAssetImage(props.asset.name, photoFile.value)
			} else if (photoRemoved.value && props.asset?.image) {
				savingStep.value = "Removing thumbnail…"
				saved = await deleteFixedAssetImage(props.asset.name)
			}
			toast.success("Asset updated", saved.asset_code)
			emit("saved", saved)
			emit("changed")
			open.value = false
		} else {
			if (!createdAsset.value) {
				savingStep.value = "Creating asset…"
				createdAsset.value = await createFixedAsset({
					asset_code: form.asset_code.trim() || undefined,
					asset_type: form.asset_type,
					location: form.location,
					asset_name: form.asset_name.trim(),
					make: form.make.trim(),
					model: form.model.trim(),
					serial_no: form.serial_no.trim(),
					year_of_purchase: form.year_of_purchase.trim(),
					qty: Number(form.qty) || 1,
					condition: form.condition,
					mapping_status: form.mapping_status,
					description: form.description.trim(),
					machine_type: form.machine_type.trim(),
					hsn_code: form.hsn_code.trim(),
					asset_value: isManager.value && form.asset_value !== "" ? Number(form.asset_value) : undefined,
					vendor: isManager.value ? form.vendor.trim() : undefined,
					invoice_no: isManager.value ? form.invoice_no.trim() : undefined,
					invoice_date: isManager.value ? form.invoice_date || undefined : undefined,
					voucher_no: isManager.value ? form.voucher_no.trim() : undefined,
				})
			}
			saved = createdAsset.value
			if (photoFile.value) {
				savingStep.value = "Uploading thumbnail…"
				saved = await uploadFixedAssetImage(saved.name, photoFile.value)
			}
			createdAsset.value = null
			toast.success("Asset created", `${saved.asset_code} · ${saved.asset_name}`)
			emit("saved", saved)
			emit("changed")
			if (isModalControlled.value) {
				open.value = false
			} else {
				router.replace({
					name: "fixed-assets-detail",
					params: { name: saved.name },
					query: { tab: "asset-register" },
				})
			}
		}
	} catch (err) {
		if (!isEdit.value && createdAsset.value) {
			error.value = `${createdAsset.value.asset_code} was created, but thumbnail upload failed: ${err?.message || "Please retry."}`
		} else {
			error.value = err?.message || (isEdit.value ? "Failed to update asset" : "Failed to create asset")
		}
	} finally {
		isSaving.value = false
		savingStep.value = ""
	}
}
</script>

<template>
	<Dialog v-model:open="open" :title="isEdit ? `Edit Asset · ${asset.asset_code}` : 'New Fixed Asset'" icon="package" size="lg">
		<form class="flex flex-col gap-3" data-fixed-asset-form @submit.prevent="submit">
			<div class="flex flex-wrap items-center gap-3 rounded-lg border border-outline-gray-2 bg-surface-white p-3">
				<div class="grid size-16 shrink-0 place-items-center overflow-hidden rounded-md border border-outline-gray-2 bg-surface-gray-1" data-asset-form-thumb>
					<img v-if="photoPreview" :src="photoPreview" alt="Asset thumbnail" class="size-full object-cover" />
					<Icon v-else name="package" :size="24" class="text-ink-gray-4" />
				</div>
				<div class="min-w-0 flex-1">
					<p class="text-sm font-medium text-ink-gray-9">Asset Thumbnail</p>
					<p class="text-xs text-ink-gray-5">Photo of the asset shown on the register and verification cards.</p>
					<p v-if="photoFile" class="mt-0.5 truncate text-xs font-medium text-ink-green-3" data-asset-form-photo-name>
						Selected: {{ photoFile.name }}
					</p>
				</div>
				<div class="flex flex-wrap items-center gap-1.5">
					<input ref="photoCameraInputRef" type="file" accept="image/*" capture="environment" class="hidden" data-asset-form-photo-camera-input @change="onPickPhoto" />
					<input ref="photoGalleryInputRef" type="file" accept="image/*" class="hidden" data-asset-form-photo-input @change="onPickPhoto" />
					<button
						type="button"
						class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-3 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2"
						data-asset-form-photo-camera
						@click="photoCameraInputRef?.click()"
					>
						<Icon name="camera" :size="14" />Camera
					</button>
					<button
						type="button"
						class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-3 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2"
						data-asset-form-photo-gallery
						@click="photoGalleryInputRef?.click()"
					>
						<Icon name="image" :size="14" />Gallery
					</button>
					<Button
						v-if="photoPreview"
						type="button"
						variant="ghost"
						size="sm"
						class="text-ink-red-4"
						data-asset-form-photo-remove
						@click="removePhoto"
					>
						<Icon name="trash" :size="14" />Remove
					</Button>
				</div>
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<LinkInput
					v-model="form.asset_type"
					doctype="EYP Asset Type"
					query-key="active"
					label="Asset Type"
					placeholder="Search asset type"
					required
					data-asset-form-type
				/>
				<LinkInput
					v-model="form.location"
					doctype="Location"
					query-key="asset_location"
					label="Location"
					placeholder="Search location"
					:disabled="isLocationLocked"
					required
					data-asset-form-location
				/>
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<Input v-model="form.asset_name" label="Asset Name" placeholder="e.g. Overlock Sewing Machine" required data-asset-form-name />
				<Input
					v-if="!isEdit"
					v-model="form.asset_code"
					label="Asset Code (leave blank to auto-generate)"
					placeholder="Auto: <LOC>-FA-<TYPE>-001"
					data-asset-form-code
				/>
				<Input v-else :model-value="form.asset_code" label="Asset Code" disabled />
			</div>

			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<Input v-model="form.make" label="Make" data-asset-form-make />
				<Input v-model="form.model" label="Model" data-asset-form-model />
				<Input v-model="form.serial_no" label="Serial No" data-asset-form-serial />
				<Input v-model="form.qty" label="Qty" type="number" min="1" step="1" required data-asset-form-qty />
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
				<Select v-model="form.condition" label="Condition" :options="ASSET_CONDITIONS" data-asset-form-condition />
				<Select v-model="form.mapping_status" label="Mapping Status" :options="ASSET_MAPPING_STATUSES" data-asset-form-mapping />
				<Input v-model="form.year_of_purchase" label="Year of Purchase" placeholder="e.g. 2024" data-asset-form-year />
			</div>
			<p class="text-[11px] text-ink-gray-5">
				Mapping Status: <b>Mapped</b> = matched to books · <b>Unmapped</b> = not yet mapped in books · <b>New Code</b> = newly tagged asset.
			</p>

			<div v-if="isManager" class="grid grid-cols-1 gap-3 rounded-lg border border-outline-gray-2 bg-surface-white p-3 sm:grid-cols-3">
				<Input v-model="form.asset_value" label="Asset Value" type="number" min="0" step="0.01" data-asset-form-value />
				<Input v-model="form.vendor" label="Vendor" data-asset-form-vendor />
				<Input v-model="form.invoice_no" label="Invoice No" data-asset-form-invoice />
				<Input v-model="form.invoice_date" label="Invoice Date" type="date" data-asset-form-invoice-date />
				<Input v-model="form.voucher_no" label="Voucher No" data-asset-form-voucher />
				<Input v-model="form.hsn_code" label="HSN Code" data-asset-form-hsn />
			</div>

			<Textarea v-model="form.description" label="Description" rows="2" data-asset-form-description />

			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-asset-form-error>
				{{ error }}
			</p>
		</form>

		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="open = false">Cancel</Button>
			<Button variant="solid" :disabled="!isValid" :loading="isSaving" data-asset-form-submit @click="submit">
				{{ savingStep || (createdAsset ? "Retry Thumbnail Upload" : isEdit ? "Save Changes" : "Create Asset") }}
			</Button>
		</template>
	</Dialog>
</template>
