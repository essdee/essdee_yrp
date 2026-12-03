<template>
	<Dialog :visible="visible" modal class="erp-dialog--lg" header="Create Process Cost" @update:visible="close">
		<div class="bulk-cost">
			<p class="bulk-cost__sub">Creates a YRP Process Cost for this lot and supplier.</p>
			<div class="bulk-cost__fields">
				<LinkField v-if="lotOptional" :model-value="lot" label="Lot" doctype="SD YRP Lot" :allow-create="false" :disabled="isBusy" show-clear @update:model-value="changeLot" />
				<div v-for="[label, value] in fixedFields" :key="label" class="bulk-cost__fixed"><span>{{ label }}</span><strong>{{ value || "—" }}</strong></div>
				<DateField v-model="form.from_date" label="From Date" required :disabled="isBusy" />
				<DateField v-model="form.to_date" label="To Date" :disabled="isBusy" />
				<LinkField v-model="form.tax_slab" label="Tax Slab *" doctype="YRP Tax Slab" :filters="{ enabled: 1 }" :allow-create="false" :disabled="isBusy" show-clear />
				<label class="bulk-cost__select"><span>Attribute</span><Select v-model="form.attribute" :options="attributeOptions" option-label="label" option-value="name" placeholder="None" show-clear fluid :disabled="isBusy || loading" @change="loadGrid" /></label>
			</div>
			<div v-if="loading" role="status" aria-live="polite"><Skeleton height="120px" /></div>
			<ProcessCostGrid v-else :key="gridVersion" v-model:tiers="form.process_cost_values" :values="attributeValues" :attribute="form.attribute || ''" :readonly="isBusy" :errors="gridErrors" :message="gridMessage" />
			<Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
		</div>
		<template #footer>
			<Button label="Cancel" severity="secondary" text :disabled="isBusy" @click="close" />
			<Button label="Save Draft" icon="pi pi-save" severity="secondary" outlined :loading="busy === 'draft'" :disabled="isBusy || !canSave" @click="save(false)" />
			<Button label="Send for Approval" icon="pi pi-send" :severity="mayApprove ? 'secondary' : undefined" :outlined="mayApprove" :loading="busy === 'send'" :disabled="isBusy || !canSave" @click="save(true)" />
			<Button v-if="mayApprove" label="Save & Approve" icon="pi pi-check" :loading="busy === 'approve'" :disabled="isBusy || !canSave" @click="save(true, true)" />
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import Select from "primevue/select"
import Skeleton from "primevue/skeleton"
import { computed, reactive, ref, watch } from "vue"

import { getNewProcessCostActions } from "../../api/bulkWorkOrder.js"
import { getDoc } from "../../api/frappe.js"
import { executeProcessCostCommand, getProcessCostGrid, saveProcessCost, searchProcessCostAttributes } from "../../api/merch.js"
import DateField from "../../components/common/DateField.vue"
import LinkField from "../../components/common/LinkField.vue"
import ProcessCostGrid from "../merch/process-cost/ProcessCostGrid.vue"
import { mergeProcessCostRows, validateProcessCostRows } from "../merch/process-cost/processCostViews.js"

const props = defineProps({
	visible: { type: Boolean, default: false },
	row: { type: Object, default: null },
	header: { type: Object, default: () => ({}) },
	supplierName: { type: String, default: "" },
})
const emit = defineEmits(["update:visible", "saved"])
const form = reactive({ from_date: "", to_date: "", tax_slab: "", attribute: "", process_cost_values: [] })
const attributeOptions = ref([])
const attributeValues = ref([])
const loading = ref(false)
const busy = ref("")
const isBusy = computed(() => Boolean(busy.value))
const error = ref("")
const gridErrors = ref({})
const gridMessage = ref("")
const gridVersion = ref(0)
const lot = ref(null)
const lotOptional = ref(false)
const scope = computed(() => ({ lot: lot.value || null, process_name: props.header.process_name, item: props.row?.item, supplier: props.header.supplier }))
const fixedFields = computed(() => [...(lotOptional.value ? [] : [["Lot", scope.value.lot]]), ["Process", scope.value.process_name], ["Item", props.row?.item_name || scope.value.item], ["Supplier", props.supplierName || scope.value.supplier]])
const mayApprove = ref(false)
const canSave = computed(() => Boolean(form.from_date && form.tax_slab && !loading.value))

async function open() {
	Object.assign(form, { from_date: props.header.wo_date || "", to_date: "", tax_slab: "", attribute: "", process_cost_values: mergeProcessCostRows([], [], "") })
	error.value = ""; gridErrors.value = {}; gridMessage.value = ""
	attributeValues.value = []
	lot.value = props.row.lot || null
	lotOptional.value = false
	mayApprove.value = false
	getNewProcessCostActions(scope.value).then((actions) => { mayApprove.value = (actions || []).some((action) => action.label === "Approve") }).catch(() => {})
	getDoc("YRP Process", props.header.process_name).then((process) => { lotOptional.value = Boolean(process?.sd_yrp_lot_not_mandatory_for_process_cost) }).catch(() => {})
	await loadAttributeOptions()
}

async function loadAttributeOptions() {
	try { attributeOptions.value = (await searchProcessCostAttributes(scope.value, ""))?.options || [] }
	catch (reason) { error.value = reason?.message || "Unable to load the Process Cost attributes." }
}

/** The Process allows a lot-less cost: Lot stays prefilled but may be cleared. */
function changeLot(value) {
	if ((value || null) === lot.value) return
	lot.value = value || null
	form.attribute = ""
	loadGrid()
	loadAttributeOptions()
}

async function loadGrid() {
	loading.value = true; error.value = ""
	try {
		attributeValues.value = form.attribute ? (await getProcessCostGrid({ ...scope.value, attribute: form.attribute }))?.attribute_values || [] : []
		form.process_cost_values = mergeProcessCostRows(attributeValues.value, [], form.attribute)
		gridVersion.value += 1
	} catch (reason) { error.value = reason?.message || "Unable to load the attribute values." }
	finally { loading.value = false }
}

function validate() {
	const grid = validateProcessCostRows(form.process_cost_values, form.attribute, attributeValues.value)
	gridErrors.value = grid.cells
	gridMessage.value = grid.message
	return !grid.message && !Object.keys(grid.cells).length
}

/** Saves the cost; `approve` asks the editor to run the row's server-allowed Approve steps next. */
async function save(sendForApproval, approve = false) {
	if (!validate()) return
	busy.value = approve ? "approve" : sendForApproval ? "send" : "draft"; error.value = ""
	try {
		const values = { ...scope.value, ...form, to_date: form.to_date || null, attribute: form.attribute || null, is_rework: 0 }
		let workspace = await saveProcessCost(values)
		const send = (workspace.actions || []).find((action) => action.next_state === "Approval Pending" && action.allowed)
		if (approve) {
			emit("saved", { name: workspace.record.name, state: workspace.record.workflow_state, approve: true })
			emit("update:visible", false)
			return
		}
		if (sendForApproval && send) workspace = await executeProcessCostCommand(workspace.record.name, send.action, workspace.record.modified)
		emit("saved", { name: workspace.record.name, state: workspace.record.workflow_state, sendBlocked: sendForApproval && !send })
		emit("update:visible", false)
	} catch (reason) { error.value = reason?.message || "Unable to save the Process Cost." }
	finally { busy.value = "" }
}

function close() { if (!busy.value) emit("update:visible", false) }

watch(() => props.visible, (visible) => { if (visible && props.row) open() })
</script>

<style scoped>
.bulk-cost { display: grid; min-width: 0; gap: var(--erp-space-3); }
.bulk-cost__sub { margin: 0; color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
.bulk-cost__fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: end; gap: 12px 14px; }
.bulk-cost__fixed { display: grid; min-width: 0; gap: 4px; padding: 7px 11px; border: 1px solid var(--erp-border); border-radius: var(--erp-control-radius); background: var(--erp-surface-soft); }
.bulk-cost__fixed span, .bulk-cost__select > span { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); font-weight: var(--erp-font-weight-semibold); letter-spacing: .035em; text-transform: uppercase; }
.bulk-cost__fixed strong { overflow: hidden; color: var(--erp-text); font-size: var(--erp-font-size-caption); text-overflow: ellipsis; white-space: nowrap; }
.bulk-cost__select { display: grid; min-width: 0; gap: 6px; }
@media (max-width: 620px) { .bulk-cost__fields { grid-template-columns: 1fr; } }
</style>
