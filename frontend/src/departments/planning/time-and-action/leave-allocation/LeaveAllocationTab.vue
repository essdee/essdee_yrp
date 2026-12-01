<template>
	<section class="la-tab" aria-label="Leave Allocation">
		<div class="la-tab__bar">
			<LinkField v-model="workStation" doctype="YRP Work Station" label="Work Station" placeholder="Select a Work Station" :filters="{ disabled: 0 }" class="la-tab__station" />
			<div class="la-tab__actions">
				<span v-if="autosaveLabel" class="la-autosave" :class="`la-autosave--${autosaveTone}`" role="status" aria-live="polite"><i :class="autosaveIcon" aria-hidden="true" />{{ autosaveLabel }}</span>
				<Button v-if="view && canWrite" label="Reset to default holidays" icon="pi pi-replay" size="small" severity="secondary" text :disabled="busy" @click="confirmReset" />
			</div>
		</div>
		<Message v-if="error" severity="error" :closable="false" role="alert">{{ error }}</Message>
		<div v-if="!workStation" class="la-tab__empty"><i class="pi pi-calendar" aria-hidden="true" />Select a Work Station to see its leave days.</div>
		<div v-else-if="loading && !view" class="la-tab__empty"><i class="pi pi-spin pi-spinner" aria-hidden="true" />Loading leave days…</div>
		<template v-else-if="view">
			<p class="la-tab__source">
				<template v-if="view.has_custom_holidays">{{ holidays.length }} leave days saved on {{ view.work_station }}.</template>
				<template v-else>Showing the default Holiday List <strong>{{ view.holiday_list }}</strong>. Your first change saves them on {{ view.work_station }}.</template>
			</p>
			<div class="la-tab__body">
				<div class="la-calendar">
					<div class="la-calendar__head">
						<Button icon="pi pi-chevron-left" size="small" severity="secondary" text rounded aria-label="Previous month" @click="go(-1)" />
						<strong>{{ monthTitle(month.year, month.month) }}</strong>
						<Button icon="pi pi-chevron-right" size="small" severity="secondary" text rounded aria-label="Next month" @click="go(1)" />
					</div>
					<div class="la-calendar__grid" role="grid" :aria-label="monthTitle(month.year, month.month)">
						<span v-for="weekday in WEEKDAYS" :key="weekday" class="la-calendar__weekday" role="columnheader">{{ weekday }}</span>
						<template v-for="(week, index) in weeks" :key="index">
							<template v-for="(cell, column) in week" :key="cell?.date || `${index}-${column}`">
								<span v-if="!cell" class="la-calendar__blank" />
								<button
									v-else
									type="button"
									class="la-calendar__day"
									:class="{ 'la-calendar__day--leave': cell.holiday, 'la-calendar__day--weekly': cell.holiday?.weekly_off, 'la-calendar__day--today': cell.date === today }"
									:aria-pressed="Boolean(cell.holiday)"
									:aria-label="`${formatDisplayDate(cell.date)}${cell.holiday ? ' leave' : ''}`"
									:disabled="!canWrite"
									@click="toggle(cell.date)"
									@mouseenter="cell.holiday && hoverCard.show($event.currentTarget, dayCard(cell.holiday))"
									@mouseleave="hoverCard.scheduleHide()"
								>{{ cell.day }}</button>
							</template>
						</template>
					</div>
					<p class="la-calendar__hint">{{ canWrite ? "Click a day to add or remove a leave day." : "You can view these leave days only." }}</p>
				</div>
				<div class="la-list">
					<div class="la-list__add">
						<DateField v-model="newDate" label="Add a leave day" :disabled="!canWrite" />
						<Button label="Add" icon="pi pi-plus" size="small" severity="secondary" :disabled="!canWrite || !newDate" @click="addDate" />
					</div>
					<table class="la-list__table">
						<thead><tr><th>Date</th><th>Description</th><th>Weekly Off</th><th><span class="sr-only">Remove</span></th></tr></thead>
						<tbody>
							<tr v-for="row in monthHolidays" :key="row.holiday_date">
								<td class="la-list__date">{{ formatDisplayDate(row.holiday_date) }}</td>
								<td><InputText :model-value="row.description" size="small" fluid :disabled="!canWrite" :aria-label="`Description of ${formatDisplayDate(row.holiday_date)}`" @update:model-value="edit(row.holiday_date, { description: $event })" /></td>
								<td><Checkbox :model-value="Boolean(row.weekly_off)" binary :disabled="!canWrite" :aria-label="`${formatDisplayDate(row.holiday_date)} is a weekly off`" @update:model-value="edit(row.holiday_date, { weekly_off: $event ? 1 : 0 })" /></td>
								<td><Button icon="pi pi-trash" size="small" severity="danger" text rounded :disabled="!canWrite" :aria-label="`Remove ${formatDisplayDate(row.holiday_date)}`" @click="toggle(row.holiday_date)" /></td>
							</tr>
							<tr v-if="!monthHolidays.length"><td colspan="4" class="la-list__none">No leave days in {{ monthTitle(month.year, month.month) }}.</td></tr>
						</tbody>
					</table>
				</div>
			</div>
		</template>
		<AllocationHoverCard ref="hoverCard" />
	</section>
</template>

<script setup>
import Button from "primevue/button"
import Checkbox from "primevue/checkbox"
import InputText from "primevue/inputtext"
import Message from "primevue/message"
import { useConfirm } from "primevue/useconfirm"
import { computed, onActivated, reactive, ref, watch } from "vue"

import { getWorkStationHolidays, resetWorkStationHolidays, saveWorkStationHolidays } from "../../../../api/leaveAllocation.js"
import DateField from "../../../../components/common/DateField.vue"
import LinkField from "../../../../components/common/LinkField.vue"
import { formatDisplayDate } from "../../../../utils/dateFormat.js"
import { createAutosave, savingLabel } from "../cutting-allocation/cuttingAllocation.js"
import AllocationHoverCard from "../finishing-allocation/AllocationHoverCard.vue"
import {
	WEEKDAYS, dayCard, holidayPayload, holidaysInMonth, monthGrid, monthTitle, shiftMonth, toggleLeaveDay, updateHoliday,
} from "./leaveAllocation.js"

/** Leave days of one Work Station as a month calendar and list, autosaved; allocations using it reschedule on save. */
const now = new Date()
const today = now.toLocaleDateString("en-CA")
const workStation = ref("")
const view = ref(null)
const holidays = ref([])
const loading = ref(false)
const busy = ref(false)
const error = ref("")
const newDate = ref("")
const month = reactive({ year: now.getFullYear(), month: now.getMonth() })
const hoverCard = ref(null)
const confirm = useConfirm()
const saveState = reactive({})
const autosave = createAutosave({
	save: (name, values) => saveWorkStationHolidays(name, values.holidays),
	state: saveState,
	onSaved: (payload, name) => {
		if (name === workStation.value) view.value = { ...view.value, has_custom_holidays: payload.has_custom_holidays }
		error.value = ""
	},
	onError: (_name, reason) => { error.value = reason?.message || "Could not save the leave days." },
})
const autosaveLabel = computed(() => savingLabel(saveState))
const autosaveTone = computed(() => ({ "Not saved": "error", "Saving…": "saving" })[autosaveLabel.value] || "saved")
const autosaveIcon = computed(() => ({ error: "pi pi-exclamation-circle", saving: "pi pi-spin pi-spinner" })[autosaveTone.value] || "pi pi-check")
const canWrite = computed(() => Boolean(view.value?.can_write))
const weeks = computed(() => monthGrid(month.year, month.month, holidays.value))
const monthHolidays = computed(() => holidaysInMonth(holidays.value, month.year, month.month))
let sequence = 0

async function load(name) {
	const current = ++sequence
	if (name !== view.value?.work_station) view.value = null
	error.value = ""
	if (!name) return
	loading.value = true
	try {
		const payload = await getWorkStationHolidays(name)
		if (current !== sequence) return
		view.value = payload
		holidays.value = payload.holidays.map((row) => ({ ...row, holiday_date: String(row.holiday_date) }))
	} catch (reason) {
		if (current === sequence) error.value = reason?.message || "Unable to load the leave days."
	} finally {
		if (current === sequence) loading.value = false
	}
}

function change(next) {
	holidays.value = next
	autosave.queue(workStation.value, "holidays", holidayPayload(next))
}
const toggle = (date) => change(toggleLeaveDay(holidays.value, date))
const edit = (date, values) => change(updateHoliday(holidays.value, date, values))
const go = (step) => Object.assign(month, shiftMonth(month.year, month.month, step))

function addDate() {
	const date = String(newDate.value)
	if (!holidays.value.some((row) => row.holiday_date === date)) toggle(date)
	const [year, monthNumber] = date.split("-").map(Number)
	Object.assign(month, { year, month: monthNumber - 1 })
	newDate.value = ""
}

function confirmReset() {
	confirm.require({
		header: "Reset to default holidays",
		message: `Replace every leave day of ${view.value.work_station} with the days of Holiday List ${view.value.holiday_list}? Your changes to these leave days are lost.`,
		acceptLabel: "Reset",
		rejectLabel: "Cancel",
		accept: async () => {
			busy.value = true
			try {
				const payload = await resetWorkStationHolidays(view.value.work_station)
				view.value = payload
				holidays.value = payload.holidays.map((row) => ({ ...row, holiday_date: String(row.holiday_date) }))
			} catch (reason) {
				error.value = reason?.message || "Could not reset the leave days."
			} finally {
				busy.value = false
			}
		},
	})
}

watch(workStation, load)
onActivated(() => workStation.value && load(workStation.value))
defineExpose({ settle: autosave.settle })
</script>

<style scoped>
.la-tab { display: grid; gap: var(--erp-space-3); }
.la-tab__bar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--erp-space-3); }
.la-tab__station { width: 280px; }
.la-tab__actions { display: flex; align-items: center; gap: var(--erp-space-2); }
.la-autosave { display: inline-flex; align-items: center; gap: 6px; font-size: var(--erp-font-size-table); color: var(--erp-text-muted); }
.la-autosave--saved { color: var(--erp-success-text); }
.la-autosave--error { color: var(--erp-danger); font-weight: 600; }
.la-tab__source { margin: 0; color: var(--erp-text-secondary); }
.la-tab__empty { display: flex; align-items: center; justify-content: center; gap: var(--erp-space-2); min-height: 200px; border: 1px dashed var(--erp-border); border-radius: var(--erp-radius-md); color: var(--erp-text-muted); }
.la-tab__body { display: grid; grid-template-columns: minmax(300px, 380px) minmax(0, 1fr); align-items: start; gap: var(--erp-space-4); }
.la-calendar { display: grid; gap: var(--erp-space-2); padding: var(--erp-space-3); border: 1px solid var(--erp-border); border-radius: var(--erp-radius-md); background: var(--erp-surface); }
.la-calendar__head { display: flex; align-items: center; justify-content: space-between; }
.la-calendar__grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.la-calendar__weekday { text-align: center; font-size: var(--erp-font-size-table); color: var(--erp-text-muted); }
.la-calendar__day { aspect-ratio: 1; border: 1px solid transparent; border-radius: var(--erp-radius-sm); background: none; color: var(--erp-text); font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; }
.la-calendar__day:hover:not(:disabled) { border-color: var(--erp-accent); }
.la-calendar__day:disabled { cursor: default; }
.la-calendar__day--today { border-color: var(--erp-border); font-weight: 700; }
.la-calendar__day--leave { background: var(--erp-danger-soft); color: var(--erp-danger); font-weight: 600; }
.la-calendar__day--weekly { background: var(--erp-surface-muted); color: var(--erp-text-secondary); }
.la-calendar__hint { margin: 0; font-size: var(--erp-font-size-table); color: var(--erp-text-muted); }
.la-list { display: grid; gap: var(--erp-space-3); }
.la-list__add { display: flex; align-items: flex-end; gap: var(--erp-space-2); max-width: 360px; }
.la-list__table { width: 100%; border-collapse: collapse; font-size: var(--erp-font-size-table); }
.la-list__table th { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--erp-border); color: var(--erp-text-muted); font-weight: 600; }
.la-list__table td { padding: 4px 8px; border-bottom: 1px solid var(--erp-border-subtle); }
.la-list__date { white-space: nowrap; font-variant-numeric: tabular-nums; }
.la-list__none { color: var(--erp-text-muted); text-align: center; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 900px) {
	.la-tab__body { grid-template-columns: 1fr; }
}
</style>
