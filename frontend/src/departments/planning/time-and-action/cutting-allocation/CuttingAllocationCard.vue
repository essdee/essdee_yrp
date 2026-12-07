<template>
	<section class="ta-cutting erp-card" aria-label="Cutting Allocation">
		<header class="ta-cutting__head">
			<h3>Cutting Allocation</h3>
			<span v-if="label" class="ta-cutting__status" :class="`is-${tone}`" role="status" aria-live="polite">{{ label }}</span>
		</header>
		<div class="ta-cutting__grid">
			<label v-for="column in inputs" :key="column.key" class="ta-cutting__field">
				<span class="erp-field-label">{{ column.label }}</span>
				<CuttingCell v-if="data.can_edit_cutting" :column="column" :value="values[column.key]" :label="data.name" @edit="edit(column, $event)" />
				<span v-else class="ta-cutting__value">{{ cellText(column, values) || "—" }}</span>
			</label>
			<div v-for="column in computedColumns" :key="column.key" class="ta-cutting__field">
				<span class="erp-field-label">{{ column.label }}</span>
				<span class="ta-cutting__value">{{ cellText(column, values) || "—" }}</span>
			</div>
		</div>
		<p class="ta-cutting__hint">Cutting Duration = Planned Qty ({{ Number(data.qty || 0).toLocaleString("en-IN") }}) ÷ Cutting Target / Day. Cutting Qty is the Lot's actual cut quantity. Only the first T&amp;A of a cutting type's queue types its Planned Cutting Start; every other one starts the next working day after the previous priority ends.</p>
		<Message v-if="error" severity="error" :closable="false" role="alert">{{ error }}</Message>
	</section>
</template>

<script setup>
import Message from "primevue/message"
import { computed, reactive, ref } from "vue"

import { saveCuttingAllocation } from "../../../../api/cuttingAllocation.js"
import { cellText } from "../sheet/sheetColumns.js"
import { CUTTING_COLUMNS, createAutosave, cuttingSaveField, isCuttingInput, mergeCuttingRows, savingLabel } from "./cuttingAllocation.js"
import CuttingCell from "./CuttingCell.vue"

/** The T&A's cutting allocation inputs, autosaved after a pause, with the dates the server chains by priority. */
const props = defineProps({ data: { type: Object, required: true } })
const emit = defineEmits(["changed"])
const inputs = computed(() => CUTTING_COLUMNS.filter((column) => isCuttingInput(column, values)))
const computedColumns = computed(() => CUTTING_COLUMNS.filter((column) => !isCuttingInput(column, values)))
const values = reactive({
	...Object.fromEntries(CUTTING_COLUMNS.map((column) => [column.key, props.data[column.key] ?? null])),
	is_cutting_start: Boolean(props.data.is_cutting_start),
})
const state = reactive({})
const error = ref("")
const autosave = createAutosave({
	save: saveCuttingAllocation,
	state,
	onSaved: (payload) => {
		const row = { name: props.data.name }
		mergeCuttingRows([row], payload?.rows)
		delete row.name
		Object.assign(values, row)
		error.value = ""
		emit("changed")
	},
	onError: (name, reason) => { error.value = reason?.message || "Could not save the cutting allocation." },
})
const label = computed(() => savingLabel(state))
const tone = computed(() => ({ "Not saved": "error", "Saving…": "saving" })[label.value] || "saved")

function edit(column, value) {
	values[column.key] = value
	autosave.queue(props.data.name, cuttingSaveField(column), value)
}
</script>

<style scoped>
.ta-cutting { display: grid; gap: var(--erp-space-3); padding: var(--erp-space-4); background: var(--erp-surface); border: 1px solid var(--erp-border); border-radius: var(--erp-radius-lg); }
.ta-cutting__head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--erp-space-2); }
.ta-cutting__head h3 { margin: 0; font-size: var(--erp-font-size-body); font-weight: 600; }
.ta-cutting__status { font-size: var(--erp-font-size-table); color: var(--erp-text-muted); }
.ta-cutting__status.is-saved { color: var(--erp-success-text); }
.ta-cutting__status.is-error { color: var(--erp-danger); font-weight: 600; }
.ta-cutting__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--erp-space-3); }
.ta-cutting__field { display: grid; gap: 4px; align-content: start; }
.ta-cutting__value { font-variant-numeric: tabular-nums; padding: 3px 0; }
.ta-cutting__hint { margin: 0; color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
</style>
