<template>
	<Dialog :visible="visible" modal :closable="!busy" :dismissable-mask="false" header="Create Purchase Order" class="erp-dialog--md" @update:visible="emit('update:visible', $event)">
		<div class="pmr-fields"><LinkField v-model="deliveryLocation" doctype="Supplier" label="Delivery Location *" required :allow-create="false" :invalid="Boolean(errors.delivery_location)" /><DateField v-model="deliveryDate" label="Delivery Date *" required :invalid="Boolean(errors.delivery_date)" /></div>
		<Message v-if="errors.message" severity="error" :closable="false">{{ errors.message }}</Message>
		<p class="pmr-muted">Draft Purchase Order rows (lot-wise):</p>
		<PoMaterialRequestYarnTable :rows="yarns" label="Draft Purchase Order rows" />
		<template #footer><Button label="Cancel" severity="secondary" text :disabled="busy" @click="emit('update:visible', false)" /><Button label="Create Draft" icon="pi pi-plus" :loading="busy" @click="create" /></template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import { ref } from "vue"
import DateField from "../../../components/common/DateField.vue"
import LinkField from "../../../components/common/LinkField.vue"
import PoMaterialRequestYarnTable from "./PoMaterialRequestYarnTable.vue"

defineProps({ visible: Boolean, busy: Boolean, yarns: { type: Array, default: () => [] } })
const emit = defineEmits(["update:visible", "create"])
const deliveryLocation = ref("")
const deliveryDate = ref(null)
const errors = ref({})
function create() {
	errors.value = {}
	if (!deliveryLocation.value) errors.value.delivery_location = "Delivery Location is required."
	if (!deliveryDate.value) errors.value.delivery_date = "Delivery Date is required."
	if (Object.keys(errors.value).length) { errors.value.message = "Enter Delivery Location and Delivery Date."; return }
	emit("create", { delivery_location: deliveryLocation.value, delivery_date: deliveryDate.value })
}
</script>

<style scoped>
.pmr-fields { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; margin-bottom: 14px; }
.pmr-muted { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
@media(max-width:640px) { .pmr-fields { grid-template-columns: minmax(0,1fr); } }
</style>
