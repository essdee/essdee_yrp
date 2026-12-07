<template>
	<Button label="Update Start Date" icon="pi pi-calendar" severity="secondary" outlined size="small" :disabled="disabled || busy" @click="open" />
	<Dialog v-model:visible="visible" modal :header="`Update Start Date of ${data.name}`" :breakpoints="{ '640px': '95vw' }" class="erp-dialog--sm">
		<div class="ta-start-date">
			<DateField v-model="startDate" label="Start Date *" :invalid="!startDate" />
			<Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
		</div>
		<template #footer>
			<Button label="Cancel" severity="secondary" text :disabled="busy" @click="visible = false" />
			<Button label="Update Start Date" icon="pi pi-check" :loading="busy" :disabled="!startDate || startDate === data.start_date" @click="save" />
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import { useToast } from "primevue/usetoast"
import { ref } from "vue"

import { updateStartDate } from "../../../api/timeAndAction.js"
import DateField from "../../../components/common/DateField.vue"
import { formatDisplayDate } from "../../../utils/dateFormat.js"

/** Moves the Start Date of a T&A with no actual dates; the server re-plans every action from it. */
const props = defineProps({
	data: { type: Object, required: true },
	disabled: { type: Boolean, default: false },
})
const emit = defineEmits(["updated"])
const toast = useToast()
const visible = ref(false)
const busy = ref(false)
const startDate = ref("")
const error = ref("")

function open() {
	startDate.value = props.data.start_date || ""
	error.value = ""
	visible.value = true
}

async function save() {
	busy.value = true
	error.value = ""
	try {
		await updateStartDate(props.data.name, startDate.value)
		visible.value = false
		toast.add({ severity: "success", summary: `Start Date of ${props.data.name} is now ${formatDisplayDate(startDate.value, "")}.`, life: 3000 })
		emit("updated")
	} catch (reason) {
		error.value = reason?.message || "Unable to update the Start Date."
	} finally {
		busy.value = false
	}
}
</script>

<style scoped>
.ta-start-date { display: grid; gap: var(--erp-space-2); }
</style>
