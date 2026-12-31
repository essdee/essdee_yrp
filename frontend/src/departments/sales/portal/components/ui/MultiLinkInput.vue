<script setup>
import { computed, ref, useId, watch } from "vue"
import {
	ComboboxAnchor,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxItemIndicator,
	ComboboxPortal,
	ComboboxRoot,
	ComboboxViewport,
} from "reka-ui"
import { portalTarget } from "@/utils/portal-target"
import Icon from "./Icon.vue"
import { useLinkSearch } from "./useLinkSearch"

/** A desk Table MultiSelect: Link search per pill, a typed value is validated on blur and added only if valid. */
const props = defineProps({
	doctype: { type: String, required: true },
	label: { type: String, default: "" },
	placeholder: { type: String, default: "" },
	/** Desk `df.filters`: always applied. */
	filters: { type: [Object, Array], default: null },
	/** Names fixed server filters for this doctype, e.g. `leaf` for non-group rows. */
	queryKey: { type: String, default: null },
	/** Desk `get_query`: filters, `{ filters }`, or a function of `values` returning one of those. */
	getQuery: { type: [Object, Function], default: null },
	values: { type: Object, default: () => ({}) },
	/** A fixed choice list instead of a Link search: `search(text, { signal })` -> `[{ value, description }]`. */
	search: { type: Function, default: null },
	/** PrimeVue `maxSelectedLabels`: past this many, one "N items selected" pill stands for the choice. */
	maxPills: { type: Number, default: Number.POSITIVE_INFINITY },
})

const model = defineModel({ type: [Array, String], default: () => [] })
/** Desk MultiSelect values: an array, or a comma separated string as old saved and route values are. */
const selected = computed(() => splitValues(model.value))
const text = ref("")
const invalid = ref("")
const id = useId()
const isSummarised = computed(() => selected.value.length > props.maxPills)
const { options, isSearching, run, type, validate } = useLinkSearch(props, selected)
const isOpen = ref(false)
watch(selected, () => {
	if (isOpen.value) run(text.value)
}, { deep: true })
let isSelecting = false

function splitValues(value) {
	const values = Array.isArray(value) ? value : String(value ?? "").split(",")
	return [...new Set(values.map((item) => String(item).trim()).filter(Boolean))]
}

function setOpen(open) {
	isOpen.value = open
	if (open) run(text.value)
}

function startSelecting() {
	isSelecting = true
}

function choose(values) {
	isSelecting = false
	invalid.value = ""
	model.value = values
}

function remove(value) {
	model.value = selected.value.filter((item) => item !== value)
}

async function commitTyped(event) {
	if (isSelecting) return (isSelecting = false)
	const typed = splitValues(event.target.value)
	if (!typed.length) return
	text.value = ""
	const names = []
	const rejected = []
	for (const value of typed) {
		const name = await validate(value)
		if (name) names.push(name)
		else rejected.push(value)
	}
	invalid.value = rejected.length ? `${rejected.join(", ")} is not a valid ${props.doctype.replace(/^EYP /, "")}` : ""
	if (names.length) model.value = splitValues([...selected.value, ...names])
}
</script>

<template>
	<div class="flex flex-col gap-1.5">
		<label v-if="label" :for="id" class="text-[13px] font-medium text-ink-gray-5">{{ label }}</label>
		<ComboboxRoot :model-value="selected" multiple ignore-filter open-on-focus @update:model-value="choose" @update:open="setOpen">
			<ComboboxAnchor
				class="flex min-h-(--control-height) w-full flex-wrap items-center gap-1 rounded-md border border-outline-gray-2 bg-surface-cards px-1 py-0.5 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft hover:border-outline-gray-3"
			>
				<span v-if="isSummarised" class="inline-flex items-center rounded-sm bg-surface-gray-2 px-1.5 py-0.5 text-sm text-ink-gray-8" data-multi-summary>
					{{ selected.length }} items selected
				</span>
				<span
					v-for="value in isSummarised ? [] : selected"
					:key="value"
					class="inline-flex max-w-full items-center gap-0.5 rounded-sm bg-surface-gray-2 py-0.5 pr-0.5 pl-1.5 text-sm text-ink-gray-8"
					data-multi-chip
				>
					<span class="truncate">{{ value }}</span>
					<button
						type="button"
						class="grid size-4 shrink-0 place-items-center rounded-xs text-ink-gray-5 hover:bg-surface-gray-4 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
						:aria-label="`Remove ${value}`"
						@click.stop="remove(value)"
					>
						<Icon name="close" :size="10" />
					</button>
				</span>
				<ComboboxInput
					:id="id"
					v-model="text"
					:placeholder="selected.length ? '' : placeholder || label"
					:aria-label="label ? undefined : placeholder"
					autocomplete="off"
					class="h-[calc(var(--control-height)-6px)] min-w-16 flex-1 bg-transparent px-1 text-base text-ink-gray-8 focus:outline-none"
					@input="type($event.target.value)"
					@blur="commitTyped"
				/>
			</ComboboxAnchor>
			<ComboboxPortal :to="portalTarget">
				<ComboboxContent
					position="popper"
					:side-offset="4"
					class="z-[1050] max-h-72 w-(--reka-combobox-trigger-width) min-w-56 overflow-hidden rounded-lg border border-outline-gray-modals bg-surface-modal p-1 shadow-2xl"
				>
					<ComboboxViewport class="max-h-64 overflow-y-auto">
						<ComboboxEmpty class="px-2 py-1.5 text-sm text-ink-gray-5">
							{{ isSearching ? "Searching…" : "No results" }}
						</ComboboxEmpty>
						<ComboboxItem
							v-for="option in options"
							:key="option.value"
							:value="option.value"
							@pointerdown="startSelecting"
							class="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 outline-none select-none data-highlighted:bg-surface-gray-3"
						>
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="truncate text-base text-ink-gray-8">{{ option.label || option.value }}</span>
								<span v-if="option.description" class="truncate text-xs text-ink-gray-5">{{ option.description }}</span>
							</span>
							<ComboboxItemIndicator class="text-ink-gray-7">
								<Icon name="check" :size="14" />
							</ComboboxItemIndicator>
						</ComboboxItem>
					</ComboboxViewport>
				</ComboboxContent>
			</ComboboxPortal>
		</ComboboxRoot>
		<p v-if="invalid" role="alert" class="text-xs text-ink-red-4">{{ invalid }}</p>
	</div>
</template>
