<script setup>
import { nextTick, ref, useId, watch } from "vue"
import { AutocompleteAnchor, AutocompleteContent, AutocompleteEmpty, AutocompleteInput, AutocompleteItem, AutocompletePortal, AutocompleteRoot, AutocompleteViewport } from "reka-ui"
import { portalTarget } from "@/utils/portal-target"
import Icon from "./Icon.vue"
import { fetchLinkTitle, getLinkTitle, hasLinkTitle, setLinkTitle } from "./link-search"
import { useLinkSearch } from "./useLinkSearch"

/** A desk Link field: search on open and while typing, validate what was typed on blur, clear what is not valid. */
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
	/** The values a function `getQuery` reads, e.g. the other filters of a list. */
	values: { type: Object, default: () => ({}) },
	required: Boolean,
	disabled: Boolean,
	error: { type: String, default: "" },
	/** `(text, { signal }) => options` replaces the native link search, e.g. for server-gated masters. */
	search: { type: Function, default: null },
	/** Adds a create entry below the results; `create` receives the typed text. */
	createLabel: { type: String, default: "" },
	/** Shows the clear (x) button; Fusion's editor Transport and Sales Person have none. */
	clearable: { type: Boolean, default: true },
	/** Fusion order filters commit the focused suggestion when Tab leaves the field. */
	selectOnTab: Boolean,
})

const emit = defineEmits(["create"])

const model = defineModel({ type: String, default: "" })
const showsTitle = hasLinkTitle(props.doctype)
const text = ref("")
const invalid = ref("")
const id = useId()
const { options, isSearching, run, type, validate } = useLinkSearch(props)
let isSelecting = false

/** Desk `show_title_field_in_link`: the title stands in for the name once it is known. */
function getDisplay(value) {
	return (showsTitle && getLinkTitle(props.doctype, value)) || (value ?? "")
}

async function loadTitle(value) {
	if (!showsTitle || !value || getLinkTitle(props.doctype, value)) return
	try {
		await fetchLinkTitle(props.doctype, value)
	} catch {
		return
	}
	if (model.value === value && text.value === value) text.value = getDisplay(value)
}

watch(
	model,
	(value) => {
		text.value = getDisplay(value)
		invalid.value = ""
		loadTitle(value)
	},
	{ immediate: true },
)

function isShowingModel() {
	return text.value.trim() === getDisplay(model.value).trim()
}

function onOpen(isOpen) {
	if (isOpen) run(isShowingModel() ? "" : text.value)
}

/** A press on a result blurs the input first; desk's `selected` flag keeps that blur from validating. */
function startSelecting() {
	isSelecting = true
}

/** The item writes its value into the input after this handler, so the title follows on the next tick. */
function select(option) {
	isSelecting = false
	if (showsTitle) setLinkTitle(props.doctype, option.value, option.label)
	model.value = option.value
	nextTick(() => (text.value = getDisplay(option.value)))
}

function create() {
	isSelecting = false
	emit("create", isShowingModel() ? "" : text.value)
}

async function commitTyped() {
	if (isSelecting) return (isSelecting = false)
	const typed = text.value.trim()
	if (isShowingModel()) return
	if (!typed) return (model.value = "")
	const name = await validate(typed)
	if (text.value.trim() !== typed) return
	if (name) {
		model.value = name
		text.value = getDisplay(name)
		return
	}
	model.value = ""
	text.value = ""
	invalid.value = `${typed} is not a valid ${props.doctype.replace(/^EYP /, "")}`
}

function selectTabbedOption(event) {
	if (!props.selectOnTab || isShowingModel() || isSearching.value) return
	if (event.target.getAttribute("aria-expanded") !== "true") return
	const active = document.getElementById(event.target.getAttribute("aria-activedescendant"))
	const value = active?.getAttribute("data-link-value")
	const option = options.value.find((option) => option.value === value) ?? options.value[0]
	if (option) select(option)
}

function clear() {
	model.value = ""
	text.value = ""
}
</script>

<template>
	<div class="flex flex-col gap-1.5">
		<label v-if="label" :for="id" class="text-[13px] font-medium text-ink-gray-5">
			{{ label }}<span v-if="required" class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span>
		</label>
		<AutocompleteRoot v-model="text" ignore-filter open-on-focus open-on-click :disabled="disabled" @update:open="onOpen">
			<AutocompleteAnchor class="relative">
				<AutocompleteInput
					:id="id"
					:placeholder="placeholder || label"
					:aria-label="label ? undefined : placeholder"
					:disabled="disabled"
					:aria-invalid="Boolean(error || invalid) || undefined"
					class="h-control w-full rounded-sm border border-outline-gray-2 bg-surface-cards pr-7 pl-2 text-sm text-ink-gray-8 transition-colors hover:border-outline-gray-3 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1 disabled:text-ink-gray-5 aria-invalid:border-outline-red-2"
					@input="type($event.target.value)"
					@blur="commitTyped"
					@keydown.tab="selectTabbedOption"
				/>
				<button
					v-if="clearable && (model || text) && !disabled"
					type="button"
					class="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-ink-gray-5 hover:bg-surface-gray-3 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
					:aria-label="`Clear ${label || doctype.replace(/^EYP /, '')}`"
					@click="clear"
				>
					<Icon name="close" :size="14" />
				</button>
			</AutocompleteAnchor>
			<AutocompletePortal :to="portalTarget">
				<AutocompleteContent
					position="popper"
					:side-offset="4"
					class="z-[1050] max-h-72 w-(--reka-combobox-trigger-width) min-w-56 overflow-hidden rounded-lg border border-outline-gray-modals bg-surface-modal p-1 shadow-2xl"
				>
					<AutocompleteViewport class="max-h-64 overflow-y-auto">
						<AutocompleteEmpty v-if="!createLabel" class="px-2 py-1.5 text-sm text-ink-gray-5">
							{{ isSearching ? "Searching…" : "No results" }}
						</AutocompleteEmpty>
						<AutocompleteItem
							v-for="option in options"
							:key="option.value"
							:value="option.value"
							:data-link-value="option.value"
							class="flex cursor-pointer flex-col rounded-sm px-2 py-1.5 outline-none select-none data-highlighted:bg-surface-gray-3"
							@pointerdown="startSelecting"
							@select="select(option)"
						>
							<span class="truncate text-sm text-ink-gray-8">{{ option.label || option.value }}</span>
							<span v-if="option.description" class="truncate text-xs text-ink-gray-5">{{ option.description }}</span>
						</AutocompleteItem>
						<button
							v-if="createLabel"
							type="button"
							class="flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm text-ink-blue-link hover:bg-surface-gray-3"
							@pointerdown="startSelecting"
							@click="create"
						>
							<Icon name="plus" :size="14" />{{ createLabel }}
						</button>
					</AutocompleteViewport>
				</AutocompleteContent>
			</AutocompletePortal>
		</AutocompleteRoot>
		<p v-if="error || invalid" role="alert" class="text-xs text-ink-red-4">{{ error || invalid }}</p>
	</div>
</template>
