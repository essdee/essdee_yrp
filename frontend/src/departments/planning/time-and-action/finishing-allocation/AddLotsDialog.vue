<template>
	<Dialog :visible="visible" modal :header="`Add lots to ${unitName}`" :style="{ width: 'min(760px, 96vw)' }" @update:visible="emit('update:visible', $event)" @show="open">
		<div class="fa-add">
			<div class="fa-add__bar">
				<label class="common-field fa-add__search">
					<span class="common-field__label erp-field-label">Lot or Style</span>
					<InputText v-model="search" size="small" placeholder="Search" autofocus />
				</label>
				<label class="common-field fa-add__target">
					<span class="common-field__label erp-field-label">Target (pcs/day)</span>
					<InputNumber v-model="target" :min="1" size="small" input-id="fa-add-target" />
				</label>
			</div>
			<p class="fa-add__hint">Lots with an In Progress T&A or a Finishing Plan that is not Done, and on no allocation. Selected lots go to the bottom of the unit.</p>
			<div class="fa-add__list" role="listbox" aria-multiselectable="true" aria-label="Unallocated lots">
				<div v-if="loading" class="fa-add__empty"><i class="pi pi-spin pi-spinner" aria-hidden="true" />Loading lots…</div>
				<div v-else-if="!lots.length" class="fa-add__empty">No unallocated lots match.</div>
				<label v-for="lot in lots" v-else :key="lot.lot" class="fa-add__row" :class="{ 'is-selected': selected.includes(lot.lot) }">
					<Checkbox v-model="selected" :value="lot.lot" :input-id="`fa-add-${lot.lot}`" />
					<strong>{{ lot.lot }}</strong>
					<span class="fa-add__style">{{ lot.style }}</span>
					<span class="fa-add__qty">{{ formatQty(lot.planned_qty) }} pcs</span>
					<span class="fa-add__state">{{ lot.fp_status || (lot.time_and_action ? "T&A in progress" : "") }}</span>
				</label>
			</div>
			<details class="fa-add__split">
				<summary>Add a split row of an allocated lot</summary>
				<div class="fa-add__bar">
					<LinkField v-model="split.lot" doctype="SD YRP Lot" label="Lot" class="fa-add__search" />
					<label class="common-field fa-add__target">
						<span class="common-field__label erp-field-label">Split qty</span>
						<InputNumber v-model="split.quantity" :min="1" size="small" input-id="fa-add-split-qty" />
					</label>
				</div>
			</details>
			<p v-if="error" class="fa-add__error" role="alert">{{ error }}</p>
		</div>
		<template #footer>
			<Button label="Cancel" severity="secondary" text @click="emit('update:visible', false)" />
			<Button :label="addLabel" icon="pi pi-plus" :disabled="!canAdd" :loading="busy" @click="submit" />
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Checkbox from "primevue/checkbox"
import Dialog from "primevue/dialog"
import InputNumber from "primevue/inputnumber"
import InputText from "primevue/inputtext"
import { computed, reactive, ref, watch } from "vue"

import { getUnallocatedLots } from "../../../../api/finishingAllocation.js"
import LinkField from "../../../../components/common/LinkField.vue"
import { formatQty } from "./finishingAllocation.js"

/** Pick unallocated lots (or one split row) to append to a unit; the parent saves them. */
const props = defineProps({
	visible: { type: Boolean, default: false },
	unitName: { type: String, default: "" },
	defaultTarget: { type: Number, default: 12000 },
	busy: { type: Boolean, default: false },
	error: { type: String, default: "" },
})
const emit = defineEmits(["update:visible", "add"])
const search = ref("")
const lots = ref([])
const selected = ref([])
const target = ref(props.defaultTarget)
const loading = ref(false)
const split = reactive({ lot: "", quantity: null })
const splitRows = computed(() => (split.lot && split.quantity > 0 ? 1 : 0))
const canAdd = computed(() => target.value > 0 && selected.value.length + splitRows.value > 0)
const addLabel = computed(() => `Add ${selected.value.length + splitRows.value || ""} lot${selected.value.length + splitRows.value === 1 ? "" : "s"}`)
let timer = null
let sequence = 0

async function load() {
	const current = ++sequence
	loading.value = true
	try {
		const result = await getUnallocatedLots(search.value.trim())
		if (current === sequence) lots.value = result || []
	} finally {
		if (current === sequence) loading.value = false
	}
}

function open() {
	selected.value = []
	Object.assign(split, { lot: "", quantity: null })
	target.value = props.defaultTarget
	load()
}

function submit() {
	const rows = selected.value.map((lot) => ({ lot, target: target.value }))
	if (splitRows.value) rows.push({ lot: split.lot, quantity: split.quantity, target: target.value })
	emit("add", rows)
}

watch(search, () => {
	clearTimeout(timer)
	timer = setTimeout(load, 300)
})
</script>

<style scoped>
.fa-add { display: grid; gap: var(--erp-space-3); }
.fa-add__bar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--erp-space-3); }
.fa-add__search { flex: 1 1 260px; }
.fa-add__target { width: 160px; }
.fa-add__hint { margin: 0; color: var(--erp-text-muted); font-size: var(--erp-font-size-table); }
.fa-add__list { max-height: 50vh; overflow: auto; border: 1px solid var(--erp-border); border-radius: var(--erp-radius-sm); }
.fa-add__row { display: grid; grid-template-columns: auto minmax(140px, 1fr) minmax(100px, 1fr) auto minmax(110px, auto); align-items: center; gap: var(--erp-space-2); padding: 6px 10px; border-bottom: 1px solid var(--erp-border-subtle); font-size: var(--erp-font-size-table); cursor: pointer; }
.fa-add__row.is-selected { background: var(--erp-accent-soft); }
.fa-add__style, .fa-add__state { overflow: hidden; color: var(--erp-text-muted); white-space: nowrap; text-overflow: ellipsis; }
.fa-add__qty { font-variant-numeric: tabular-nums; }
.fa-add__empty { display: flex; align-items: center; justify-content: center; gap: var(--erp-space-2); padding: var(--erp-space-5); color: var(--erp-text-muted); }
.fa-add__split summary { cursor: pointer; color: var(--erp-text-secondary); font-size: var(--erp-font-size-table); }
.fa-add__split .fa-add__bar { margin-top: var(--erp-space-2); }
.fa-add__error { margin: 0; color: var(--erp-danger); font-size: var(--erp-font-size-table); }
</style>
