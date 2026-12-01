<template>
	<Popover ref="popover" class="column-menu-popover" @show="keepInViewport" @hide="column = null">
		<div v-if="column" class="column-menu" :style="maxHeight ? { maxHeight: `${maxHeight}px` } : undefined" role="dialog" :aria-label="`Sort and filter ${title}`">
			<strong class="column-menu__title">{{ title }}</strong>
			<div class="column-menu__sorts">
				<button type="button" class="column-menu__action" :class="{ 'is-active': level?.direction === 'asc' }" @click="sort('asc', $event.shiftKey)"><i class="pi pi-sort-amount-up-alt" aria-hidden="true" />Sort A → Z</button>
				<button type="button" class="column-menu__action" :class="{ 'is-active': level?.direction === 'desc' }" @click="sort('desc', $event.shiftKey)"><i class="pi pi-sort-amount-down" aria-hidden="true" />Sort Z → A</button>
				<template v-if="canAddLevel">
					<button type="button" class="column-menu__action" @click="sort('asc', true)"><i class="pi pi-plus" aria-hidden="true" />Add sort level A → Z</button>
					<button type="button" class="column-menu__action" @click="sort('desc', true)"><i class="pi pi-plus" aria-hidden="true" />Add sort level Z → A</button>
				</template>
				<button v-if="level" type="button" class="column-menu__action" @click="emit('sorts', removeSort(sorts, column.key))"><i class="pi pi-times" aria-hidden="true" />Remove sort</button>
				<p class="column-menu__hint">Shift-click a sort to add it as another level.</p>
			</div>
			<div class="column-menu__filter">
				<template v-if="type === 'text'">
					<InputText v-model="draft.search" size="small" placeholder="Search values" :aria-label="`Search values of ${title}`" />
					<label class="column-menu__check is-all"><Checkbox :model-value="allShownTicked" binary @update:model-value="tickShown" />Select all</label>
					<ul class="column-menu__values">
						<li v-for="value in shownValues" :key="value">
							<label class="column-menu__check"><Checkbox :model-value="draft.ticked.has(value)" binary @update:model-value="tick(value, $event)" /><span :class="{ 'is-blank': !value }">{{ value || "(Blanks)" }}</span></label>
						</li>
						<li v-if="!shownValues.length" class="column-menu__none">No matching values</li>
					</ul>
				</template>
				<div v-else-if="type === 'number'" class="column-menu__range">
					<label class="common-field"><span class="common-field__label erp-field-label">Min</span><InputText v-model="draft.low" size="small" inputmode="decimal" /></label>
					<label class="common-field"><span class="common-field__label erp-field-label">Max</span><InputText v-model="draft.high" size="small" inputmode="decimal" /></label>
				</div>
				<div v-else class="column-menu__range is-date">
					<DateField v-model="draft.low" label="From" :show-button-bar="false" :show-on-focus="false" show-clear />
					<DateField v-model="draft.high" label="To" :show-button-bar="false" :show-on-focus="false" show-clear />
				</div>
			</div>
			<p v-if="draft.error" class="column-menu__error" role="alert">{{ draft.error }}</p>
			<div class="column-menu__footer">
				<Button label="Clear filter" size="small" severity="secondary" text :disabled="!filters[column.key]" @click="applyFilter(null)" />
				<Button label="Apply" size="small" :disabled="type === 'text' && !draft.ticked.size" @click="apply" />
			</div>
		</div>
	</Popover>
</template>

<script setup>
import Button from "primevue/button"
import Checkbox from "primevue/checkbox"
import InputText from "primevue/inputtext"
import Popover from "primevue/popover"
import { computed, nextTick, reactive, ref } from "vue"

import DateField from "../../../../components/common/DateField.vue"
import { addSortLevel, applyView, columnValues, defaultAccessor, removeSort, setFilter, setSort, sortLevel } from "./sheetFilters.js"

/** Shared header menu of a grid: sort A → Z / Z → A (shift-click adds a level) and an Excel-like filter by column type. */
const props = defineProps({
	columns: { type: Array, required: true },
	rows: { type: Array, required: true },
	filters: { type: Object, required: true },
	sorts: { type: Array, required: true },
	accessor: { type: Object, default: () => defaultAccessor },
})
const emit = defineEmits(["filters", "sorts"])
const popover = ref(null)
const column = ref(null)
const draft = reactive({ search: "", ticked: new Set(), low: "", high: "", error: "" })
const maxHeight = ref(0)
let opener = null
const VIEWPORT_MARGIN = 8

const title = computed(() => (column.value?.group ? `${column.value.group} · ${column.value.label}` : column.value?.label))
const type = computed(() => (column.value ? props.accessor.type(column.value) : "text"))
const level = computed(() => sortLevel(props.sorts, column.value.key))
const canAddLevel = computed(() => props.sorts.some((entry) => entry.key !== column.value.key))
const values = computed(() => {
	const { [column.value.key]: _own, ...others } = props.filters
	return columnValues(column.value, applyView(props.columns, props.rows, { filters: others, sorts: [] }, props.accessor), props.accessor)
})
const shownValues = computed(() => {
	const text = draft.search.trim().toLowerCase()
	return text ? values.value.filter((value) => (value || "(blanks)").toLowerCase().includes(text)) : values.value
})
const allShownTicked = computed(() => shownValues.value.length > 0 && shownValues.value.every((value) => draft.ticked.has(value)))

function resetDraft(filter) {
	const ticked = filter?.values ? filter.values : values.value
	Object.assign(draft, { search: "", ticked: new Set(ticked), error: "" })
	draft.low = String(filter?.min ?? filter?.from ?? "")
	draft.high = String(filter?.max ?? filter?.to ?? "")
}

async function open(target, next) {
	if (column.value) {
		popover.value?.hide()
		await nextTick()
	}
	column.value = next
	opener = target
	maxHeight.value = 0
	resetDraft(props.filters[next.key])
	popover.value?.show({ currentTarget: target }, target)
}

/** When the menu does not fit the viewport, cap its height to the larger side of its trigger; PrimeVue realigns it on the resize. Layout offsets, not rects, as the enter animation transforms it. */
async function keepInViewport() {
	const element = popover.value?.container
	const top = element ? element.offsetTop - window.scrollY : 0
	if (!element || (top >= VIEWPORT_MARGIN && top + element.offsetHeight <= window.innerHeight - VIEWPORT_MARGIN)) return
	const trigger = opener.getBoundingClientRect()
	const room = Math.max(trigger.top, window.innerHeight - trigger.bottom) - VIEWPORT_MARGIN * 3
	maxHeight.value = room - (element.offsetHeight - element.querySelector(".column-menu").offsetHeight)
	await nextTick()
	popover.value?.alignOverlay()
}

function sort(direction, append) {
	const next = append ? addSortLevel(props.sorts, column.value.key, direction) : setSort(props.sorts, column.value.key, direction)
	emit("sorts", next)
	popover.value?.hide()
}

function tick(value, on) {
	const next = new Set(draft.ticked)
	if (on) next.add(value)
	else next.delete(value)
	draft.ticked = next
}

function tickShown(on) {
	const next = new Set(draft.ticked)
	shownValues.value.forEach((value) => (on ? next.add(value) : next.delete(value)))
	draft.ticked = next
}

function applyFilter(filter) {
	emit("filters", setFilter(props.filters, column.value.key, filter))
	popover.value?.hide()
}

function numberRange() {
	const [min, max] = [draft.low, draft.high].map((text) => (String(text).trim() === "" ? null : Number(text)))
	if ([min, max].some((value) => value !== null && !Number.isFinite(value))) return null
	return { min, max }
}

function apply() {
	if (type.value === "text") {
		const all = values.value.every((value) => draft.ticked.has(value))
		return applyFilter(all ? null : { values: [...draft.ticked] })
	}
	if (type.value === "date") return applyFilter({ from: draft.low || null, to: draft.high || null })
	const range = numberRange()
	if (!range) {
		draft.error = "Min and Max must be numbers."
		return
	}
	applyFilter(range)
}

defineExpose({ open })
</script>

<style>
.column-menu-popover.p-popover { max-width: calc(100vw - 16px); }
.column-menu { display: flex; flex-direction: column; gap: 10px; overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box; width: min(300px, calc(100vw - 48px)); color: var(--erp-text); font-size: calc(var(--erp-font-size-table) * 1.1); }
.column-menu *, .column-menu *::before, .column-menu *::after { box-sizing: border-box; }
.column-menu > * { flex: none; min-width: 0; }
.column-menu__title { overflow-wrap: anywhere; font-size: calc(var(--erp-font-size-body) * 1.1); }
.column-menu__sorts { display: grid; gap: 1px; padding-bottom: 8px; border-bottom: 1px solid var(--erp-border-subtle); }
.column-menu__action { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 5px 6px; border: 0; border-radius: var(--erp-radius-sm); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.column-menu__action:hover { background: var(--erp-surface-hover); }
.column-menu__action.is-active { color: var(--erp-accent); font-weight: 600; }
.column-menu__action .pi { flex: none; width: 14px; font-size: 12px; color: var(--erp-text-muted); }
.column-menu__action.is-active .pi { color: var(--erp-accent); }
.column-menu__hint { margin: 2px 6px 0; color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
.column-menu > .column-menu__filter { display: flex; flex: 0 1 auto; flex-direction: column; gap: 6px; }
.column-menu__filter .p-inputtext { width: 100%; min-width: 0; }
.column-menu__values { display: grid; gap: 1px; max-height: min(240px, 40vh); margin: 0; padding: 0; overflow: auto; flex: 0 1 auto; min-height: 72px; list-style: none; border: 1px solid var(--erp-border-subtle); border-radius: var(--erp-radius-sm); }
.column-menu__check { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 3px 6px; cursor: pointer; }
.column-menu__check .p-checkbox { flex: none; }
.column-menu__check span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.column-menu__check.is-all { font-weight: 600; }
.column-menu__check .is-blank, .column-menu__none { color: var(--erp-text-muted); font-style: italic; }
.column-menu__none { padding: 6px; }
.column-menu__range { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; min-width: 0; }
.column-menu__range.is-date { grid-template-columns: minmax(0, 1fr); }
.column-menu__range > * { min-width: 0; }
.column-menu__range .common-field { display: grid; gap: 4px; width: 100%; min-width: 0; }
.column-menu__range :is(.p-inputtext, .p-datepicker, .p-inputwrapper) { width: 100%; min-width: 0; max-width: 100%; }
.column-menu__error { margin: 0; color: var(--erp-danger); font-size: var(--erp-font-size-table); }
.column-menu__footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; padding-top: 8px; border-top: 1px solid var(--erp-border-subtle); }
.column-menu__footer .p-button:last-child { margin-left: auto; }
</style>
