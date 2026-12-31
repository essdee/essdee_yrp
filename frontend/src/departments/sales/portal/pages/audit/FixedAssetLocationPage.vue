<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import {
	addAssetPhoto,
	addNewFixedAsset,
	clearAssetResult,
	deleteAssetPhoto,
	deleteFixedAssetImage,
	getAssetLocationAssets,
	getAssetVerification,
	saveAssetResult,
	setAssetThumbnailFromPhoto,
	uploadFixedAssetImage,
} from "@/api/audit"
import AssetPhotoDialog from "@/components/audit/AssetPhotoDialog.vue"
import FixedAssetCard from "@/components/audit/FixedAssetCard.vue"
import FixedAssetTransferDialog from "@/components/audit/FixedAssetTransferDialog.vue"
import FixedAssetVerifyDialog from "@/components/audit/FixedAssetVerifyDialog.vue"
import { ASSET_CONDITIONS, ASSET_VERIFICATION, useAssetVerificationUpdates } from "@/components/audit/fixed-assets"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { getStatusColor } from "@/config/status"
import { can } from "@/permissions"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useToastStore } from "@/stores/toast"

/** Audit > Fixed Assets > one location, mobile & desktop tile view:
 * clean scannable tiles open the Asset Verification & Edit Dialog (no accidental tap-to-move),
 * with explicit Save, Transfer DC, Clear Verification, Camera/Gallery photos, and Add New Asset. */
const SEARCH_DELAY = 300
const TAB_NOT_PROCESSED = "not_processed"
const TAB_PROCESSED = "processed"
const FILTER_ALL = "All"
const PROCESSED_STATUSES = ["Found", "Moved", "Not Found", "Damaged / Scrap"]
const STATUS_PILL_ACTIVE = {
	gray: "border-accent bg-accent-soft text-ink-gray-9 font-semibold",
	green: "border-ink-green-3 bg-surface-green-1 text-ink-green-3 font-semibold",
	blue: "border-ink-blue-3 bg-surface-blue-1 text-ink-blue-3 font-semibold",
	red: "border-ink-red-4 bg-surface-red-1 text-ink-red-4 font-semibold",
	orange: "border-ink-orange-3 bg-surface-orange-1 text-ink-orange-3 font-semibold",
}
const isProcessed = (asset) => Boolean(asset?.result && asset.result !== "Pending")

const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const name = computed(() => String(route.params.name ?? ""))
const location = computed(() => String(route.params.location ?? ""))
const key = computed(() => `${name.value}/${location.value}`)
const search = ref("")
const activeTab = ref(TAB_NOT_PROCESSED)
const statusFilter = ref(FILTER_ALL)
const scrollerRef = ref(null)
const { data, isLoading, error, load } = useDetailLoader(async () => {
	const [verification, assets] = await Promise.all([
		getAssetVerification(name.value),
		getAssetLocationAssets(name.value, location.value, search.value.trim()),
	])
	return { verification, assets }
}, "Failed to load the assets")
const saving = reactive(new Set())
const clearing = reactive(new Set())
const uploading = reactive(new Set())
const uploadingImage = reactive(new Set())
const selectedItemId = ref(null)
const transferAsset = ref(null)
const viewingPhoto = ref(null)
let searchTimer = null

// Add New Asset dialog state
const showAdd = ref(false)
const isAdding = ref(false)
const addSavingStep = ref("")
const addError = ref("")
const newThumbCameraRef = ref(null)
const newThumbGalleryRef = ref(null)
const newPhotoCameraRef = ref(null)
const newPhotoGalleryRef = ref(null)
let newProofUid = 0
const addForm = reactive({
	asset_type: "",
	asset_name: "",
	make: "",
	model: "",
	serial_no: "",
	qty: "1",
	condition: "Running",
	remark: "",
	asset_value: "",
	thumbnail: null,
	proofPhotos: [],
})

const isManager = computed(() => can("components.fixedAssets.create"))
const verification = computed(() => data.value?.verification)
const assets = computed(() => data.value?.assets ?? [])
const selectedAsset = computed(() => assets.value.find((row) => row.item === selectedItemId.value) ?? null)
const notProcessedAssets = computed(() => assets.value.filter((row) => !isProcessed(row)))
const processedAssets = computed(() => assets.value.filter(isProcessed))
const processedStatusCounts = computed(() => {
	const tally = Object.fromEntries(PROCESSED_STATUSES.map((status) => [status, 0]))
	for (const row of processedAssets.value) {
		if (row.result in tally) tally[row.result] += 1
	}
	return tally
})
const statusFilters = computed(() => [
	{ value: FILTER_ALL, label: "All", count: processedAssets.value.length, color: "gray" },
	...PROCESSED_STATUSES.map((status) => ({
		value: status,
		label: status,
		count: processedStatusCounts.value[status] ?? 0,
		color: getStatusColor("EYP Asset Verification Result", status),
	})),
])
const visibleAssets = computed(() => {
	if (activeTab.value === TAB_NOT_PROCESSED) return notProcessedAssets.value
	if (statusFilter.value === FILTER_ALL) return processedAssets.value
	return processedAssets.value.filter((row) => row.result === statusFilter.value)
})
const hasSearch = computed(() => Boolean(search.value.trim()))
const emptyMessage = computed(() => {
	if (hasSearch.value) {
		if (!assets.value.length) return "No asset matches the search"
		if (activeTab.value === TAB_NOT_PROCESSED) return "No unprocessed assets match the search"
		if (statusFilter.value !== FILTER_ALL) return `No assets with status "${statusFilter.value}" match the search`
		return "No processed assets match the search"
	}
	if (!assets.value.length) return "No assets at this location"
	if (activeTab.value === TAB_NOT_PROCESSED) return "All assets in this location are processed!"
	if (statusFilter.value !== FILTER_ALL) return `No assets with status ${statusFilter.value}`
	return "No processed assets yet"
})
const isOpen = computed(() => verification.value?.status === "Open")
const counts = computed(() => verification.value?.locations?.find((row) => row.location === location.value))
const canAddNew = computed(() =>
	Boolean(addForm.asset_type && addForm.asset_name.trim() && (addForm.proofPhotos.length > 0 || addForm.thumbnail)),
)

const reload = () => load(key.value, { refresh: true })

function selectTab(tab) {
	if (activeTab.value === tab) return
	activeTab.value = tab
	if (scrollerRef.value) scrollerRef.value.scrollTop = 0
}

function selectStatusFilter(status) {
	if (statusFilter.value === status) return
	statusFilter.value = status
	if (scrollerRef.value) scrollerRef.value.scrollTop = 0
}

function openAssetDialog(asset) {
	selectedItemId.value = asset.item
}

function patchAssetRow(itemId, patch) {
	if (!data.value?.assets) return
	data.value = {
		...data.value,
		assets: data.value.assets.map((row) => (row.item === itemId ? { ...row, ...patch } : row)),
	}
}

async function track(set, item, action) {
	set.add(item)
	let ok = false
	try {
		await action()
		ok = true
	} catch {
		// toast shown by API
	} finally {
		await reload()
		set.delete(item)
	}
	return ok
}

async function save(asset, values) {
	if (!asset) return
	const wasProcessed = isProcessed(asset)
	const ok = await track(saving, asset.item, async () => {
		const updated = await saveAssetResult(name.value, asset.item, values)
		const nextResult = updated?.result ?? values.result ?? ""
		patchAssetRow(asset.item, {
			...(updated && typeof updated === "object" ? updated : {}),
			result: nextResult,
			new_location: updated?.new_location ?? values.new_location ?? null,
		})
		if (!wasProcessed && nextResult && nextResult !== "Pending") {
			toast.success(`${asset.asset_code} saved as ${nextResult}`, "Moved to Processed")
		} else if (nextResult && nextResult !== "Pending") {
			toast.success(`${asset.asset_code} saved as ${nextResult}`)
		} else if (wasProcessed) {
			toast.success(`${asset.asset_code} reset to Pending`, "Moved to Not Processed")
		} else {
			toast.success(`${asset.asset_code} details saved`, "Stays in Not Processed")
		}
	})
	if (ok) selectedItemId.value = null
}

async function clearVerification(asset) {
	if (!asset) return
	const ok = await track(clearing, asset.item, async () => {
		const updated = await clearAssetResult(name.value, asset.item)
		patchAssetRow(asset.item, {
			...(updated && typeof updated === "object" ? updated : {}),
			result: "",
			new_location: null,
			condition: "",
			tag_check: "",
			found_qty: 0,
			qty_diff: 0,
			remark: "",
			checked_by: "",
			checked_by_name: "",
			checked_on: null,
		})
		toast.success(`${asset.asset_code} verification cleared`, "Moved to Not Processed")
	})
	if (ok) selectedItemId.value = null
}

function openTransfer(asset) {
	if (!asset) return
	transferAsset.value = asset
}

async function onTransferCreated() {
	transferAsset.value = null
	selectedItemId.value = null
	await reload()
}

const addPhotos = (asset, files) =>
	track(uploading, asset.item, async () => {
		for (const file of files) await addAssetPhoto(name.value, asset.item, file)
	})
const deletePhoto = (asset, photo) =>
	track(uploading, asset.item, () => deleteAssetPhoto(name.value, asset.item, { file: photo.file, file_url: photo.file_url }))
const setMainPhoto = (asset, photo) =>
	track(uploadingImage, asset.item, () =>
		setAssetThumbnailFromPhoto(name.value, asset.item, { file: photo.file, file_url: photo.file_url }),
	)
const uploadThumbnail = (asset, file) =>
	track(uploadingImage, asset.item, () => uploadFixedAssetImage(asset.asset, file))
const deleteThumbnail = (asset) =>
	track(uploadingImage, asset.item, () => deleteFixedAssetImage(asset.asset))

function revokeBlobUrl(url) {
	if (url && url.startsWith("blob:") && globalThis.URL?.revokeObjectURL) {
		URL.revokeObjectURL(url)
	}
}

function revokeAddPreviews() {
	revokeBlobUrl(addForm.thumbnail?.preview)
	for (const entry of addForm.proofPhotos) revokeBlobUrl(entry.preview)
}

function openAddNew() {
	revokeAddPreviews()
	addError.value = ""
	addSavingStep.value = ""
	Object.assign(addForm, {
		asset_type: "",
		asset_name: "",
		make: "",
		model: "",
		serial_no: "",
		qty: "1",
		condition: "Running",
		remark: "",
		asset_value: "",
		thumbnail: null,
		proofPhotos: [],
	})
	showAdd.value = true
}

function closeAddNew() {
	if (isAdding.value) return
	revokeAddPreviews()
	showAdd.value = false
}

function onNewThumbnail(event) {
	const [file] = event.target.files ?? []
	event.target.value = ""
	if (!file) return
	revokeBlobUrl(addForm.thumbnail?.preview)
	addForm.thumbnail = {
		file,
		preview: globalThis.URL?.createObjectURL ? URL.createObjectURL(file) : "",
	}
}

function removeNewThumbnail() {
	revokeBlobUrl(addForm.thumbnail?.preview)
	addForm.thumbnail = null
}

function onNewPhoto(event) {
	const files = Array.from(event.target.files ?? [])
	event.target.value = ""
	for (const file of files) {
		addForm.proofPhotos.push({
			id: ++newProofUid,
			file,
			preview: globalThis.URL?.createObjectURL ? URL.createObjectURL(file) : "",
		})
	}
}

function removeNewProofPhoto(id) {
	const idx = addForm.proofPhotos.findIndex((item) => item.id === id)
	if (idx === -1) return
	const [removed] = addForm.proofPhotos.splice(idx, 1)
	revokeBlobUrl(removed?.preview)
}

async function submitNewAsset() {
	if (!canAddNew.value || isAdding.value) return
	isAdding.value = true
	addError.value = ""
	addSavingStep.value = "Creating asset…"
	let createdRow = null
	try {
		const hasProofs = addForm.proofPhotos.length > 0
		const primaryFile = hasProofs ? addForm.proofPhotos[0].file : addForm.thumbnail.file
		const row = await addNewFixedAsset({
			name: name.value,
			location: location.value,
			asset_type: addForm.asset_type,
			asset_name: addForm.asset_name.trim(),
			file: primaryFile,
			make: addForm.make.trim(),
			model: addForm.model.trim(),
			serial_no: addForm.serial_no.trim(),
			qty: Number(addForm.qty) || 1,
			condition: addForm.condition,
			remark: addForm.remark.trim(),
			asset_value: isManager.value && addForm.asset_value !== "" ? Number(addForm.asset_value) : undefined,
		})
		createdRow = row
		if (addForm.thumbnail?.file && hasProofs) {
			addSavingStep.value = "Uploading thumbnail…"
			await uploadFixedAssetImage(row.asset || row.asset_code, addForm.thumbnail.file)
		} else if (addForm.thumbnail?.file) {
			// Only a thumbnail was given: the server saved it as the proof, so move it to the asset.
			addSavingStep.value = "Setting thumbnail…"
			await setAssetThumbnailFromPhoto(name.value, row.item, { file: row.photos[0].file })
		}
		const extraProofs = addForm.proofPhotos.slice(1)
		if (extraProofs.length) {
			addSavingStep.value = "Uploading proof photos…"
			for (const entry of extraProofs) {
				await addAssetPhoto(name.value, row.item, entry.file)
			}
		}
		toast.success("New asset added", `${row.asset_code} saved and marked Found`)
		revokeAddPreviews()
		showAdd.value = false
		await reload()
	} catch (err) {
		if (createdRow) {
			await reload()
			addError.value = `${createdRow.asset_code} was created, but photo upload failed: ${err?.message || "Please upload remaining photos from the asset card."}`
		} else {
			addError.value = err?.message || "Failed to add asset"
		}
	} finally {
		isAdding.value = false
		addSavingStep.value = ""
	}
}

function back() {
	router.push({ name: "asset-verifications-detail", params: { name: name.value }, query: { tab: "fixed-assets" } })
}

watch(search, () => {
	clearTimeout(searchTimer)
	searchTimer = setTimeout(reload, SEARCH_DELAY)
})
watch(
	key,
	(value) => {
		activeTab.value = TAB_NOT_PROCESSED
		statusFilter.value = FILTER_ALL
		selectedItemId.value = null
		transferAsset.value = null
		load(value)
	},
	{ immediate: true },
)
onBeforeUnmount(() => {
	clearTimeout(searchTimer)
	revokeAddPreviews()
})

useAssetVerificationUpdates(reload, (payload) => payload.name === name.value && (!payload.location || payload.location === location.value))
useDoctypeUpdates(ASSET_VERIFICATION, reload, { name: () => name.value })
</script>

<template>
	<section class="relative flex h-full min-h-0 flex-col overflow-hidden bg-canvas" data-fixed-asset-location-page>
		<header class="shrink-0 border-b border-outline-gray-1 bg-surface-cards px-3 py-2.5 shadow-sm md:px-5">
			<div class="mx-auto flex max-w-6xl items-start gap-2">
				<Button variant="ghost" class="!px-2" aria-label="Back to the verification" data-fixed-asset-back @click="back"><Icon name="arrowLeft" :size="18" /></Button>
				<div class="min-w-0 flex-1">
					<h1 class="truncate text-base leading-tight font-semibold text-ink-gray-9" data-fixed-asset-location-name>{{ location }}</h1>
					<p class="truncate text-xs text-ink-gray-5">{{ verification?.title || "Asset Verification" }}<template v-if="counts"> · {{ counts.total - counts.pending }}/{{ counts.total }} checked</template></p>
				</div>
				<Button v-if="isOpen && location !== 'In Transit'" variant="solid" size="sm" class="shrink-0" data-fixed-asset-add-new @click="openAddNew">
					<Icon name="plus" :size="14" />Add Asset
				</Button>
				<IndicatorPill v-if="verification" class="mt-1 shrink-0" :label="verification.status" :color="getStatusColor(ASSET_VERIFICATION, verification.status)" data-fixed-asset-verification-status />
			</div>

			<div class="mx-auto mt-2.5 flex max-w-6xl flex-col gap-2 md:flex-row md:items-center md:gap-3">
				<div class="min-w-0 flex-1">
					<Input v-model="search" icon="search" placeholder="Search asset code, name or serial no" type="search" aria-label="Search assets" data-fixed-asset-search />
				</div>
				<div class="grid shrink-0 grid-cols-2 gap-1 rounded-md bg-surface-gray-2 p-1 md:w-80" role="tablist" aria-label="Verification status tabs" data-fixed-asset-tabs>
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === TAB_NOT_PROCESSED"
						:class="activeTab === TAB_NOT_PROCESSED ? 'bg-surface-cards text-ink-gray-9 shadow-sm' : 'text-ink-gray-6 hover:text-ink-gray-8'"
						class="flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2.5 py-1 text-[13px] font-semibold transition-colors"
						data-fixed-asset-tab="not_processed"
						@click="selectTab(TAB_NOT_PROCESSED)"
					>
						<span class="truncate">Not Processed</span>
						<span
							class="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] leading-none font-semibold tabular-nums"
							:class="activeTab === TAB_NOT_PROCESSED ? 'bg-accent-soft text-accent' : 'bg-surface-gray-3 text-ink-gray-7'"
							data-fixed-asset-tab-count="not_processed"
						>
							{{ notProcessedAssets.length }}
						</span>
					</button>
					<button
						type="button"
						role="tab"
						:aria-selected="activeTab === TAB_PROCESSED"
						:class="activeTab === TAB_PROCESSED ? 'bg-surface-cards text-ink-gray-9 shadow-sm' : 'text-ink-gray-6 hover:text-ink-gray-8'"
						class="flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2.5 py-1 text-[13px] font-semibold transition-colors"
						data-fixed-asset-tab="processed"
						@click="selectTab(TAB_PROCESSED)"
					>
						<span class="truncate">Processed</span>
						<span
							class="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] leading-none font-semibold tabular-nums"
							:class="activeTab === TAB_PROCESSED ? 'bg-accent-soft text-accent' : 'bg-surface-gray-3 text-ink-gray-7'"
							data-fixed-asset-tab-count="processed"
						>
							{{ processedAssets.length }}
						</span>
					</button>
				</div>
			</div>

			<div
				v-if="activeTab === TAB_PROCESSED"
				class="mx-auto mt-2 flex max-w-6xl items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
				role="group"
				aria-label="Filter processed assets by status"
				data-fixed-asset-status-filters
			>
				<button
					v-for="pill in statusFilters"
					:key="pill.value"
					type="button"
					:aria-pressed="statusFilter === pill.value"
					:class="
						statusFilter === pill.value
							? STATUS_PILL_ACTIVE[pill.color] ?? STATUS_PILL_ACTIVE.gray
							: 'border-outline-gray-2 bg-surface-cards text-ink-gray-7 hover:bg-surface-gray-1'
					"
					class="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors"
					:data-fixed-asset-status-filter="pill.value"
					@click="selectStatusFilter(pill.value)"
				>
					<span>{{ pill.label }}</span>
					<span class="text-[11px] font-semibold tabular-nums opacity-80" :data-fixed-asset-status-count="pill.value">{{ pill.count }}</span>
				</button>
			</div>
		</header>

		<main ref="scrollerRef" class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 md:px-5 md:py-4">
			<div class="mx-auto flex max-w-6xl flex-col gap-3">
				<div v-if="isLoading" class="grid animate-pulse grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-3 xl:grid-cols-3" aria-busy="true">
					<div class="h-32 rounded-lg bg-surface-gray-2" />
					<div class="h-32 rounded-lg bg-surface-gray-2" />
					<div class="hidden h-32 rounded-lg bg-surface-gray-2 md:block" />
				</div>
				<div v-else-if="error && !data" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
					<p class="font-medium">Something went wrong</p>
					<p>{{ error }}</p>
				</div>
				<template v-else-if="data">
					<p v-if="!isOpen" class="flex items-center gap-1.5 rounded-md bg-surface-gray-1 px-3 py-2 text-sm text-ink-gray-7" data-fixed-asset-readonly>
						<Icon name="lock" :size="14" />This verification is closed.
					</p>
					<div
						v-if="visibleAssets.length"
						class="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-3 xl:grid-cols-3"
						data-fixed-asset-grid
					>
						<FixedAssetCard
							v-for="asset in visibleAssets"
							:key="asset.item"
							:asset="asset"
							:is-saving="saving.has(asset.item) || clearing.has(asset.item)"
							@open="openAssetDialog"
							@view-photo="(photo) => (viewingPhoto = photo)"
						/>
					</div>
					<div v-else class="flex flex-col items-center gap-2 py-10 text-center" data-fixed-asset-empty>
						<p class="text-sm text-ink-gray-6">{{ emptyMessage }}</p>
						<Button
							v-if="activeTab === TAB_NOT_PROCESSED && processedAssets.length"
							variant="outline"
							size="sm"
							data-fixed-asset-empty-action
							@click="selectTab(TAB_PROCESSED)"
						>
							View Processed ({{ processedAssets.length }})
						</Button>
						<Button
							v-else-if="activeTab === TAB_PROCESSED && statusFilter !== FILTER_ALL && processedAssets.length"
							variant="outline"
							size="sm"
							data-fixed-asset-empty-action
							@click="selectStatusFilter(FILTER_ALL)"
						>
							Show All Processed ({{ processedAssets.length }})
						</Button>
						<Button
							v-else-if="activeTab === TAB_PROCESSED && hasSearch && notProcessedAssets.length"
							variant="outline"
							size="sm"
							data-fixed-asset-empty-action
							@click="selectTab(TAB_NOT_PROCESSED)"
						>
							View Not Processed ({{ notProcessedAssets.length }})
						</Button>
					</div>
				</template>
			</div>
		</main>
	</section>

	<FixedAssetVerifyDialog
		:open="Boolean(selectedAsset)"
		:asset="selectedAsset"
		:location="location"
		:readonly="!isOpen"
		:is-saving="Boolean(selectedAsset && saving.has(selectedAsset.item))"
		:is-clearing="Boolean(selectedAsset && clearing.has(selectedAsset.item))"
		:is-uploading="Boolean(selectedAsset && uploading.has(selectedAsset.item))"
		:is-uploading-image="Boolean(selectedAsset && uploadingImage.has(selectedAsset.item))"
		@update:open="(v) => !v && (selectedItemId = null)"
		@save="(values) => save(selectedAsset, values)"
		@clear="clearVerification(selectedAsset)"
		@transfer="openTransfer(selectedAsset)"
		@add-photos="(files) => addPhotos(selectedAsset, files)"
		@delete-photo="(photo) => deletePhoto(selectedAsset, photo)"
		@set-main-photo="(photo) => setMainPhoto(selectedAsset, photo)"
		@upload-image="(file) => uploadThumbnail(selectedAsset, file)"
		@delete-image="deleteThumbnail(selectedAsset)"
		@view-photo="(photo) => (viewingPhoto = photo)"
		@comments-changed="reload"
	/>

	<FixedAssetTransferDialog
		:open="Boolean(transferAsset)"
		:asset="transferAsset"
		:location="location"
		@update:open="(v) => !v && (transferAsset = null)"
		@created="onTransferCreated"
	/>

	<Dialog :open="showAdd" title="Add New Asset" icon="plus" size="md" @update:open="(v) => !v && closeAddNew()">
		<form class="flex flex-col gap-3" data-add-new-asset-form @submit.prevent="submitNewAsset">
			<p class="text-xs text-ink-gray-6">Location: <b>{{ location }}</b> · Asset code is auto-generated on the server.</p>
			<LinkInput
				v-model="addForm.asset_type"
				doctype="EYP Asset Type"
				query-key="active"
				label="Asset Type"
				placeholder="Search asset type"
				required
				data-new-asset-type
			/>
			<Input v-model="addForm.asset_name" label="Asset Name" placeholder="e.g. Overlock Sewing Machine" required data-new-asset-name />
			<div class="grid grid-cols-2 gap-2">
				<Input v-model="addForm.make" label="Make" data-new-asset-make />
				<Input v-model="addForm.model" label="Model" data-new-asset-model />
				<Input v-model="addForm.serial_no" label="Serial No" data-new-asset-serial />
				<Input v-model="addForm.qty" label="Qty" type="number" min="1" step="1" data-new-asset-qty />
			</div>
			<div class="grid grid-cols-2 gap-2">
				<Select v-model="addForm.condition" label="Condition" :options="ASSET_CONDITIONS" data-new-asset-condition />
				<Input v-if="isManager" v-model="addForm.asset_value" label="Asset Value" type="number" min="0" data-new-asset-value />
			</div>
			<Input v-model="addForm.remark" label="Remark" data-new-asset-remark />

			<!-- Item Thumbnail (saved as EYP Fixed Asset.image) -->
			<div class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 bg-surface-white p-3">
				<div class="flex items-center gap-3">
					<div
						class="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-md border border-outline-gray-2 bg-surface-gray-1"
						data-new-asset-thumb-preview
					>
						<img v-if="addForm.thumbnail?.preview" :src="addForm.thumbnail.preview" alt="Item thumbnail preview" class="size-full object-cover" />
						<Icon v-else name="package" :size="20" class="text-ink-gray-4" />
					</div>
					<div class="min-w-0 flex-1">
						<span class="text-xs font-semibold text-ink-gray-8">Item Thumbnail</span>
						<p class="text-[11px] text-ink-gray-5">Main picture shown in Asset Register & tiles.</p>
						<p v-if="addForm.thumbnail" class="truncate text-[11px] font-medium text-ink-green-3" data-new-asset-thumb-name>
							{{ addForm.thumbnail.file.name }}
						</p>
					</div>
				</div>
				<input ref="newThumbCameraRef" type="file" accept="image/*" capture="environment" class="hidden" data-new-asset-thumb-camera-input @change="onNewThumbnail" />
				<input ref="newThumbGalleryRef" type="file" accept="image/*" class="hidden" data-new-asset-thumb-gallery-input @change="onNewThumbnail" />
				<div class="flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-2.5 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2"
						data-new-asset-thumb-camera
						@click="newThumbCameraRef?.click()"
					>
						<Icon name="camera" :size="13" />Camera
					</button>
					<button
						type="button"
						class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-2.5 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2"
						data-new-asset-thumb-gallery
						@click="newThumbGalleryRef?.click()"
					>
						<Icon name="image" :size="13" />Gallery
					</button>
					<Button
						v-if="addForm.thumbnail"
						type="button"
						variant="ghost"
						size="sm"
						class="text-ink-red-4"
						data-new-asset-thumb-remove
						@click="removeNewThumbnail"
					>
						<Icon name="trash" :size="13" />Remove
					</Button>
				</div>
			</div>

			<!-- Verification Proof Photos (saved on EYP Asset Verification Item) -->
			<div class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 bg-surface-white p-3">
				<div>
					<span class="text-xs font-semibold text-ink-gray-8">Verification Proof Photos <span v-if="!addForm.thumbnail" class="text-ink-red-3">*</span></span>
					<p class="text-[11px] text-ink-gray-5">Attach one or more verification proof photos (at least one photo is required).</p>
				</div>
				<input ref="newPhotoCameraRef" type="file" accept="image/*" capture="environment" class="hidden" data-new-asset-photo @change="onNewPhoto" />
				<input ref="newPhotoGalleryRef" type="file" accept="image/*" multiple class="hidden" data-new-asset-photo-gallery-input @change="onNewPhoto" />
				<div class="flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-2.5 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2"
						data-new-asset-photo-camera
						@click="newPhotoCameraRef?.click()"
					>
						<Icon name="camera" :size="13" />Take photo
					</button>
					<button
						type="button"
						class="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-2.5 text-xs font-semibold text-ink-gray-8 hover:bg-surface-gray-2"
						data-new-asset-photo-gallery
						@click="newPhotoGalleryRef?.click()"
					>
						<Icon name="image" :size="13" />Choose from gallery
					</button>
				</div>
				<div v-if="addForm.proofPhotos.length" class="flex flex-wrap gap-2" data-new-asset-proof-list>
					<div
						v-for="entry in addForm.proofPhotos"
						:key="entry.id"
						class="relative flex items-center gap-1.5 rounded-md border border-outline-gray-2 bg-surface-gray-1 p-1 pr-2"
						:data-new-asset-proof-preview="entry.file.name"
					>
						<img v-if="entry.preview" :src="entry.preview" :alt="entry.file.name" class="size-10 rounded object-cover" />
						<Icon v-else name="image" :size="16" class="ml-1 text-ink-gray-4" />
						<span class="max-w-28 truncate text-[11px] text-ink-gray-7" data-new-asset-photo-name>{{ entry.file.name }}</span>
						<button
							type="button"
							class="grid size-5 cursor-pointer place-items-center rounded-full text-ink-gray-5 hover:bg-surface-red-1 hover:text-ink-red-4"
							:aria-label="`Remove ${entry.file.name}`"
							:data-new-asset-proof-remove="entry.file.name"
							@click="removeNewProofPhoto(entry.id)"
						>
							<Icon name="x" :size="12" />
						</button>
					</div>
				</div>
			</div>

			<p v-if="addError" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-new-asset-error>{{ addError }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isAdding" @click="closeAddNew">Cancel</Button>
			<Button variant="solid" :disabled="!canAddNew" :loading="isAdding" data-new-asset-submit @click="submitNewAsset">
				{{ addSavingStep || "Add & Mark Found" }}
			</Button>
		</template>
	</Dialog>

	<AssetPhotoDialog :photo="viewingPhoto" @close="viewingPhoto = null" />
</template>
