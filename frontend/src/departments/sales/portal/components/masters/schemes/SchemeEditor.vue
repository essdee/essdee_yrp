<script setup>
import { computed, ref, watch } from "vue"
import { createScheme, getScheme, updateScheme } from "@/api/masters"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { RATE_FIELDS, SCHEME_TYPES, fromScheme, isDirty, newGroupRow, toSchemeValues } from "./scheme"

/** One EYP Scheme: details, sales partners and the scheme item groups with their rates. */
const props = defineProps({ name: { type: String, default: "" }, canCreate: Boolean })
const emit = defineEmits(["saved", "open-group"])
const toast = useToastStore()

const scheme = ref(null)
const form = ref(fromScheme(null))
const baseline = ref(fromScheme(null))
const groupToAdd = ref("")
const isLoading = ref(false)
const isSaving = ref(false)
const isNew = computed(() => !props.name)
const canEdit = computed(() => (isNew.value ? props.canCreate : Boolean(scheme.value?.permissions.can_edit)))
const dirty = computed(() => isDirty(form.value, baseline.value))

function reset(record) {
	scheme.value = record
	form.value = fromScheme(record)
	baseline.value = fromScheme(record)
}

async function load() {
	if (isNew.value) return reset(null)
	isLoading.value = true
	try {
		reset(await getScheme(props.name))
	} catch {
		reset(null) // the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

watch(() => props.name, load, { immediate: true })

function addGroup(group) {
	groupToAdd.value = ""
	if (!group) return
	if (form.value.item_groups.some((row) => row.scheme_item_group === group)) return toast.warn("Already added", `${group} is already in this scheme.`)
	form.value.item_groups.push(newGroupRow(group))
}

async function save() {
	if (isNew.value && !form.value.scheme_name.trim()) return toast.warn("Scheme Name Required", "Enter a scheme name.")
	isSaving.value = true
	try {
		const values = toSchemeValues(form.value, isNew.value)
		const saved = isNew.value ? await createScheme(values) : await updateScheme(scheme.value.name, values, scheme.value.modified)
		reset(saved)
		toast.success("Scheme saved", saved.name)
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
	<form v-else-if="isNew || scheme" class="flex min-h-0 flex-col" data-scheme-editor novalidate @submit.prevent="save">
		<header class="flex flex-wrap items-center justify-between gap-2 border-b border-outline-gray-1 px-4 py-3">
			<div class="min-w-0">
				<h2 class="truncate text-base font-semibold text-ink-gray-9">{{ isNew ? "New Scheme" : scheme.name }}</h2>
				<div v-if="!isNew" class="mt-1 flex flex-wrap gap-1.5">
					<IndicatorPill :label="scheme.type" color="blue" />
					<IndicatorPill :label="scheme.disabled ? 'Disabled' : 'Enabled'" :color="scheme.disabled ? 'gray' : 'green'" />
					<IndicatorPill v-if="scheme.allow_in_packing_slip" label="Packing Slip" color="orange" />
				</div>
			</div>
			<Button v-if="canEdit" type="submit" variant="solid" :loading="isSaving" :disabled="!dirty"><Icon name="save" :size="14" />Save</Button>
		</header>

		<fieldset :disabled="!canEdit || isSaving" class="grid gap-4 p-4">
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<Input v-if="isNew" v-model="form.scheme_name" label="Scheme Name" required class="sm:col-span-2" />
				<Select v-model="form.type" label="Type" :options="SCHEME_TYPES" required />
				<Input v-model="form.valid_from" label="Valid From" type="date" />
				<Input v-model="form.valid_to" label="Valid To" type="date" />
				<div class="flex flex-wrap items-end gap-4 pb-2 text-sm text-ink-gray-8">
					<label class="flex items-center gap-2"><input v-model="form.disabled" type="checkbox" :true-value="1" :false-value="0" class="checkbox" />Disabled</label>
					<label class="flex items-center gap-2"><input v-model="form.allow_in_packing_slip" type="checkbox" :true-value="1" :false-value="0" class="checkbox" />Allow in Packing Slip</label>
				</div>
			</div>
			<MultiLinkInput v-model="form.sales_partners" label="Sales Partners" doctype="Sales Partner" data-field="sales_partners" />

			<section class="overflow-hidden rounded-md border border-outline-gray-2" data-scheme-groups>
				<div class="flex flex-wrap items-end justify-between gap-2 border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2">
					<span class="text-[11px] font-bold tracking-wider text-ink-gray-5 uppercase">Scheme Item Groups ({{ form.item_groups.length }})</span>
					<LinkInput
						v-if="canEdit"
						:model-value="groupToAdd"
						doctype="EYP Scheme Item Group"
						placeholder="Add scheme item group"
						class="w-full sm:w-72"
						@update:model-value="addGroup"
					/>
				</div>
				<div class="overflow-x-auto">
					<table class="w-full min-w-[860px] text-sm">
						<thead class="bg-surface-gray-1 text-left text-xs text-ink-gray-5">
							<tr>
								<th class="min-w-52 px-3 py-2 font-medium">Scheme Item Group</th>
								<th v-for="field in RATE_FIELDS" :key="field.fieldname" class="px-2 py-2 font-medium">{{ field.label }}</th>
								<th class="w-10" />
							</tr>
						</thead>
						<tbody>
							<tr v-for="(row, index) in form.item_groups" :key="row.scheme_item_group" class="border-t border-outline-gray-1">
								<td class="px-3 py-1.5">
									<button type="button" class="text-left font-medium text-ink-blue-3 hover:underline" @click="emit('open-group', row.scheme_item_group)">{{ row.scheme_item_group }}</button>
								</td>
								<td v-for="field in RATE_FIELDS" :key="field.fieldname" class="px-2 py-1.5">
									<input
										v-model="row[field.fieldname]"
										:type="field.type"
										:aria-label="field.label"
										:step="field.type === 'number' ? 'any' : undefined"
										class="h-8 w-full min-w-20 rounded-md border border-outline-gray-2 bg-surface-cards px-2 text-sm"
									/>
								</td>
								<td class="px-1">
									<Button v-if="canEdit" variant="ghost" aria-label="Remove group" @click="form.item_groups.splice(index, 1)"><Icon name="trash" :size="14" /></Button>
								</td>
							</tr>
							<tr v-if="!form.item_groups.length"><td :colspan="RATE_FIELDS.length + 2" class="px-3 py-6 text-center text-ink-gray-5">No scheme item groups yet</td></tr>
						</tbody>
					</table>
				</div>
			</section>

			<div class="grid gap-3 md:grid-cols-2">
				<Textarea v-model="form.display_text" label="Display Text" :rows="2" />
				<Textarea v-model="form.description" label="Description" :rows="2" />
			</div>
		</fieldset>
	</form>
</template>
