<template>
	<Dialog :visible="visible" modal dismissable-mask :header="title" class="erp-movement-transaction-dialog erp-entity-dialog" @update:visible="emit('update:visible', $event)">
		<div class="erp-movement-transaction">
			<label v-if="movements.length" class="erp-movement-field"><span>Cut Panel Movement *</span><Select v-model="selectedMovementName" :disabled="Boolean(currentName)" :options="movements" option-label="name" option-value="name" placeholder="Select a submitted movement" fluid /></label>
			<div v-if="chosenMovement" class="erp-transaction-source"><i class="pi pi-box"></i><div><span>Cut Panel Movement</span><strong>{{ chosenMovement.name }}</strong><small>{{ chosenMovement.totals?.exact_bundles || 0 }} bundles · {{ chosenMovement.totals?.selected_panels || 0 }} panels · {{ chosenMovement.totals?.collapsed_rows || 0 }} collapsed rows · {{ chosenMovement.totals?.accessory_rows || 0 }} accessories</small></div></div>
			<template v-if="operation === 'stock_entry'">
				<LinkField v-model="form.to_warehouse" label="To Warehouse *" doctype="Warehouse" help-text="The source Warehouse and selected bundle quantities come from the movement." />
				<label class="erp-movement-toggle"><Checkbox v-model="form.skip_transit" binary input-id="cpm-transaction-skip-transit" /><span>Skip Transit</span></label>
			</template>
			<template v-else>
				<div class="erp-same-location"><i class="pi pi-check-circle"></i><div><strong>Same-location Work Order delivery</strong><span>From and To use {{ context.source_supplier }} / {{ context.source_warehouse }}. The Delivery Challan keeps balanced audit legs.</span></div></div>
				<div class="erp-derived-fields"><span><small>Work Order</small><strong><DocumentLink doctype="YRP Work Order" :name="context.work_order" :label="context.work_order || 'Derived from plan'" new-tab /></strong></span><span><small>Vehicle / Supplier document</small><strong>Recorded as NA</strong></span></div>
			</template>
		</div>
		<template #footer>
			<Button label="Close" severity="secondary" text :disabled="saving" @click="emit('update:visible', false)" />
			<DocumentSaveButton :saved="Boolean(currentName)" :dirty="dirty" :docstatus="Number(record.docstatus || 0)" :document-label="`${operation === 'delivery_challan' ? 'Delivery Challan' : 'Stock Entry'} ${currentName}`.trim()" :show-save="canWrite" :show-submit="canWrite && Boolean(activePermissions.can_submit)" :disabled="!canSave" :loading="saving" @save="save(false)" @submit="save(true)" />
		</template>
	</Dialog>
	<DocumentErrorDialog :message="error" :title="`${title} could not be completed`" />
</template>

<script setup>
import Button from "primevue/button"
import Checkbox from "primevue/checkbox"
import Dialog from "primevue/dialog"
import Select from "primevue/select"
import { computed, reactive, ref, watch } from "vue"

import DocumentLink from "../../components/common/DocumentLink.vue"
import LinkField from "../../components/common/LinkField.vue"
import DocumentErrorDialog from "../../components/documents/DocumentErrorDialog.vue"
import DocumentSaveButton from "../../components/documents/DocumentSaveButton.vue"
import { getDeliveryChallanWorkspace, saveDeliveryChallan, getFabricStockOperationEditor, saveFabricStockOperation } from "../../api/fabricStore.js"
import { createMovementTransaction } from "./cpmApi.js"

const props = defineProps({
	visible: Boolean,
	cuttingPlan: { type: String, required: true },
	movement: { type: Object, default: null },
	movements: { type: Array, default: () => [] },
	operation: { type: String, required: true },
	context: { type: Object, default: () => ({}) },
	permissions: { type: Object, default: () => ({}) },
})
const emit = defineEmits(["update:visible", "changed"])
const form = reactive(emptyForm())
const error = ref("")
const saving = ref(false)
const saveMode = ref("")
const selectedMovementName = ref("")
const currentName = ref("")
const record = ref({})
const savedEditor = ref({})
const loading = ref(false)
const cleanSignature = ref("")
const signature = computed(() => JSON.stringify({ form, movement: selectedMovementName.value }))
const dirty = computed(() => !loading.value && signature.value !== cleanSignature.value)
const title = computed(() => currentName.value ? `Edit ${props.operation === "delivery_challan" ? "Delivery Challan" : "Stock Entry"} · ${currentName.value}` : props.operation === "delivery_challan" ? "Create Delivery Challan" : "Create Stock Entry from Movement")
const savedMovement = ref(null)
const chosenMovement = computed(() => props.movements.find((row) => row.name === selectedMovementName.value) || [props.movement, savedMovement.value].find((row) => row?.name === selectedMovementName.value) || null)
const activePermissions = computed(() => currentName.value ? savedEditor.value.permissions || {} : props.permissions)
const canWrite = computed(() => Boolean(currentName.value ? activePermissions.value.can_write : activePermissions.value.can_create))
const canSave = computed(() => Boolean(canWrite.value && chosenMovement.value?.name && (props.operation !== "stock_entry" || form.to_warehouse)))

watch(() => [props.visible, props.operation, props.movement?.name], ([visible]) => {
	if (!visible) return
	currentName.value = ""
	record.value = {}
	savedEditor.value = {}
	savedMovement.value = null
	Object.assign(form, emptyForm())
	selectedMovementName.value = props.movement?.name || ""
	error.value = ""
	cleanSignature.value = signature.value
})

async function save(submit) {
	if (!canSave.value) return
	saving.value = true
	saveMode.value = submit ? "submit" : "draft"
	error.value = ""
	try {
		const saved = currentName.value
			? props.operation === "delivery_challan"
				? await saveDeliveryChallan({ ...savedEditor.value.values, ...form, item_details: savedEditor.value.matrices?.items || [], correction_item_details: savedEditor.value.matrices?.correction_items || [] }, { name: currentName.value, submit, expectedModified: record.value.modified })
				: await saveFabricStockOperation(props.operation, { ...savedEditor.value.defaults, to_warehouse: form.to_warehouse, skip_transit: form.skip_transit ? 1 : 0, item_details: savedEditor.value.item_groups || [] }, { name: currentName.value, submit, expectedModified: savedEditor.value.modified })
			: await createMovementTransaction(props.cuttingPlan, chosenMovement.value.name, props.operation, form, submit)
		savedMovement.value = chosenMovement.value
		record.value = saved.record || saved
		currentName.value = record.value.name
		if (!submit) await loadSaved()
		emit("changed", saved)
		if (submit) emit("update:visible", false)
	} catch (reason) {
		error.value = reason.message || "Unable to create the movement transaction."
	} finally {
		saving.value = false
		saveMode.value = ""
	}
}

async function loadSaved() {
	loading.value = true
	try {
		savedEditor.value = props.operation === "delivery_challan"
			? await getDeliveryChallanWorkspace(currentName.value)
			: await getFabricStockOperationEditor(props.operation, { name: currentName.value })
		if (savedEditor.value.record) record.value = savedEditor.value.record
		const values = savedEditor.value.values || savedEditor.value.defaults || {}
		for (const key of Object.keys(form)) if (key in values) form[key] = key === "skip_transit" ? Boolean(values[key]) : values[key]
		cleanSignature.value = signature.value
	} finally { loading.value = false }
}
function emptyForm() { return { to_warehouse: "", skip_transit: false, vehicle_no: "NA", supplier_document_no: "NA" } }
</script>

<style scoped>
.erp-movement-transaction{display:grid;gap:14px;min-width:min(560px,80vw)}.erp-movement-field{display:grid;gap:6px}.erp-movement-toggle{display:flex;align-items:center;gap:8px;color:var(--erp-text);font-size:var(--erp-font-size-caption);font-weight:650}.erp-movement-field>span{color:var(--erp-text);font-size:var(--erp-font-size-caption);font-weight:650}.erp-transaction-source,.erp-same-location{display:flex;gap:11px;padding:13px;border:1px solid var(--erp-border);border-radius:var(--erp-control-radius);background:var(--erp-surface-soft)}.erp-transaction-source>i,.erp-same-location>i{display:grid;width:34px;height:34px;flex:0 0 34px;place-items:center;border-radius:var(--erp-control-radius);background:var(--erp-accent-soft);color:var(--erp-accent)}.erp-transaction-source div,.erp-same-location div{display:grid;gap:2px}.erp-transaction-source span{color:var(--erp-text-muted);font-size:var(--erp-font-size-min);text-transform:uppercase}.erp-transaction-source strong,.erp-same-location strong{color:var(--erp-text);font-size:.84rem}.erp-transaction-source small,.erp-same-location span{color:var(--erp-text-muted);font-size:var(--erp-font-size-min);line-height:1.45}.erp-derived-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:hidden;border:1px solid var(--erp-border);border-radius:var(--erp-control-radius)}.erp-derived-fields>span{display:grid;gap:3px;padding:10px 12px;background:var(--erp-surface-soft);border-right:1px solid var(--erp-border)}.erp-derived-fields>span:last-child{border-right:0}.erp-derived-fields small{color:var(--erp-text-muted);font-size:var(--erp-font-size-min);text-transform:uppercase}.erp-derived-fields strong{color:var(--erp-text);font-size:var(--erp-font-size-caption)}@media(max-width:650px){.erp-movement-transaction{min-width:0}.erp-derived-fields{grid-template-columns:1fr}}
</style>
