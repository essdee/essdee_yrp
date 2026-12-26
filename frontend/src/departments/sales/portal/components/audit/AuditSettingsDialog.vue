<script setup>
import { computed, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import {
	createAssetLocation,
	createAuditProcess,
	getAssetLocationDetails,
	getAssetTypes,
	getAuditLevels,
	getAuditProcesses,
	saveAssetLocationPrefix,
	saveAssetType,
	saveAuditLevel,
} from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useFixedAssetsStore } from "@/stores/fixed-assets"
import { useToastStore } from "@/stores/toast"
import AuditLevelQuestionsDialog from "./AuditLevelQuestionsDialog.vue"

/** Audit > Settings (the gear): Inventory holds the checklist levels L1, L2, … and their questions; Process the audit
 * processes a process audit is of (add one; the list shows each with its description and whether it is active). */
const TABS = [
	["inventory", "Inventory"],
	["process", "Process"],
	["fixed-assets", "Fixed Assets"],
]
const route = useRoute()
const router = useRouter()
const fixedAssetsStore = useFixedAssetsStore()
const toast = useToastStore()
const tab = ref("inventory")
const levels = ref([])
const isLoading = ref(true)
/** The level whose questions are open. */
const questionsOf = ref("")
/** The New / Edit level form, or null. */
const form = ref(null)
const formError = ref("")
const isSaving = ref(false)
const open = computed({ get: () => true, set: (value) => !value && close() })
const isFormValid = computed(() => Number(form.value?.level_no) > 0 && Boolean(form.value?.level_name?.trim()))

function close() {
	router.replace({ name: "audit", query: route.query })
}

async function load() {
	try {
		levels.value = await getAuditLevels()
	} catch {
		// the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

function newLevel() {
	const next = Math.max(0, ...levels.value.map((level) => Number(level.level_no) || 0)) + 1
	formError.value = ""
	form.value = reactive({ name: null, level_no: String(next), level_name: "", description: "", is_active: true })
}

function editLevel(level) {
	formError.value = ""
	form.value = reactive({ name: level.name, level_no: String(level.level_no), level_name: level.level_name ?? "", description: level.description ?? "", is_active: Boolean(level.is_active) })
}

async function saveLevel() {
	if (!isFormValid.value) return
	isSaving.value = true
	formError.value = ""
	const { name, level_no, level_name, description, is_active } = form.value
	try {
		const saved = await saveAuditLevel({ name, level_no: Number(level_no), level_name: level_name.trim(), description: description.trim(), is_active })
		toast.success("Saved", `Level L${saved?.level_no ?? level_no} saved`)
		form.value = null
		await load()
	} catch (saveError) {
		formError.value = saveError?.message || "Failed to save the level"
	} finally {
		isSaving.value = false
	}
}

const processes = ref([])
const isLoadingProcesses = ref(false)
/** The New Process form, or null. */
const processForm = ref(null)
const processError = ref("")
const isProcessValid = computed(() => Boolean(processForm.value?.process_name?.trim()))

async function loadProcesses() {
	isLoadingProcesses.value = true
	try {
		processes.value = await getAuditProcesses()
	} catch {
		// the call has shown its toast
	} finally {
		isLoadingProcesses.value = false
	}
}

function newProcess() {
	processError.value = ""
	processForm.value = reactive({ process_name: "", description: "" })
}

async function saveProcess() {
	if (!isProcessValid.value) return
	isSaving.value = true
	processError.value = ""
	const process_name = processForm.value.process_name.trim()
	try {
		await createAuditProcess({ process_name, description: processForm.value.description.trim() })
		toast.success("Saved", `Process ${process_name} added`)
		processForm.value = null
		await loadProcesses()
	} catch (saveError) {
		processError.value = saveError?.message || "Failed to save the process"
	} finally {
		isSaving.value = false
	}
}

const assetTypes = ref([])
const assetLocations = ref([])
const isLoadingAssets = ref(false)
const assetTypeForm = ref(null)
const assetTypeError = ref("")
const isAssetTypeValid = computed(() => Boolean(assetTypeForm.value?.type_name?.trim() && assetTypeForm.value?.code_prefix?.trim()))
const locPrefixForm = ref(null)
const locPrefixError = ref("")
const newLocForm = ref(null)
const newLocError = ref("")

async function loadAssetSettings() {
	isLoadingAssets.value = true
	try {
		const [types, locs] = await Promise.all([getAssetTypes(0), getAssetLocationDetails()])
		assetTypes.value = types
		assetLocations.value = locs
	} catch {
		// toast shown by API
	} finally {
		isLoadingAssets.value = false
	}
}

function newAssetType() {
	assetTypeError.value = ""
	assetTypeForm.value = reactive({ name: null, type_name: "", code_prefix: "", is_active: true })
}

function editAssetType(row) {
	assetTypeError.value = ""
	assetTypeForm.value = reactive({
		name: row.name,
		type_name: row.type_name ?? row.name,
		code_prefix: row.code_prefix ?? "",
		is_active: Boolean(row.is_active),
	})
}

async function submitAssetType() {
	if (!isAssetTypeValid.value) return
	isSaving.value = true
	assetTypeError.value = ""
	try {
		const saved = await saveAssetType({
			name: assetTypeForm.value.name,
			type_name: assetTypeForm.value.type_name.trim(),
			code_prefix: assetTypeForm.value.code_prefix.trim(),
			is_active: assetTypeForm.value.is_active,
		})
		toast.success("Saved", `${saved.type_name} (${saved.code_prefix})`)
		assetTypeForm.value = null
		await Promise.all([loadAssetSettings(), fixedAssetsStore.loadAssetTypes({ force: true })])
	} catch (err) {
		assetTypeError.value = err?.message || "Failed to save asset type"
	} finally {
		isSaving.value = false
	}
}

function editLocPrefix(loc) {
	locPrefixError.value = ""
	locPrefixForm.value = reactive({ name: loc.name, code_prefix: loc.eyp_code_prefix || "" })
}

async function submitLocPrefix() {
	if (!locPrefixForm.value?.code_prefix?.trim()) return
	isSaving.value = true
	locPrefixError.value = ""
	try {
		const saved = await saveAssetLocationPrefix(locPrefixForm.value.name, locPrefixForm.value.code_prefix.trim())
		toast.success("Saved", `${saved.name} → ${saved.eyp_code_prefix}`)
		locPrefixForm.value = null
		await Promise.all([loadAssetSettings(), fixedAssetsStore.loadLocations({ force: true })])
	} catch (err) {
		locPrefixError.value = err?.message || "Failed to save prefix"
	} finally {
		isSaving.value = false
	}
}

function openNewLocation() {
	newLocError.value = ""
	newLocForm.value = reactive({ location_name: "", parent_location: "", is_group: false, code_prefix: "" })
}

async function submitNewLocation() {
	if (!newLocForm.value?.location_name?.trim()) return
	isSaving.value = true
	newLocError.value = ""
	try {
		const saved = await createAssetLocation({
			location_name: newLocForm.value.location_name.trim(),
			parent_location: newLocForm.value.parent_location || undefined,
			is_group: newLocForm.value.is_group,
			code_prefix: newLocForm.value.code_prefix.trim() || undefined,
		})
		toast.success("Location created", `${saved.name} (${saved.eyp_code_prefix})`)
		newLocForm.value = null
		await Promise.all([loadAssetSettings(), fixedAssetsStore.loadLocations({ force: true })])
	} catch (err) {
		newLocError.value = err?.message || "Failed to create location"
	} finally {
		isSaving.value = false
	}
}

load()
/** Load tab masters lazily on first open. */
watch(tab, (value) => {
	if (value === "process" && !processes.value.length) loadProcesses()
	if (value === "fixed-assets" && !assetTypes.value.length) loadAssetSettings()
})
</script>

<template>
	<Dialog v-model:open="open" title="Audit Settings" icon="settings" size="lg">
		<div class="flex flex-col gap-3" data-audit-settings>
			<div class="flex gap-1 border-b border-outline-gray-2" role="tablist">
				<button
					v-for="[key, label] in TABS"
					:key="key"
					type="button"
					role="tab"
					:aria-selected="tab === key"
					class="-mb-px min-h-10 border-b-2 px-3 text-sm font-semibold"
					:class="tab === key ? 'border-accent text-ink-gray-9' : 'border-transparent text-ink-gray-5 hover:text-ink-gray-8'"
					:data-audit-settings-tab="key"
					@click="tab = key"
				>
					{{ label }}
				</button>
			</div>

			<section v-if="tab === 'inventory'" class="flex flex-col gap-2" data-audit-settings-inventory>
				<div class="flex items-center justify-between gap-2">
					<p class="text-sm text-ink-gray-6">Checklist levels. Tap a level for its questions.</p>
					<Button variant="solid" class="shrink-0 whitespace-nowrap" data-audit-level-new @click="newLevel"><Icon name="plus" :size="14" />New</Button>
				</div>
				<p v-if="isLoading" class="flex items-center justify-center gap-2 py-8 text-sm text-ink-gray-5"><Spinner :size="16" />Loading levels…</p>
				<p v-else-if="!levels.length" class="py-6 text-center text-sm text-ink-gray-5">No levels yet</p>
				<ul v-else class="flex flex-col gap-2">
					<li v-for="level in levels" :key="level.name" class="flex items-center gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards" :data-audit-level-row="level.name">
						<button type="button" class="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left" data-audit-level-open @click="questionsOf = level.name">
							<span class="grid size-9 shrink-0 place-items-center rounded-md bg-surface-gray-2 text-sm font-bold text-ink-gray-8">L{{ level.level_no }}</span>
							<span class="min-w-0 flex-1">
								<span class="block truncate font-medium text-ink-gray-9">{{ level.level_name }}</span>
								<span class="text-xs text-ink-gray-5 tabular-nums" data-audit-level-question-count>{{ level.question_count ?? 0 }} questions</span>
							</span>
							<IndicatorPill :label="level.is_active ? 'Active' : 'Inactive'" :color="level.is_active ? 'green' : 'gray'" />
						</button>
						<Button variant="ghost" class="mr-1 !px-2" :aria-label="`Edit L${level.level_no}`" data-audit-level-edit @click="editLevel(level)"><Icon name="pencil" :size="15" /></Button>
					</li>
				</ul>
			</section>
			<section v-else-if="tab === 'process'" class="flex flex-col gap-2" data-audit-settings-process>
				<div class="flex items-center justify-between gap-2">
					<p class="text-sm text-ink-gray-6">Processes a process audit can be of.</p>
					<Button variant="solid" class="shrink-0 whitespace-nowrap" data-audit-process-new @click="newProcess"><Icon name="plus" :size="14" />New</Button>
				</div>
				<p v-if="isLoadingProcesses" class="flex items-center justify-center gap-2 py-8 text-sm text-ink-gray-5"><Spinner :size="16" />Loading processes…</p>
				<p v-else-if="!processes.length" class="py-6 text-center text-sm text-ink-gray-5">No processes yet</p>
				<ul v-else class="flex flex-col gap-2">
					<li v-for="process in processes" :key="process.name" class="flex min-h-14 items-center gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards px-3 py-2" :data-audit-process-row="process.name">
						<span class="min-w-0 flex-1">
							<span class="block truncate font-medium text-ink-gray-9">{{ process.process_name || process.name }}</span>
							<span v-if="process.description" class="block truncate text-xs text-ink-gray-5">{{ process.description }}</span>
						</span>
						<IndicatorPill :label="process.is_active ? 'Active' : 'Inactive'" :color="process.is_active ? 'green' : 'gray'" />
					</li>
				</ul>
			</section>
			<section v-else class="flex flex-col gap-4" data-audit-settings-fixed-assets>
				<div class="flex flex-col gap-2">
					<div class="flex items-center justify-between gap-2">
						<p class="text-sm text-ink-gray-6">Asset Types &amp; code prefixes (<code class="font-mono text-xs">&lt;LOC&gt;-FA-&lt;PREFIX&gt;-001</code>).</p>
						<Button variant="solid" class="shrink-0 whitespace-nowrap" data-asset-type-new @click="newAssetType"><Icon name="plus" :size="14" />New Type</Button>
					</div>
					<p v-if="isLoadingAssets" class="flex items-center justify-center gap-2 py-6 text-sm text-ink-gray-5"><Spinner :size="16" />Loading…</p>
					<ul v-else class="flex flex-col gap-1.5">
						<li v-for="t in assetTypes" :key="t.name" class="flex items-center gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards px-3 py-2" :data-asset-type-row="t.name">
							<span class="grid size-8 shrink-0 place-items-center rounded-md bg-surface-gray-2 text-xs font-bold text-ink-gray-8">{{ t.code_prefix }}</span>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm font-medium text-ink-gray-9">{{ t.type_name }}</span>
							</span>
							<IndicatorPill :label="t.is_active ? 'Active' : 'Inactive'" :color="t.is_active ? 'green' : 'gray'" />
							<Button variant="ghost" class="!px-2" :aria-label="`Edit ${t.type_name}`" @click="editAssetType(t)"><Icon name="pencil" :size="14" /></Button>
						</li>
					</ul>
				</div>
				<div class="flex flex-col gap-2">
					<div class="flex items-center justify-between gap-2">
						<p class="text-sm font-medium text-ink-gray-8">ERPNext Locations &amp; Code Prefixes</p>
						<Button variant="solid" class="shrink-0 whitespace-nowrap" data-asset-location-new @click="openNewLocation"><Icon name="plus" :size="14" />New Location</Button>
					</div>
					<p v-if="!assetLocations.length && !isLoadingAssets" class="text-xs text-ink-gray-5">No ERPNext Locations yet.</p>
					<ul v-else class="max-h-56 divide-y divide-outline-gray-1 overflow-y-auto rounded-lg border border-outline-gray-2 bg-surface-cards">
						<li v-for="loc in assetLocations" :key="loc.name" class="flex items-center justify-between gap-2 px-3 py-2 text-xs">
							<span class="min-w-0 flex-1">
								<span class="block truncate font-medium text-ink-gray-9">{{ loc.location_name }}</span>
								<span v-if="loc.parent_location" class="block truncate text-ink-gray-5">Parent: {{ loc.parent_location }}</span>
							</span>
							<span class="rounded bg-surface-gray-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-gray-8">{{ loc.eyp_code_prefix || "-" }}</span>
							<Button variant="ghost" class="!px-2" :aria-label="`Edit prefix for ${loc.name}`" @click="editLocPrefix(loc)"><Icon name="pencil" :size="13" /></Button>
						</li>
					</ul>
				</div>
			</section>
		</div>
		<template #actions>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>

	<Dialog :open="Boolean(form)" :title="form?.name ? 'Edit Level' : 'New Level'" size="sm" @update:open="(value) => !value && (form = null)">
		<form v-if="form" class="flex flex-col gap-3" data-audit-level-form @submit.prevent="saveLevel">
			<Input v-model="form.level_no" type="number" min="1" inputmode="numeric" label="Level No" required data-audit-level-no />
			<Input v-model="form.level_name" label="Level Name" required data-audit-level-name />
			<Textarea v-model="form.description" label="Description" rows="2" data-audit-level-description />
			<label class="inline-flex min-h-10 items-center gap-2 text-sm text-ink-gray-8"><input v-model="form.is_active" type="checkbox" class="size-4 accent-accent" data-audit-level-active />Active</label>
			<p v-if="formError" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-audit-level-error>{{ formError }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="form = null">Cancel</Button>
			<Button variant="solid" :disabled="!isFormValid" :loading="isSaving" data-audit-level-save @click="saveLevel">Save</Button>
		</template>
	</Dialog>

	<Dialog :open="Boolean(processForm)" title="New Process" size="sm" @update:open="(value) => !value && (processForm = null)">
		<form v-if="processForm" class="flex flex-col gap-3" data-audit-process-form @submit.prevent="saveProcess">
			<Input v-model="processForm.process_name" label="Process Name" required data-audit-process-name />
			<Textarea v-model="processForm.description" label="Description" rows="2" data-audit-process-description />
			<p v-if="processError" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-audit-process-error>{{ processError }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="processForm = null">Cancel</Button>
			<Button variant="solid" :disabled="!isProcessValid" :loading="isSaving" data-audit-process-save @click="saveProcess">Save</Button>
		</template>
	</Dialog>

	<AuditLevelQuestionsDialog v-if="questionsOf" :level="questionsOf" @close="questionsOf = ''" @saved="load" />

	<Dialog :open="Boolean(assetTypeForm)" :title="assetTypeForm?.name ? 'Edit Asset Type' : 'New Asset Type'" size="sm" @update:open="(v) => !v && (assetTypeForm = null)">
		<form v-if="assetTypeForm" class="flex flex-col gap-3" @submit.prevent="submitAssetType">
			<Input v-model="assetTypeForm.type_name" label="Asset Type Name" :disabled="Boolean(assetTypeForm.name)" required />
			<Input v-model="assetTypeForm.code_prefix" label="Code Prefix (e.g. M, F, IT)" required />
			<label class="inline-flex min-h-10 items-center gap-2 text-sm text-ink-gray-8"><input v-model="assetTypeForm.is_active" type="checkbox" class="size-4 accent-accent" />Active</label>
			<p v-if="assetTypeError" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4">{{ assetTypeError }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="assetTypeForm = null">Cancel</Button>
			<Button variant="solid" :disabled="!isAssetTypeValid" :loading="isSaving" @click="submitAssetType">Save</Button>
		</template>
	</Dialog>

	<Dialog :open="Boolean(locPrefixForm)" title="Location Code Prefix" size="sm" @update:open="(v) => !v && (locPrefixForm = null)">
		<form v-if="locPrefixForm" class="flex flex-col gap-3" @submit.prevent="submitLocPrefix">
			<p class="text-sm text-ink-gray-7">Location: <b>{{ locPrefixForm.name }}</b></p>
			<Input v-model="locPrefixForm.code_prefix" label="Code Prefix (e.g. TPR-HO, CHE-WH)" required />
			<p v-if="locPrefixError" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4">{{ locPrefixError }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="locPrefixForm = null">Cancel</Button>
			<Button variant="solid" :loading="isSaving" @click="submitLocPrefix">Save</Button>
		</template>
	</Dialog>

	<Dialog :open="Boolean(newLocForm)" title="New Location" size="sm" @update:open="(v) => !v && (newLocForm = null)">
		<form v-if="newLocForm" class="flex flex-col gap-3" @submit.prevent="submitNewLocation">
			<Input v-model="newLocForm.location_name" label="Location Name" placeholder="e.g. Head Office - Watchman Room" required />
			<LinkInput v-model="newLocForm.parent_location" doctype="Location" query-key="group" label="Parent Location (optional)" placeholder="Search group location" />
			<Input v-model="newLocForm.code_prefix" label="Code Prefix (optional)" placeholder="e.g. TPR-HO" />
			<label class="inline-flex min-h-10 items-center gap-2 text-sm text-ink-gray-8"><input v-model="newLocForm.is_group" type="checkbox" class="size-4 accent-accent" />Group Location (can hold sub-locations)</label>
			<p v-if="newLocError" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4">{{ newLocError }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="newLocForm = null">Cancel</Button>
			<Button variant="solid" :disabled="!newLocForm?.location_name?.trim()" :loading="isSaving" @click="submitNewLocation">Create</Button>
		</template>
	</Dialog>
</template>
