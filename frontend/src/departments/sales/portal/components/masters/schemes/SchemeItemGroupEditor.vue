<script setup>
import { computed, ref, watch } from "vue"
import { createSchemeItemGroup, getSchemeItemGroup, updateSchemeItemGroup } from "@/api/masters"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { WEIGHTAGE, fromGroup, getInvalidWeightages, isDirty, searchRows, toGroupValues } from "./scheme"

/** One EYP Scheme Item Group: its Items (templates or variants) with weightages, and the schemes using it. */
const props = defineProps({ name: { type: String, default: "" }, canCreate: Boolean })
const emit = defineEmits(["saved", "open-scheme"])
const toast = useToastStore()

const group = ref(null)
const form = ref(fromGroup(null))
const baseline = ref(fromGroup(null))
const itemToAdd = ref("")
const search = ref("")
const bulkWeightage = ref("")
const isLoading = ref(false)
const isSaving = ref(false)
const isNew = computed(() => !props.name)
const canEdit = computed(() => (isNew.value ? props.canCreate : Boolean(group.value?.permissions.can_edit)))
const dirty = computed(() => isDirty(form.value, baseline.value))
const shownItems = computed(() => searchRows(form.value.items, search.value, ["item", "item_name", "variant_of"]))

function reset(record) {
	group.value = record
	form.value = fromGroup(record)
	baseline.value = fromGroup(record)
	search.value = ""
}

async function load() {
	if (isNew.value) return reset(null)
	isLoading.value = true
	try {
		reset(await getSchemeItemGroup(props.name))
	} catch {
		reset(null) // the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

watch(() => props.name, load, { immediate: true })

function addItem(item) {
	itemToAdd.value = ""
	if (!item) return
	if (form.value.items.some((row) => row.item === item)) return toast.warn("Already added", `${item} is already in this group.`)
	form.value.items.unshift({ item, item_name: "", variant_of: "", weightage: WEIGHTAGE.max })
}

function removeItem(row) {
	form.value.items = form.value.items.filter((entry) => entry !== row)
}

function applyBulk() {
	const value = Number(bulkWeightage.value)
	if (!(value >= WEIGHTAGE.min && value <= WEIGHTAGE.max)) return toast.warn("Invalid Weightage", "Item Weight Can Be Between 0.5 to 1")
	for (const row of shownItems.value) row.weightage = value
}

async function save() {
	if (isNew.value && !form.value.group_name.trim()) return toast.warn("Group Name Required", "Enter a group name.")
	const invalid = getInvalidWeightages(form.value.items)
	if (invalid.length) return toast.warn("Item Weight Can Be Between 0.5 to 1", invalid.join(", "))
	isSaving.value = true
	try {
		const values = toGroupValues(form.value, isNew.value)
		const saved = isNew.value ? await createSchemeItemGroup(values) : await updateSchemeItemGroup(group.value.name, values, group.value.modified)
		reset(saved)
		toast.success("Scheme Item Group saved", saved.name)
		emit("saved", saved)
	} catch {
		// the call has shown its toast; nothing was saved
	} finally {
		isSaving.value = false
	}
}

defineExpose({ isDirty: () => dirty.value })
</script>

<template>
	<div v-if="isLoading" class="flex justify-center py-16"><Spinner :size="28" class="text-accent" /></div>
	<form v-else-if="isNew || group" class="flex min-h-0 flex-col" data-group-editor novalidate @submit.prevent="save">
		<header class="flex flex-wrap items-center justify-between gap-2 border-b border-outline-gray-1 px-4 py-3">
			<div class="min-w-0">
				<h2 class="truncate text-base font-semibold text-ink-gray-9">{{ isNew ? "New Scheme Item Group" : group.name }}</h2>
				<div v-if="!isNew" class="mt-1 flex flex-wrap items-center gap-1.5">
					<IndicatorPill :label="group.disabled ? 'Disabled' : 'Enabled'" :color="group.disabled ? 'gray' : 'green'" />
					<span class="text-xs text-ink-gray-5">Used in</span>
					<button
						v-for="scheme in group.schemes"
						:key="scheme"
						type="button"
						class="rounded-xs bg-surface-blue-1 px-2 py-0.5 text-xs font-medium text-ink-blue-3 hover:underline"
						@click="emit('open-scheme', scheme)"
					>
						{{ scheme }}
					</button>
					<span v-if="!group.schemes.length" class="text-xs text-ink-gray-5">no scheme</span>
				</div>
			</div>
			<Button v-if="canEdit" type="submit" variant="solid" :loading="isSaving" :disabled="!dirty"><Icon name="save" :size="14" />Save</Button>
		</header>

		<fieldset :disabled="isSaving" class="grid gap-4 p-4">
			<div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
				<Input v-if="isNew" v-model="form.group_name" label="Group Name" required />
				<label class="flex items-center gap-2 self-end pb-2 text-sm text-ink-gray-8">
					<input v-model="form.disabled" type="checkbox" :true-value="1" :false-value="0" :disabled="!canEdit" class="checkbox" />Disabled
				</label>
			</div>

			<section class="overflow-hidden rounded-md border border-outline-gray-2" data-group-items>
				<div class="grid gap-2 border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2">
					<div class="flex flex-wrap items-center gap-2">
						<span class="mr-auto text-[11px] font-bold tracking-wider text-ink-gray-5 uppercase">Items ({{ form.items.length }})</span>
						<Input v-model="search" placeholder="Search loaded items" class="w-full sm:w-64" />
					</div>
					<div v-if="canEdit" class="flex flex-wrap items-center gap-2">
						<LinkInput :model-value="itemToAdd" doctype="Item" placeholder="Add item (template or variant)" class="min-w-0 flex-1 basis-64" @update:model-value="addItem" />
						<Input v-model="bulkWeightage" type="number" :step="WEIGHTAGE.step" :min="WEIGHTAGE.min" :max="WEIGHTAGE.max" placeholder="Weightage" aria-label="Weightage for the shown items" class="w-28" />
						<Button variant="outline" :disabled="!shownItems.length || bulkWeightage === ''" @click="applyBulk">Set for {{ shownItems.length }} shown</Button>
					</div>
				</div>
				<div class="max-h-[60vh] overflow-y-auto">
					<table class="w-full text-sm">
						<thead class="sticky top-0 bg-surface-gray-1 text-left text-xs text-ink-gray-5">
							<tr>
								<th class="px-3 py-2 font-medium">Item</th>
								<th class="px-3 py-2 font-medium max-sm:hidden">Template</th>
								<th class="w-32 px-3 py-2 font-medium">Weightage</th>
								<th class="w-10" />
							</tr>
						</thead>
						<tbody>
							<tr v-for="row in shownItems" :key="row.item" class="border-t border-outline-gray-1">
								<td class="px-3 py-1.5">
									<p class="font-medium text-ink-gray-9">{{ row.item }}</p>
									<p v-if="row.item_name && row.item_name !== row.item" class="text-xs text-ink-gray-5">{{ row.item_name }}</p>
								</td>
								<td class="px-3 py-1.5 text-ink-gray-7 max-sm:hidden">{{ row.variant_of || (row.item_name ? "Template" : "") }}</td>
								<td class="px-3 py-1.5">
									<input
										v-model.number="row.weightage"
										type="number"
										:step="WEIGHTAGE.step"
										:min="WEIGHTAGE.min"
										:max="WEIGHTAGE.max"
										:disabled="!canEdit"
										aria-label="Weightage"
										class="h-8 w-24 rounded-md border border-outline-gray-2 bg-surface-cards px-2 text-right text-sm tabular-nums"
									/>
								</td>
								<td class="px-1">
									<Button v-if="canEdit" variant="ghost" aria-label="Remove item" @click="removeItem(row)"><Icon name="trash" :size="14" /></Button>
								</td>
							</tr>
							<tr v-if="!shownItems.length">
								<td colspan="4" class="px-3 py-6 text-center text-ink-gray-5">{{ form.items.length ? "No items match the search" : "No items yet" }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>

			<Textarea v-model="form.description" label="Description" :rows="2" :disabled="!canEdit" />
		</fieldset>
	</form>
</template>
