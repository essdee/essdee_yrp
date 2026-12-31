<script setup>
import { computed, reactive, ref } from "vue"
import { useRouter } from "vue-router"
import { createInventoryAudit, getCompanyLocations } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useToastStore } from "@/stores/toast"
import { LOCATION_FIELDS, MONTHS, getDefaultPeriod, matches } from "./audit"

/** Audit > Inventory > Create: month, year and the company locations to audit, as a dialog over the tab. */
const emit = defineEmits(["changed"])
const router = useRouter()
const toast = useToastStore()
const form = reactive(getDefaultPeriod())
const locations = ref([])
const selected = ref(new Set())
const search = ref("")
const isLoading = ref(true)
const isSaving = ref(false)
const error = ref("")
const open = computed({ get: () => true, set: (value) => !value && close() })

const visible = computed(() => locations.value.filter((location) => matches(location, search.value, LOCATION_FIELDS)))
const year = computed(() => Number(form.year))
const isValid = computed(() => Boolean(form.month) && Number.isInteger(year.value) && year.value > 0 && selected.value.size > 0)

/** Back to the Inventory tab (the Dashboard is the page's default tab). */
const INVENTORY_TAB = { tab: "inventory" }

function close() {
	router.replace({ name: "audit", query: INVENTORY_TAB })
}

function toggle(name, checked) {
	const next = new Set(selected.value)
	if (checked) next.add(name)
	else next.delete(name)
	selected.value = next
}

/** Select all / none act on the locations the search shows. */
function selectVisible(checked) {
	const next = new Set(selected.value)
	for (const location of visible.value) {
		if (checked) next.add(location.name)
		else next.delete(location.name)
	}
	selected.value = next
}

async function load() {
	try {
		locations.value = await getCompanyLocations()
	} catch {
		// the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

async function submit() {
	if (!isValid.value) return
	isSaving.value = true
	error.value = ""
	try {
		const suppliers = locations.value.map((location) => location.name).filter((name) => selected.value.has(name))
		const created = await createInventoryAudit({ month: form.month, year: year.value, suppliers })
		toast.success("Created", `Inventory audit for ${form.month} ${year.value} created`)
		emit("changed")
		router.replace({ name: "inventory-audits-detail", params: { name: created.name }, query: INVENTORY_TAB })
	} catch (createError) {
		error.value = createError?.message || "Failed to create the inventory audit"
	} finally {
		isSaving.value = false
	}
}

load()
</script>

<template>
	<Dialog v-model:open="open" title="Create Inventory Audit" icon="shieldCheck" size="form">
		<div class="flex flex-col gap-4" data-inventory-audit-create>
			<div class="grid grid-cols-2 gap-3">
				<Select v-model="form.month" label="Month" :options="MONTHS" placeholder="Select…" required data-audit-month />
				<Input v-model="form.year" label="Year" type="number" min="2000" max="2100" inputmode="numeric" required data-audit-year />
			</div>

			<section class="overflow-hidden rounded-md border border-outline-gray-2" data-audit-locations>
				<div class="flex flex-wrap items-center justify-between gap-2 border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2">
					<p class="text-xs font-semibold tracking-wide text-ink-gray-8 uppercase">
						Locations<span class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span>
					</p>
					<span class="text-xs text-ink-gray-6 tabular-nums" data-audit-selected-count>{{ selected.size }} of {{ locations.length }} selected</span>
				</div>
				<div class="flex flex-wrap items-center gap-2 border-b border-outline-gray-1 px-3 py-2">
					<div class="min-w-0 flex-1 basis-48">
						<Input v-model="search" icon="search" dense placeholder="Search locations…" aria-label="Search locations" data-audit-location-search />
					</div>
					<div class="flex gap-1">
						<Button variant="ghost" :disabled="!visible.length" data-audit-select-all @click="selectVisible(true)">Select all</Button>
						<Button variant="ghost" :disabled="!selected.size" data-audit-select-none @click="selectVisible(false)">Select none</Button>
					</div>
				</div>
				<p v-if="isLoading" class="flex items-center justify-center gap-2 py-8 text-sm text-ink-gray-5"><Spinner :size="16" />Loading locations…</p>
				<p v-else-if="!visible.length" class="px-3 py-8 text-center text-xs text-ink-gray-5">{{ locations.length ? "No locations match the search" : "No company locations found" }}</p>
				<ul v-else class="max-h-[40dvh] divide-y divide-outline-gray-1 overflow-y-auto">
					<li v-for="location in visible" :key="location.name">
						<label class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-gray-1" :data-audit-location="location.name">
							<input type="checkbox" class="checkbox" :checked="selected.has(location.name)" @change="toggle(location.name, $event.target.checked)" />
							<span class="min-w-0 flex-1 truncate text-sm text-ink-gray-8">{{ location.supplier_name || location.name }}</span>
						</label>
					</li>
				</ul>
			</section>

			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-audit-create-error>{{ error }}</p>
		</div>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="close">Cancel</Button>
			<Button variant="solid" :disabled="!isValid" :loading="isSaving" data-audit-create-submit @click="submit">Create</Button>
		</template>
	</Dialog>
</template>
