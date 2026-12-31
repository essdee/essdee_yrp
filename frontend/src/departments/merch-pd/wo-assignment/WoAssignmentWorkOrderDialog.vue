<template>
	<Dialog :visible="visible" modal :closable="!busy" :dismissable-mask="false" :header="bulk ? 'Create Bulk Work Order' : 'Create Work Order'" class="erp-dialog--md" @update:visible="emit('update:visible', $event)">
		<p class="woa-dialog__lead">{{ lotsText }}</p>
		<div class="woa-dialog__fields">
			<DateField v-model="values.wo_date" label="WO Date *" required />
			<LinkField v-model="values.source_location" doctype="Supplier" :label="bulk ? 'Source Stock Location *' : 'Delivery Location *'" required :allow-create="false" />
			<DateField v-model="values.planned_start_date" label="Planned Start Date *" required />
			<DateField v-model="values.planned_end_date" label="Planned End Date *" required />
			<DateField v-model="values.expected_delivery_date" label="Expected Delivery Date *" required />
		</div>
		<Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
		<template #footer><Button label="Cancel" severity="secondary" text :disabled="busy" @click="emit('update:visible', false)" /><Button label="Create Draft" icon="pi pi-plus" :loading="busy" @click="create" /></template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import { computed, reactive, ref, watch } from "vue"
import DateField from "../../../components/common/DateField.vue"
import LinkField from "../../../components/common/LinkField.vue"

const props = defineProps({ visible: Boolean, busy: Boolean, bulk: Boolean, lines: { type: Array, default: () => [] }, today: { type: String, default: "" } })
const emit = defineEmits(["update:visible", "create"])
const LABELS = { wo_date: "WO Date", source_location: "", planned_start_date: "Planned Start Date", planned_end_date: "Planned End Date", expected_delivery_date: "Expected Delivery Date" }
const values = reactive({})
const error = ref("")
const lotsText = computed(() => props.lines.map((line) => `${line.lot} · ${line.item}`).join(", "))
watch(() => props.visible, (visible) => {
	if (!visible) return
	Object.assign(values, { wo_date: props.today, source_location: "", planned_start_date: props.today, planned_end_date: "", expected_delivery_date: "" })
	error.value = ""
})
function create() {
	const labels = { ...LABELS, source_location: props.bulk ? "Source Stock Location" : "Delivery Location" }
	const missing = Object.entries(labels).filter(([field]) => !values[field]).map(([, label]) => label)
	if (missing.length) { error.value = `Enter ${missing.join(", ")}.`; return }
	emit("create", { ...values })
}
</script>

<style scoped>
.woa-dialog__lead { margin: 0 0 12px; color: var(--erp-text-muted); }
.woa-dialog__fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-bottom: 12px; }
@media (max-width: 640px) { .woa-dialog__fields { grid-template-columns: minmax(0, 1fr); } }
</style>
