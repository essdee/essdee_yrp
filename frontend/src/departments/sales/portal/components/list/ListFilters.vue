<script setup>
import { computed, ref, useId } from "vue"
import IconButton from "@/components/common/IconButton.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import FilterControl from "./FilterControl.vue"
import { clearDependents, countActiveFilters, getFilterDefault, isShown, validateFilters } from "./filters"

/** Inline standard filters plus a dialog with every filter; `drawer` shows only the button and a side drawer.
 * `clearApplies`: the drawer's Clear applies the defaults and closes at once, as Fusion lists that refetch on Clear. */
const props = defineProps({
	filters: { type: Array, required: true },
	values: { type: Object, required: true },
	drawer: Boolean,
	title: { type: String, default: "Filters" },
	clearApplies: Boolean,
})

const emit = defineEmits(["change", "replace"])

const formId = useId()
const isDialogOpen = ref(false)
const draft = ref({})
const error = ref("")
const standardFilters = computed(() => (props.drawer ? [] : props.filters.filter((filter) => filter.standard)))
const activeCount = computed(() => countActiveFilters(props.values, props.filters))
const draftFilters = computed(() => props.filters.filter((filter) => isShown(filter, draft.value)))

function getDefaults() {
	const values = {}
	for (const filter of props.filters) {
		const value = filter.preserveOnClear ? draft.value[filter.fieldname] : getFilterDefault(filter)
		if (value !== undefined) values[filter.fieldname] = value
	}
	return values
}

function openDialog() {
	draft.value = { ...props.values }
	error.value = ""
	isDialogOpen.value = true
}

function setDraft(fieldname, value) {
	draft.value = { ...clearDependents(props.filters, draft.value, fieldname), [fieldname]: value }
}

function change(fieldname, value) {
	const cleared = props.filters.filter((filter) => filter.dependsOn?.includes(fieldname))
	for (const filter of cleared) emit("change", filter.fieldname, undefined)
	emit("change", fieldname, value)
}

function apply() {
	error.value = validateFilters(props.filters, draft.value)
	if (error.value) return
	emit("replace", { ...draft.value })
	isDialogOpen.value = false
}

function clear() {
	draft.value = getDefaults()
	if (props.clearApplies) apply()
}

const widths = { "date-range": "w-72", data: "w-40", "multi-link": "w-60" }
</script>

<template>
	<div class="flex min-w-0 items-center gap-2">
		<div v-if="standardFilters.length" class="hidden min-w-0 flex-1 flex-wrap items-center gap-2 md:flex">
			<div v-for="filter in standardFilters" :key="filter.fieldname" :class="widths[filter.type] ?? 'w-44'">
				<FilterControl
					:filter="filter"
					:values="values"
					:model-value="values[filter.fieldname] ?? ''"
					@update:model-value="change(filter.fieldname, $event)"
				/>
			</div>
		</div>
		<IconButton icon="filter" :label="title" :count="activeCount" data-filter-button @click="openDialog" />
		<IconButton v-if="activeCount && !drawer" icon="close" label="Clear filters" variant="ghost" @click="emit('replace', {})" />

		<Dialog v-model:open="isDialogOpen" :title="title" :size="drawer ? 'drawer' : 'md'" :description="drawer && activeCount ? `${activeCount} active` : ''">
			<form v-if="isDialogOpen" :id="formId" class="flex flex-col gap-3" :class="drawer && '[--control-height:42px]'" novalidate @submit.prevent="apply">
				<FilterControl
					v-for="filter in draftFilters"
					:key="filter.fieldname"
					:model-value="draft[filter.fieldname] ?? ''"
					:filter="filter"
					:values="draft"
					show-label
					@update:model-value="setDraft(filter.fieldname, $event)"
				/>
				<p v-if="error" role="alert" class="rounded-sm bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-filter-error>{{ error }}</p>
			</form>
			<template #actions>
				<Button :variant="drawer ? 'outline' : 'ghost'" :class="drawer && 'flex-1'" @click="clear">{{ drawer ? "Clear" : "Clear all" }}</Button>
				<Button variant="solid" type="submit" :form="formId" :class="drawer && 'flex-[1.4]'">{{ drawer ? "Apply Filters" : "Apply" }}</Button>
			</template>
		</Dialog>
	</div>
</template>
