<template>
	<select v-if="column.input === 'select'" class="ta-cutting-input" :value="value ?? ''" :aria-label="ariaLabel" @change="emitValue($event.target.value)">
		<option value="" />
		<option v-for="option in CUTTING_TYPES" :key="option" :value="option">{{ option }}</option>
	</select>
	<input v-else-if="column.input === 'number'" class="ta-cutting-input is-number" type="text" inputmode="decimal" :value="value ?? ''" :aria-label="ariaLabel" @input="typed($event.target)" />
	<DateField v-else-if="editingDate" class="ta-cutting-date" :model-value="value || ''" :aria-label="ariaLabel" show-clear :show-button-bar="false" @update:model-value="pickDate" @hide="editingDate = false" />
	<button v-else type="button" class="ta-cutting-input ta-cutting-input--date" :class="{ 'is-empty': !value }" :aria-label="ariaLabel" @click="editingDate = true">{{ formatDisplayDate(value, "") || "DD-MM-YYYY" }}</button>
</template>

<script setup>
import { computed, ref } from "vue"

import DateField from "../../../../components/common/DateField.vue"
import { formatDisplayDate } from "../../../../utils/dateFormat.js"
import { CUTTING_TYPES, cuttingInputValue } from "./cuttingAllocation.js"

/** One editable cutting allocation input; emits `edit` with the value to save on every keystroke or pick. */
const props = defineProps({
	column: { type: Object, required: true },
	value: { type: [String, Number], default: null },
	label: { type: String, default: "" },
})
const emit = defineEmits(["edit"])
const editingDate = ref(false)
const ariaLabel = computed(() => `${props.column.label} of ${props.label}`)
const emitValue = (raw) => emit("edit", cuttingInputValue(props.column, raw))

function typed(input) {
	const text = input.value.trim()
	if (text !== "" && !Number.isFinite(Number(text))) return
	emitValue(text)
}

function pickDate(value) {
	editingDate.value = false
	emitValue(value)
}
</script>

<style scoped>
.ta-cutting-input { width: 100%; min-width: 0; height: 26px; padding: 2px 6px; border: 1px solid var(--erp-border); border-radius: var(--erp-radius-sm); background: var(--erp-surface); color: var(--erp-text); font: inherit; }
.ta-cutting-input.is-number { text-align: right; font-variant-numeric: tabular-nums; }
.ta-cutting-input--date { text-align: left; cursor: pointer; }
.ta-cutting-input--date.is-empty { color: var(--erp-text-muted); }
.ta-cutting-input:hover { border-color: var(--erp-border-strong); }
.ta-cutting-input:focus-visible { outline: 2px solid var(--erp-accent); outline-offset: 0; border-color: var(--erp-accent); }
.ta-cutting-date :deep(.p-datepicker-input) { height: 26px; padding: 2px 6px; font: inherit; }
</style>
