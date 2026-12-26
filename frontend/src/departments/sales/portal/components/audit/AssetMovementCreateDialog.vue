<script setup>
import { computed, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { createAssetMovement, searchTransferableAssets } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { ASSET_MOVEMENT_PURPOSES } from "./fixed-assets"

/** Audit > Asset Transfers > New DC: raise a multi-item Transfer DC (moves to In Transit until GRN) or Outward Disposal DC.
 * Partial qty on bulk assets auto-splits on the server (`<CODE>-S1`). */
const emit = defineEmits(["changed"])
const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const form = reactive({
	purpose: "Internal Transfer",
	source_location: "",
	target_location: "",
	receiver_name: "",
	reason: "",
	remarks: "",
})
const searchTxt = ref("")
const availableAssets = ref([])
const loadingAssets = ref(false)
/** Selected items: `[{ asset, asset_code, asset_name, max_qty, qty }]`. */
const selected = ref([])
const isSaving = ref(false)
const error = ref("")

const open = computed({ get: () => true, set: (v) => !v && close() })
const isInternal = computed(() => form.purpose === "Internal Transfer")
const targetLocationFilters = computed(() =>
	form.source_location ? { name: ["!=", form.source_location] } : null,
)
const selectedSet = computed(() => new Set(selected.value.map((r) => r.asset)))
const isValid = computed(
	() =>
		Boolean(form.source_location) &&
		Boolean(form.reason.trim()) &&
		selected.value.length > 0 &&
		selected.value.every((r) => {
			const n = Number(r.qty)
			return Number.isInteger(n) && n >= 1 && n <= r.max_qty
		}),
)

function close() {
	router.replace({ name: "audit", query: { ...route.query, tab: "asset-transfers" } })
}

async function loadAvailable() {
	if (!form.source_location) {
		availableAssets.value = []
		return
	}
	loadingAssets.value = true
	try {
		availableAssets.value = await searchTransferableAssets(form.source_location, searchTxt.value)
	} catch {
		availableAssets.value = []
	} finally {
		loadingAssets.value = false
	}
}

watch(
	() => form.source_location,
	() => {
		selected.value = []
		if (form.target_location === form.source_location) form.target_location = ""
		loadAvailable()
	},
)

watch(
	() => form.purpose,
	(val) => {
		if (val === "Outward Disposal") form.target_location = ""
	},
)

function addAsset(asset) {
	if (selectedSet.value.has(asset.name)) return
	selected.value.push({
		asset: asset.name,
		asset_code: asset.asset_code,
		asset_name: asset.asset_name || asset.asset_code,
		max_qty: asset.qty || 1,
		qty: asset.qty || 1,
	})
}

function removeAsset(assetName) {
	selected.value = selected.value.filter((r) => r.asset !== assetName)
}

async function submit() {
	if (!isValid.value || isSaving.value) return
	isSaving.value = true
	error.value = ""
	try {
		const created = await createAssetMovement({
			purpose: form.purpose,
			source_location: form.source_location,
			target_location: isInternal.value ? form.target_location : undefined,
			receiver_name: form.receiver_name.trim(),
			reason: form.reason.trim(),
			remarks: form.remarks.trim(),
			items: selected.value.map((r) => ({ asset: r.asset, qty: Number(r.qty) || 1 })),
		})
		toast.success("DC created", `${created.name} (${created.status})`)
		emit("changed")
		router.replace({
			name: "asset-transfers-detail",
			params: { name: created.name },
			query: { tab: "asset-transfers" },
		})
	} catch (err) {
		error.value = err?.message || "Failed to create DC"
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="New Asset DC" icon="truck" size="lg">
		<form class="flex flex-col gap-3" data-asset-movement-create @submit.prevent="submit">
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<Select v-model="form.purpose" label="DC Type" :options="ASSET_MOVEMENT_PURPOSES" required data-dc-purpose />
				<LinkInput
					v-model="form.source_location"
					doctype="Location"
					query-key="asset_location"
					label="From Location"
					placeholder="Search source location"
					required
					data-dc-source
				/>
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<LinkInput
					v-if="isInternal"
					v-model="form.target_location"
					doctype="Location"
					query-key="asset_location"
					:filters="targetLocationFilters"
					label="To Location (optional until GRN)"
					placeholder="Search target location (or choose at GRN)"
					data-dc-target
				/>
				<Input v-model="form.receiver_name" :label="isInternal ? 'Receiver Name' : 'Buyer / External Party'" data-dc-receiver />
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<Input v-model="form.reason" label="Reason" placeholder="e.g. Line relocation, Sale, Scrap disposal" required data-dc-reason />
				<Textarea v-model="form.remarks" label="Remarks" rows="1" data-dc-remarks />
			</div>

			<p v-if="!isInternal" class="flex items-center gap-1.5 rounded-md border border-outline-amber-2 bg-surface-amber-1 px-3 py-2 text-xs text-ink-amber-4">
				<Icon name="warning" :size="14" class="shrink-0" />
				Outward Disposal DCs mark selected assets as Disposed immediately with no GRN.
			</p>

			<section v-if="form.source_location" class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 bg-surface-white p-3">
				<div class="flex items-center justify-between gap-2">
					<h3 class="text-sm font-semibold text-ink-gray-9">Select Assets at {{ form.source_location }}</h3>
					<div class="flex items-center gap-2">
						<Input v-model="searchTxt" placeholder="Filter code or name" type="search" data-dc-asset-search @keyup.enter.prevent="loadAvailable" />
						<Button type="button" variant="outline" @click="loadAvailable"><Icon name="search" :size="14" /></Button>
					</div>
				</div>
				<p v-if="loadingAssets" class="flex items-center gap-2 py-3 text-xs text-ink-gray-5"><Spinner :size="14" />Loading assets…</p>
				<p v-else-if="!availableAssets.length" class="py-2 text-xs text-ink-gray-5">No active assets found at this location.</p>
				<ul v-else class="max-h-44 divide-y divide-outline-gray-1 overflow-y-auto rounded-md border border-outline-gray-1">
					<li
						v-for="asset in availableAssets"
						:key="asset.name"
						class="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
						:data-dc-available-asset="asset.asset_code"
					>
						<div class="min-w-0 flex-1">
							<p class="font-semibold text-ink-gray-9">{{ asset.asset_code }}</p>
							<p class="truncate text-ink-gray-6">{{ asset.asset_name || "No name" }} · Qty {{ asset.qty || 1 }}</p>
						</div>
						<Button type="button" size="sm" variant="outline" :disabled="selectedSet.has(asset.name)" @click="addAsset(asset)">
							{{ selectedSet.has(asset.name) ? "Added" : "Add" }}
						</Button>
					</li>
				</ul>
			</section>

			<section v-if="selected.length" class="flex flex-col gap-2" data-dc-selected-list>
				<h3 class="text-sm font-semibold text-ink-gray-9">Assets on this DC ({{ selected.length }})</h3>
				<ul class="flex flex-col gap-2">
					<li
						v-for="row in selected"
						:key="row.asset"
						class="flex flex-wrap items-center gap-2 rounded-md border border-outline-gray-2 bg-surface-cards px-3 py-2 text-xs"
						:data-dc-selected-row="row.asset_code"
					>
						<div class="min-w-0 flex-1">
							<p class="font-semibold text-ink-gray-9">{{ row.asset_code }}</p>
							<p class="truncate text-ink-gray-6">{{ row.asset_name }}</p>
							<p v-if="Number(row.qty) > 0 && Number(row.qty) < row.max_qty" class="text-ink-blue-3" data-dc-autosplit-hint>
								Auto-split: {{ row.qty }} of {{ row.max_qty }} will split into a new child code on dispatch.
							</p>
						</div>
						<div v-if="row.max_qty > 1" class="w-24">
							<Input v-model="row.qty" type="number" min="1" :max="row.max_qty" step="1" label="Qty" data-dc-row-qty />
						</div>
						<Button type="button" variant="ghost" aria-label="Remove asset" @click="removeAsset(row.asset)">
							<Icon name="close" :size="14" />
						</Button>
					</li>
				</ul>
			</section>

			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-dc-error>
				{{ error }}
			</p>
		</form>

		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="close">Cancel</Button>
			<Button variant="solid" :disabled="!isValid" :loading="isSaving" data-dc-submit @click="submit">
				{{ isInternal ? "Create Transfer DC" : "Create Outward DC" }}
			</Button>
		</template>
	</Dialog>
</template>
