<template>
	<Dialog :visible="visible" modal class="erp-dialog--sm" header="Add Lot" :dismissable-mask="false" @update:visible="emit('update:visible', $event)">
		<div class="simple-dialog-form">
			<div class="simple-field">
				<span class="required">Lot</span>
				<LinkField v-model="lot" doctype="SD YRP Lot" :search-handler="searchAddableLots" :allow-create="false" :show-open-button="false" placeholder="Search lot or item" empty-message="No lot without a cutting Work Order matches." aria-label="Lot" />
			</div>
			<label class="simple-field">
				<span class="required">Cutting Unit</span>
				<select v-model="supplier" class="erp-native-select" aria-label="Cutting Unit">
					<option value="" disabled>Select unit</option>
					<option v-for="unit in units" :key="unit.name" :value="unit.name">{{ unit.supplier_name || unit.name }}</option>
				</select>
			</label>
			<Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
		</div>
		<template #footer>
			<Button label="Cancel" severity="secondary" text :disabled="saving" @click="emit('update:visible', false)" />
			<Button label="Create Work Order" icon="pi pi-check" :loading="saving" :disabled="!lot || !supplier" @click="create" />
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import { useToast } from "primevue/usetoast"
import { ref, watch } from "vue"

import { createLotWorkOrder, searchAddableLots } from "../../../api/simpleCutting.js"
import LinkField from "../../../components/common/LinkField.vue"
import { newWorkOrderDefaults } from "./simpleCutting.js"

const props = defineProps({
	visible: { type: Boolean, default: false },
	units: { type: Array, default: () => [] },
})
const emit = defineEmits(["update:visible", "created"])

const toast = useToast()
const lot = ref("")
const supplier = ref("")
const error = ref("")
const saving = ref(false)

async function create() {
	saving.value = true
	error.value = ""
	try {
		const result = await createLotWorkOrder(lot.value, supplier.value)
		toast.add({ severity: "success", summary: "Work Order created", detail: result.work_order, life: 3000 })
		emit("update:visible", false)
		emit("created", result.lot)
	} catch (reason) {
		error.value = reason?.message || "Unable to create the Work Order."
	} finally {
		saving.value = false
	}
}

watch(
	() => props.visible,
	(visible) => {
		if (!visible) return
		lot.value = ""
		supplier.value = newWorkOrderDefaults(props.units).supplier || ""
		error.value = ""
	},
)
</script>
