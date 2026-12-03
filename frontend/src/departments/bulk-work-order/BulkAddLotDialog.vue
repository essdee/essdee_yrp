<template>
	<Dialog :visible="visible" modal header="Add Lot" class="erp-dialog--sm" @update:visible="close">
		<div class="bulk-add-lot">
			<LinkField v-model="lot" label="Lot *" doctype="SD YRP Lot" input-id="bulk-add-lot" :disabled="busy" :allow-create="false" show-clear />
			<Message severity="info" :closable="false">The Lot gets one row for each Item / Item Production Detail it has for {{ processName }}.</Message>
			<Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
		</div>
		<template #footer>
			<Button label="Cancel" severity="secondary" text :disabled="busy" @click="close" />
			<Button label="Add Lot" icon="pi pi-plus" :loading="busy" :disabled="!lot" @click="add" />
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import { ref, watch } from "vue"

import { getWorkOrderSelectionContext } from "../../api/fabricStore.js"
import LinkField from "../../components/common/LinkField.vue"
import { newLotRows } from "./bulkWorkOrder.js"

const props = defineProps({
	visible: { type: Boolean, default: false },
	lots: { type: Array, default: () => [] },
	processName: { type: String, default: "" },
})
const emit = defineEmits(["update:visible", "add"])
const lot = ref("")
const busy = ref(false)
const error = ref("")

watch(() => props.visible, (visible) => { if (visible) { lot.value = ""; error.value = "" } })

function close() { if (!busy.value) emit("update:visible", false) }

async function add() {
	busy.value = true
	error.value = ""
	try {
		const context = await getWorkOrderSelectionContext(lot.value, props.processName)
		const rows = newLotRows(props.lots, lot.value, context?.options || [])
		if (!rows.length) {
			error.value = `Lot ${lot.value} has no new Item for Process ${props.processName}.`
			return
		}
		emit("add", rows)
		emit("update:visible", false)
	} catch (reason) {
		error.value = reason?.message || `Unable to add Lot ${lot.value}.`
	} finally {
		busy.value = false
	}
}
</script>

<style scoped>
.bulk-add-lot { display: grid; gap: var(--erp-space-3); }
</style>
