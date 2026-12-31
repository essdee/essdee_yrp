<script setup>
import { computed, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { closeAssetVerification, getAssetVerification } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { formatDate } from "@/components/list/format"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { getStatusColor } from "@/config/status"
import { can } from "@/permissions"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useToastStore } from "@/stores/toast"
import { ASSET_VERIFICATION as DOCTYPE, useAssetVerificationUpdates } from "./fixed-assets"

/** Audit > Fixed Assets detail: the verification's title, date and status and each location's counts (total,
 * found, not found, moved, pending); a location opens its page. The Accounts Manager closes it; Report opens the
 * office report. */
const COUNTS = [
	["found", "Found"],
	["not_found", "Not found"],
	["moved", "Moved"],
	["damaged_scrap", "Damaged"],
	["pending", "Pending"],
]
const emit = defineEmits(["changed"])
const router = useRouter()
const toast = useToastStore()
const { name, isOpen, close } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getAssetVerification, "Failed to load the verification")
const isConfirming = ref(false)
const isBusy = ref(false)
const isVerificationOpen = computed(() => data.value?.status === "Open")
const canClose = computed(() => isVerificationOpen.value && can("components.fixedAssets.create"))
const totals = computed(() =>
	Object.fromEntries(["total", ...COUNTS.map(([key]) => key)].map((key) => [key, (data.value?.locations ?? []).reduce((sum, row) => sum + (row[key] ?? 0), 0)])),
)

watch(name, (value) => value && load(value), { immediate: true })

const refresh = () => {
	if (isOpen.value && name.value && data.value) load(name.value, { refresh: true })
}
/** A close elsewhere (Frappe's doc_update) or a result saved on any location re-reads the counts. */
useDoctypeUpdates(DOCTYPE, refresh, { name: () => name.value })
useAssetVerificationUpdates(refresh, (payload) => payload.name === name.value)

function openLocation(location) {
	router.push({ name: "fixed-asset-location", params: { name: name.value, location } })
}

function openReport() {
	router.push({ name: "fixed-asset-report", params: { name: name.value } })
}

async function confirmClose() {
	isBusy.value = true
	try {
		data.value = await closeAssetVerification(name.value)
		isConfirming.value = false
		toast.show({ title: "Verification closed", tone: "success" })
		emit("changed")
	} catch {
		// the call has shown its toast
	} finally {
		isBusy.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data ? `Asset Verification · ${data.title}` : 'Asset Verification'" icon="shieldCheck" size="lg">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[64px] rounded-lg bg-surface-gray-2" />
			<div class="h-[160px] rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-asset-verification-detail>
			<div class="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-outline-gray-2 bg-outline-gray-2">
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Title</p>
					<p class="mt-0.5 truncate text-sm font-semibold text-ink-gray-9" data-asset-verification-title>{{ data.title }}</p>
				</div>
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Date</p>
					<p class="mt-0.5 text-sm font-semibold whitespace-nowrap text-ink-gray-9 tabular-nums">{{ formatDate(data.verification_date) }}</p>
				</div>
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Status</p>
					<IndicatorPill class="mt-1" :label="data.status" :color="getStatusColor(DOCTYPE, data.status)" data-asset-verification-status />
				</div>
			</div>

			<div class="grid grid-cols-2 gap-2 sm:grid-cols-6" data-asset-verification-totals>
				<div v-for="[key, label] in [['total', 'Assets'], ...COUNTS]" :key="key" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-2.5" :data-asset-verification-total="key">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">{{ label }}</p>
					<p class="text-lg font-semibold text-ink-gray-9 tabular-nums">{{ totals[key] }}</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<Button variant="outline" data-asset-verification-report @click="openReport"><Icon name="fileText" :size="14" />Report</Button>
				<Button v-if="canClose" variant="outline" :disabled="isBusy" data-asset-verification-close @click="isConfirming = true"><Icon name="lock" :size="14" />Close Verification</Button>
			</div>

			<section class="flex flex-col gap-2" data-asset-verification-locations>
				<h3 class="text-base font-semibold text-ink-gray-9">Locations</h3>
				<p v-if="!data.locations.length" class="text-sm text-ink-gray-5">No assets in this verification</p>
				<ul class="flex flex-col gap-2">
					<li
						v-for="row in data.locations"
						:key="row.location"
						class="flex cursor-pointer flex-col gap-1.5 rounded-lg border border-outline-gray-2 bg-surface-white p-3 hover:border-outline-gray-4 active:bg-surface-gray-1"
						role="button"
						tabindex="0"
						:data-asset-verification-location="row.location"
						@click="openLocation(row.location)"
						@keydown.enter="openLocation(row.location)"
					>
						<div class="flex items-center gap-2">
							<Icon name="mapPin" :size="16" class="shrink-0 text-ink-gray-5" />
							<p class="min-w-0 flex-1 truncate text-sm font-semibold text-ink-gray-9">{{ row.location }}</p>
							<span class="shrink-0 text-xs text-ink-gray-6 tabular-nums" data-location-progress>{{ row.total - row.pending }}/{{ row.total }} checked</span>
							<Icon name="chevronRight" :size="18" class="shrink-0 text-ink-gray-5" />
						</div>
						<p class="flex flex-wrap gap-x-3 gap-y-0.5 pl-6 text-xs text-ink-gray-6 tabular-nums">
							<span v-for="[key, label] in COUNTS" :key="key" :data-location-count="key">{{ label }} {{ row[key] }}</span>
						</p>
					</li>
				</ul>
			</section>
		</div>
		<template #actions>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>
	<Dialog :open="isConfirming" title="Close Verification" size="sm" @update:open="(value) => !value && (isConfirming = false)">
		<p class="text-sm text-ink-gray-7">Close this verification? No more results can be recorded.</p>
		<template #actions>
			<Button variant="outline" :disabled="isBusy" @click="isConfirming = false">Cancel</Button>
			<Button variant="solid" :loading="isBusy" data-asset-verification-confirm @click="confirmClose">Close Verification</Button>
		</template>
	</Dialog>
</template>
