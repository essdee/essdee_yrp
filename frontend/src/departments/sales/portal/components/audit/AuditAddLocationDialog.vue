<script setup>
import { computed, ref } from "vue"
import { addLocation, getCompanyLocations } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { LOCATION_FIELDS, matches } from "./audit"

/** Inventory audit > Add location: pick one company location not yet in the audit; Add returns the audit. */
const props = defineProps({
	audit: { type: String, required: true },
	/** Suppliers already in the audit. */
	exclude: { type: Array, default: () => [] },
})
const emit = defineEmits(["close", "saved"])
const locations = ref([])
const selected = ref("")
const search = ref("")
const isLoading = ref(true)
const isSaving = ref(false)
const open = computed({ get: () => true, set: (value) => !value && emit("close") })
const available = computed(() => {
	const taken = new Set(props.exclude)
	return locations.value.filter((location) => !taken.has(location.name))
})
const visible = computed(() => available.value.filter((location) => matches(location, search.value, LOCATION_FIELDS)))

async function load() {
	try {
		locations.value = await getCompanyLocations()
	} catch {
		// the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

async function save() {
	if (!selected.value) return
	isSaving.value = true
	try {
		emit("saved", await addLocation(props.audit, selected.value))
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}

load()
</script>

<template>
	<Dialog v-model:open="open" title="Add Location" icon="mapPin" size="form">
		<div class="flex flex-col gap-3" data-audit-add-location>
			<Input v-model="search" icon="search" dense placeholder="Search locations…" aria-label="Search locations" data-audit-add-location-search />
			<p v-if="isLoading" class="flex items-center justify-center gap-2 py-8 text-sm text-ink-gray-5"><Spinner :size="16" />Loading locations…</p>
			<p v-else-if="!visible.length" class="py-8 text-center text-xs text-ink-gray-5" data-audit-add-location-empty>
				{{ available.length ? "No locations match the search" : "Every company location is already in this audit" }}
			</p>
			<ul v-else class="max-h-[50dvh] divide-y divide-outline-gray-1 overflow-y-auto rounded-md border border-outline-gray-2">
				<li v-for="location in visible" :key="location.name">
					<label class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-gray-1" :data-audit-add-location-option="location.name">
						<input v-model="selected" type="radio" name="audit-add-location" class="size-4 shrink-0 cursor-pointer accent-accent" :value="location.name" />
						<span class="min-w-0 flex-1 truncate text-sm text-ink-gray-8">{{ location.supplier_name || location.name }}</span>
					</label>
				</li>
			</ul>
		</div>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="emit('close')">Cancel</Button>
			<Button variant="solid" :disabled="!selected" :loading="isSaving" data-audit-add-location-save @click="save">Add</Button>
		</template>
	</Dialog>
</template>
