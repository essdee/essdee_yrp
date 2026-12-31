<script setup>
import { computed, ref, watch } from "vue"
import { getAttendanceDay, saveAttendance } from "@/api/sales-rep"
import { formatDatetime } from "@/components/list/format"
import VisitDialog from "./VisitDialog.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Button from "@/components/ui/Button.vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"

const props = defineProps({ person: { type: String, default: "" }, date: { type: String, default: "" } })
const open = defineModel("open", { type: Boolean, default: false })
const emit = defineEmits(["changed"])
const data = ref(null)
const visitName = ref("")
const visitOpen = ref(false)
const values = ref({})
const error = ref("")
const busy = ref(false)
const editable = computed(() => data.value?.can_edit && data.value?.attendance?.source !== "HRMS Import")
let request = 0
watch(() => [open.value, props.person, props.date], async () => {
	const version = ++request
	if (!open.value || !props.person || !props.date) return
	data.value = null
	error.value = ""
	busy.value = true
	try {
		const result = await getAttendanceDay(props.person, props.date)
		if (version !== request) return
		data.value = result
		const row = result.attendance || {}
		values.value = { status: row.status || "Closed", station: row.station || "headquarters", start_market: row.start_market || "", check_in: row.check_in?.replace(" ", "T") || `${props.date}T09:00`, check_out: row.check_out?.replace(" ", "T") || "", total_km_travelled: row.total_km_travelled || 0, remarks: row.remarks || "" }
	} catch (e) { if (version === request) error.value = e.message }
	finally { if (version === request) busy.value = false }
}, { immediate: true })
async function save() {
	busy.value = true
	error.value = ""
	try {
		await saveAttendance(props.person, props.date, values.value)
		emit("changed")
		open.value = false
	} catch (e) { error.value = e.message }
	finally { busy.value = false }
}
</script>

<template>
	<Dialog v-model:open="open" :title="`${date} — ${data?.person.sales_person_name || person}`" size="document">
		<p v-if="error" role="alert" class="text-ink-red-4">{{ error }}</p>
		<p v-if="busy && !data" role="status">Loading attendance…</p>
		<template v-if="data">
			<h3 class="mb-3 font-semibold">Attendance</h3><p v-if="data.edit_error" class="mb-3 text-sm text-ink-gray-5">{{ data.edit_error }}</p>
			<div class="grid gap-3 sm:grid-cols-2">
				<Select v-model="values.status" label="Status" :options="[{ value: 'Closed', label: 'Present (Closed)' }, { value: 'Open', label: 'Present (Open)' }, { value: 'NA', label: 'Absent' }]" :disabled="!editable" />
				<Select v-model="values.station" label="Station" :options="['headquarters', 'ex_headquarters', 'outstation']" :disabled="!editable" />
				<Input v-model="values.check_in" label="Check In" type="datetime-local" :disabled="!editable" />
				<Input v-model="values.check_out" label="Check Out" type="datetime-local" :disabled="!editable" />
				<Input v-model="values.start_market" label="Start Market" :disabled="!editable" />
				<Input v-model="values.total_km_travelled" label="KM Travelled" type="number" min="0" :disabled="!editable" />
				<Input v-model="values.remarks" label="Remarks" :disabled="!editable" />
			</div>
			<h3 class="mt-5 mb-2 font-semibold">Working / Visits</h3>
			<div v-for="visit in data.visits" :key="visit.name" class="border-b border-outline-gray-1 py-2 text-sm">
				<button type="button" class="text-left text-accent underline" @click="visitName = visit.name; visitOpen = true">{{ formatDatetime(visit.visit_datetime) }} · {{ visit.customer_name }} · {{ visit.retailer_name || visit.visit_type }} · {{ visit.total_boxes }} boxes</button>
				<p class="whitespace-pre-wrap text-ink-gray-5">{{ visit.notes }}</p>
			</div>
			<p v-if="!data.visits.length" class="text-sm text-ink-gray-5">No visits for this day.</p>
		</template>
		<template #footer><Button v-if="editable" :loading="busy" @click="save">Save Attendance</Button><Button variant="outline" @click="open = false">Close</Button></template>
	</Dialog>
	<VisitDialog v-if="visitName" v-model:open="visitOpen" :name="visitName" />
</template>
