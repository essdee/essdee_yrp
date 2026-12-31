<template>
	<Dialog
		:visible="visible"
		modal
		dismissable-mask
		:draggable="false"
		header="Print Dashboard"
		class="pd-print-dialog"
		@update:visible="emit('update:visible', $event)"
	>
		<div class="pd-print-dialog__body">
			<div class="pd-print-dialog__bar">
				<p class="pd-print-dialog__summary">
					Select and order columns to print for <b>{{ plural(rowCount, unit) }}</b>.
					<span>{{ selectedCount }} of {{ orderedColumns.length }} columns selected · {{ mandatoryLabels }} always pinned first.</span>
				</p>
				<div class="pd-print-dialog__quick">
					<button
						type="button"
						class="pd-filter__action"
						:disabled="allSelected"
						data-print-select-all
						@click="selectAll"
					>
						Select all
					</button>
					<button
						type="button"
						class="pd-filter__action pd-filter__action--danger"
						:disabled="onlyMandatorySelected"
						data-print-mandatory-only
						@click="selectMandatoryOnly"
					>
						Mandatory only
					</button>
					<button
						type="button"
						class="pd-filter__action pd-filter__action--neutral"
						:disabled="isDefaultOrder"
						data-print-reset-order
						@click="resetOrder"
					>
						Reset order
					</button>
				</div>
			</div>

			<div class="pd-print-cols" role="list" aria-label="Columns to print in left-to-right order">
				<div
					v-for="column in mandatoryColumns"
					:key="column.key"
					role="listitem"
					class="pd-print-col is-mandatory is-selected"
					draggable="false"
					:data-print-option="column.key"
					data-print-mandatory
				>
					<span class="pd-print-col__lock" aria-hidden="true" title="Fixed column">
						<i class="pi pi-lock" />
					</span>
					<Checkbox
						:model-value="true"
						binary
						disabled
						:input-id="`pd-print-col-${column.key}`"
					/>
					<span class="pd-print-col__label">{{ column.label }}</span>
					<span class="pd-print-col__order" aria-hidden="true">{{ selectedIndexMap.get(column.key) }}</span>
					<span class="pd-print-col__badge">Fixed</span>
				</div>

				<div v-if="optionalColumns.length" class="pd-print-cols__divider" aria-hidden="true">
					<span>Optional columns · drag to reorder</span>
				</div>

				<div
					v-for="column in optionalColumns"
					:key="column.key"
					role="listitem"
					class="pd-print-col is-movable"
					:class="[
						{
							'is-selected': isSelected(column.key),
							'is-dragging': draggingKey === column.key,
						},
						dropIndicatorClass(column.key),
					]"
					draggable="true"
					:data-print-option="column.key"
					data-print-optional
					@dragstart="onDragStart($event, column.key)"
					@dragover="onDragOver($event, column.key)"
					@dragleave="onDragLeave($event, column.key)"
					@drop="onDrop($event, column.key)"
					@dragend="onDragEnd"
				>
					<span class="pd-print-col__handle" aria-hidden="true" title="Drag to reorder">
						<svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor">
							<circle cx="2.5" cy="3" r="1.25" />
							<circle cx="7.5" cy="3" r="1.25" />
							<circle cx="2.5" cy="8" r="1.25" />
							<circle cx="7.5" cy="8" r="1.25" />
							<circle cx="2.5" cy="13" r="1.25" />
							<circle cx="7.5" cy="13" r="1.25" />
						</svg>
					</span>
					<Checkbox
						:model-value="isSelected(column.key)"
						binary
						:input-id="`pd-print-col-${column.key}`"
						@update:model-value="toggleColumn(column.key, $event)"
					/>
					<label :for="`pd-print-col-${column.key}`" class="pd-print-col__label">{{ column.label }}</label>
					<span
						class="pd-print-col__order"
						:class="{ 'is-empty': !selectedIndexMap.has(column.key) }"
						aria-hidden="true"
					>
						{{ selectedIndexMap.get(column.key) ?? "—" }}
					</span>
				</div>
			</div>
		</div>

		<template #footer>
			<div class="pd-print-dialog__footer">
				<Button label="Cancel" severity="secondary" text @click="emit('update:visible', false)" />
				<Button icon="pi pi-print" label="Print" :disabled="!rowCount" data-print-confirm @click="confirmPrint" />
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Checkbox from "primevue/checkbox"
import Dialog from "primevue/dialog"
import { computed, ref, watch } from "vue"

import { plural } from "./dashboardFormat.js"
import {
	isMandatoryPrintColumn,
	loadPrintColumnPreferences,
	normalizeSelectedPrintColumns,
	reorderPrintColumns,
	resolveOrderedPrintColumns,
	resolveSelectedPrintColumns,
	savePrintColumnPreferences,
} from "./dashboardPrint.js"

/** Column picker & reorder dialog for printing Dashboard rows; remembers selection and column order. */
const props = defineProps({
	visible: Boolean,
	columns: { type: Array, default: () => [] },
	rowCount: { type: Number, default: 0 },
	unit: { type: String, default: "lot" },
	userId: { type: String, default: "" },
})
const emit = defineEmits(["update:visible", "print"])

const orderedColumns = ref([])
const selectedKeys = ref([])
const draggingKey = ref(null)
const dragOverKey = ref(null)

function syncFromPreferences() {
	const prefs = loadPrintColumnPreferences(props.userId)
	orderedColumns.value = resolveOrderedPrintColumns(props.columns, prefs)
	selectedKeys.value = resolveSelectedPrintColumns(props.columns, prefs)
	draggingKey.value = null
	dragOverKey.value = null
}

watch(
	() => props.visible,
	(isOpen) => {
		if (isOpen) syncFromPreferences()
	},
	{ immediate: true },
)

const mandatoryColumns = computed(() => orderedColumns.value.filter((column) => isMandatoryPrintColumn(column.key)))
const optionalColumns = computed(() => orderedColumns.value.filter((column) => !isMandatoryPrintColumn(column.key)))
const selectedSet = computed(() => new Set(selectedKeys.value))
const selectedCount = computed(() => orderedColumns.value.filter((column) => isSelected(column.key)).length)
const mandatoryLabels = computed(() => mandatoryColumns.value.map((column) => column.label).join(", "))
const allSelected = computed(() => optionalColumns.value.every((column) => selectedSet.value.has(column.key)))
const onlyMandatorySelected = computed(() => optionalColumns.value.every((column) => !selectedSet.value.has(column.key)))

const defaultOptionalOrder = computed(() => (props.columns || [])
	.filter((column) => column?.key && !isMandatoryPrintColumn(column.key))
	.map((column) => column.key))

const isDefaultOrder = computed(() => {
	const current = optionalColumns.value.map((column) => column.key)
	return current.length === defaultOptionalOrder.value.length
		&& current.every((key, index) => key === defaultOptionalOrder.value[index])
})

const selectedIndexMap = computed(() => {
	const map = new Map()
	let position = 0
	for (const column of orderedColumns.value) {
		if (!isSelected(column.key)) continue
		position += 1
		map.set(column.key, position)
	}
	return map
})

function isSelected(key) {
	return isMandatoryPrintColumn(key) || selectedSet.value.has(key)
}

function syncSelectedOrder() {
	const active = new Set(selectedKeys.value)
	selectedKeys.value = orderedColumns.value
		.filter((column) => isMandatoryPrintColumn(column.key) || active.has(column.key))
		.map((column) => column.key)
}

function toggleColumn(key, checked) {
	if (isMandatoryPrintColumn(key)) return
	const next = new Set(selectedKeys.value)
	if (checked) next.add(key)
	else next.delete(key)
	selectedKeys.value = orderedColumns.value
		.filter((column) => isMandatoryPrintColumn(column.key) || next.has(column.key))
		.map((column) => column.key)
}

function reorderOptionalColumn(fromKey, toKey) {
	orderedColumns.value = reorderPrintColumns(orderedColumns.value, fromKey, toKey)
	syncSelectedOrder()
}

function resetOrder() {
	orderedColumns.value = resolveOrderedPrintColumns(props.columns, [])
	syncSelectedOrder()
}

function selectAll() {
	selectedKeys.value = orderedColumns.value.map((column) => column.key)
}

function selectMandatoryOnly() {
	selectedKeys.value = normalizeSelectedPrintColumns(orderedColumns.value, [])
}

function dropIndicatorClass(targetKey) {
	if (!draggingKey.value || dragOverKey.value !== targetKey || draggingKey.value === targetKey) return ""
	const fromIndex = optionalColumns.value.findIndex((column) => column.key === draggingKey.value)
	const toIndex = optionalColumns.value.findIndex((column) => column.key === targetKey)
	if (fromIndex === -1 || toIndex === -1) return ""
	return fromIndex > toIndex ? "is-drop-before" : "is-drop-after"
}

function onDragStart(event, key) {
	if (isMandatoryPrintColumn(key) || event.target?.closest?.("button, input, .p-checkbox")) {
		event.preventDefault()
		return
	}
	draggingKey.value = key
	if (event.dataTransfer) {
		event.dataTransfer.effectAllowed = "move"
		event.dataTransfer.setData("text/plain", key)
	}
}

function onDragOver(event, key) {
	if (!draggingKey.value || draggingKey.value === key || isMandatoryPrintColumn(key)) return
	event.preventDefault()
	if (event.dataTransfer) event.dataTransfer.dropEffect = "move"
	dragOverKey.value = key
}

function onDragLeave(event, key) {
	if (dragOverKey.value !== key) return
	const nextTarget = event.relatedTarget
	if (nextTarget && event.currentTarget?.contains?.(nextTarget)) return
	dragOverKey.value = null
}

function onDrop(event, key) {
	event.preventDefault()
	const fromKey = draggingKey.value
	if (fromKey && fromKey !== key && !isMandatoryPrintColumn(fromKey) && !isMandatoryPrintColumn(key)) {
		reorderOptionalColumn(fromKey, key)
	}
	draggingKey.value = null
	dragOverKey.value = null
}

function onDragEnd() {
	draggingKey.value = null
	dragOverKey.value = null
}

function confirmPrint() {
	const normalized = normalizeSelectedPrintColumns(props.columns, selectedKeys.value)
	const orderedOptionalKeys = optionalColumns.value.map((column) => column.key)
	savePrintColumnPreferences(props.userId, props.columns, normalized, undefined, orderedOptionalKeys)
	emit("update:visible", false)
	emit("print", normalized)
}
</script>
