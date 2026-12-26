<script setup>
import { computed, ref, shallowRef, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import * as api from "@/api/packing-slips"
import CustomerName from "@/components/customer/CustomerName.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { statusColors } from "@/config/status"
import { can } from "@/permissions"
import { useToastStore } from "@/stores/toast"
import { MANIFEST_POLICY, getDispatchError, getManifestActions, getManifestForm } from "./manifest"

/** Fusion PickupManifestDialog: vehicle details, the slips with Remove, Dispatch and Cancel. */
const emit = defineEmits(["changed"])
const { name, isOpen } = useRouteDocument()
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const detail = shallowRef(null)
const form = ref(getManifestForm(null))
const removed = ref([])
const isLoading = ref(false)
const busy = ref(false)
const isCancelOpen = ref(false)
const cancelReason = ref("")
let generation = 0

const isDraft = computed(() => detail.value?.status === "Draft")
const canUpdate = computed(() => isDraft.value && can(`${MANIFEST_POLICY}.updateManifest`))
const actions = computed(() => getManifestActions(detail.value, can, removed.value.length))
const totalCartons = computed(() => (detail.value?.packing_slips ?? []).reduce((sum, row) => sum + (Number(row.total_carton) || 0), 0))

async function load() {
	const current = ++generation
	isLoading.value = true
	try {
		const data = await api.getPickupManifest(name.value)
		if (current !== generation) return
		detail.value = data
		form.value = getManifestForm(data)
		removed.value = []
	} catch (error) {
		if (current === generation) toast.error("Manifest Failed", error?.message || "Could not load pickup manifest")
	} finally {
		if (current === generation) isLoading.value = false
	}
}

async function run(request, [title, message], [failTitle, fallback]) {
	busy.value = true
	try {
		await request()
		toast.success(title, message)
		await load()
		emit("changed")
		return true
	} catch (error) {
		toast.error(failTitle, error?.message || fallback)
		return false
	} finally {
		busy.value = false
	}
}

function toggleRemoval(slip) {
	removed.value = removed.value.includes(slip) ? removed.value.filter((value) => value !== slip) : [...removed.value, slip]
}

function saveRemovals() {
	if (!removed.value.length) return
	run(
		() => api.removePackingSlipsFromManifest(name.value, removed.value),
		["Manifest Updated", "Packing slips removed from the manifest"],
		["Update Failed", "Could not update manifest"],
	)
}

function dispatchManifest() {
	const invalid = getDispatchError(form.value)
	if (invalid) return toast.warn(...invalid)
	run(
		() => api.dispatchPickupManifest(name.value, { ...form.value }),
		["Manifest Dispatched", `${name.value} dispatched`],
		["Dispatch Failed", "Could not dispatch manifest"],
	)
}

async function cancelManifest() {
	const reason = cancelReason.value.trim()
	if (!reason) return toast.warn("Required", "Enter a cancellation reason")
	const done = await run(
		() => api.cancelPickupManifest(name.value, reason),
		["Manifest Cancelled", `${name.value} cancelled`],
		["Cancel Failed", "Could not cancel manifest"],
	)
	if (done) isCancelOpen.value = false
}

function openPackingSlip(slip) {
	router.push({ name: "packing-slips-detail", params: { name: slip }, query: route.query })
}

watch(
	name,
	(value) => {
		detail.value = null
		cancelReason.value = ""
		if (value) load()
	},
	{ immediate: true },
)
</script>

<template>
	<Dialog v-model:open="isOpen" :title="`Pickup Manifest ${name}`" icon="truck" size="xl">
		<p v-if="isLoading && !detail" class="py-10 text-center text-sm text-ink-gray-5" aria-busy="true">Loading pickup manifest...</p>
		<div v-else-if="detail" class="flex flex-col gap-4" data-pickup-manifest>
			<div class="flex items-center justify-between">
				<IndicatorPill :label="detail.status" :color="statusColors['EYP Pickup Manifest'][detail.status]" />
				<span class="text-xs text-ink-gray-5">{{ detail.packing_slips.length }} slips · {{ totalCartons }} cartons</span>
			</div>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-manifest-form>
				<Input v-model="form.vehicle_no" label="Vehicle Number" :disabled="!isDraft" />
				<Input v-model="form.warehouse_dispatched_date" type="date" label="Warehouse Dispatch Date" :disabled="!isDraft" />
				<Input v-model="form.driver_name" label="Driver Name" :disabled="!isDraft" />
				<Input v-model="form.driver_contact" label="Driver Contact" :disabled="!isDraft" />
				<Input v-model="form.vehicle_intime" type="datetime-local" label="Vehicle In-Time" :disabled="!isDraft" />
				<Input v-model="form.vehicle_outtime" type="datetime-local" label="Vehicle Out-Time" :disabled="!isDraft" />
			</div>
			<div class="overflow-x-auto rounded-md border border-outline-gray-2">
				<table class="w-full min-w-[560px] text-xs" data-manifest-slips>
					<thead class="bg-surface-gray-1 text-ink-gray-5">
						<tr>
							<th class="px-3 py-2 text-left">Packing Slip</th>
							<th class="px-3 py-2 text-left">Customer</th>
							<th class="px-3 py-2 text-left">Transport</th>
							<th class="px-3 py-2 text-right">Cartons</th>
							<th v-if="canUpdate" class="px-3 py-2 text-center">Remove</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in detail.packing_slips" :key="row.packing_slip" class="border-t border-outline-gray-1">
							<td class="px-3 py-2">
								<button type="button" class="font-semibold text-ink-blue-3 hover:underline" @click="openPackingSlip(row.packing_slip)">{{ row.packing_slip }}</button>
							</td>
							<td class="px-3 py-2">
								<CustomerName v-if="row.customer" :customer="row.customer" :label="row.customer_name" />
								<span v-else>-</span>
							</td>
							<td class="px-3 py-2">{{ row.transport || "-" }}</td>
							<td class="px-3 py-2 text-right tabular-nums">{{ row.total_carton || 0 }}</td>
							<td v-if="canUpdate" class="px-3 py-2 text-center">
								<input
									type="checkbox"
									class="size-4 accent-(--surface-gray-7)"
									:aria-label="`Remove ${row.packing_slip}`"
									:checked="removed.includes(row.packing_slip)"
									@change="toggleRemoval(row.packing_slip)"
								/>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
			<Textarea v-model="form.remarks" label="Remarks" rows="3" :disabled="!isDraft" />
			<p v-if="detail.cancel_reason" class="rounded-md bg-surface-red-1 px-3 py-2 text-xs text-ink-red-4" data-manifest-cancel-reason>
				Cancel reason: {{ detail.cancel_reason }}
			</p>
		</div>
		<template #footer>
			<Button v-if="actions.includes('update')" variant="outline" :loading="busy" @click="saveRemovals">Update Packing Slips</Button>
			<Button v-if="actions.includes('dispatch')" variant="solid" :loading="busy" data-manifest-dispatch @click="dispatchManifest">Dispatch</Button>
			<Button v-if="actions.includes('cancel')" variant="danger-outline" @click="isCancelOpen = true">Cancel</Button>
			<Button variant="outline" @click="isOpen = false">Close</Button>
		</template>
	</Dialog>

	<Dialog v-model:open="isCancelOpen" title="Cancel Pickup Manifest" size="form">
		<Textarea v-model="cancelReason" label="Cancellation Reason" rows="4" />
		<template #footer>
			<Button variant="outline" @click="isCancelOpen = false">Close</Button>
			<Button variant="danger" :loading="busy" @click="cancelManifest">Cancel Manifest</Button>
		</template>
	</Dialog>
</template>
