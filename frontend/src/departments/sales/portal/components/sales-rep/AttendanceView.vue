<script setup>
import { computed, ref, useTemplateRef, watch } from "vue"
import { useRoute } from "vue-router"
import { getAttendance, searchSalesPersons } from "@/api/sales-rep"
import { formatDate, formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import { shiftToday } from "@/config/reports/dates"
import { can } from "@/permissions"
import { downloadTable } from "@/utils/export"
import AttendanceDayDialog from "./AttendanceDayDialog.vue"
import { attendanceColumns, attendanceTime, buildCalendar, captureAttendance, IDENTITY_COLUMNS, isPresent, workingHours } from "./attendance"

/** Fusion's Attendance calendar of one Sales Person, and (on the Attendance Report tab) the P grid of everyone. */
const props = defineProps({ salesPerson: { type: String, default: "" }, fromDate: { type: String, default: "" }, toDate: { type: String, default: "" } })
const route = useRoute()
const report = computed(() => route.query.tab === "attendance_report")
const from = ref(`${shiftToday().slice(0, 7)}-01`)
const to = ref(shiftToday())
const person = ref(props.salesPerson)
const data = ref(null)
const error = ref("")
const loading = ref(false)
const page = ref(0)
const pageSize = ref("31")
const count = computed(() => Number(pageSize.value))
const pinned = ref(new Set(IDENTITY_COLUMNS.map((column) => column.key)))
const selected = ref(null)
const dayOpen = ref(false)
const calendar = useTemplateRef("calendar")
const today = shiftToday()
const PAGE_SIZES = ["14", "31", "62"].map((size) => ({ value: size, label: `${size} dates` }))

const visibleDates = computed(() => (data.value?.dates || []).slice(page.value * count.value, (page.value + 1) * count.value))
const columns = computed(() => attendanceColumns(visibleDates.value, pinned.value))
const calendarPerson = computed(() => data.value?.people.find((p) => p.name === person.value))
const cells = computed(() => (calendarPerson.value ? buildCalendar(from.value, to.value, calendarPerson.value.attendance, data.value.boxes, today) : []))
const totals = computed(() => {
	const days = cells.value.filter((cell) => !cell.outOfRange && cell.status !== "future")
	const present = days.filter((cell) => cell.status === "present").length
	return { present, absent: days.length - present, boxes: Object.values(data.value?.boxes ?? {}).reduce((sum, boxes) => sum + boxes, 0) }
})

function togglePin(key) {
	const next = new Set(pinned.value)
	next.has(key) ? next.delete(key) : next.add(key)
	pinned.value = next
}

let request = 0
async function load() {
	const version = ++request
	if (!report.value && !person.value) {
		data.value = null
		loading.value = false
		return
	}
	loading.value = true
	error.value = ""
	try {
		const result = await getAttendance({ from_date: from.value, to_date: to.value, sales_person: report.value ? undefined : person.value, report: report.value ? 1 : 0 })
		if (version !== request) return
		data.value = result
		page.value = 0
	} catch (e) {
		if (version === request) error.value = e.message
	} finally {
		if (version === request) loading.value = false
	}
}

function openDay(name, date) {
	selected.value = { person: name, date }
	dayOpen.value = true
}

async function exportRows() {
	error.value = ""
	try {
		const dates = data.value.dates
		await downloadTable({
			title: `Attendance_${from.value}_${to.value}`,
			fileFormat: "xlsx",
			columns: [
				...IDENTITY_COLUMNS.map((column) => ({ fieldname: column.key, label: column.label, type: "data" })),
				...dates.map((date) => ({ fieldname: date, label: formatDate(date), type: "data" })),
				{ fieldname: "total_present", label: "Present Days", type: "int" },
			],
			rows: data.value.people.map((p) => ({ ...p, ...Object.fromEntries(dates.map((date) => [date, isPresent(p.attendance[date]) ? "P" : ""])) })),
		})
	} catch (e) {
		error.value = e.message
	}
}


watch(() => [props.salesPerson, props.fromDate, props.toDate], ([p, f, t]) => { if (p) person.value = p; if (f) from.value = f; if (t) to.value = t }, { immediate: true })
watch([from, to, person, report], load, { immediate: true })
</script>

<template>
	<section class="flex min-h-0 flex-col gap-4 overflow-auto" data-attendance-view>
		<Teleport defer to="[data-workspace-header-slot]">
			<Button variant="outline" :loading="loading" title="Refresh" aria-label="Refresh" @click="load"><Icon v-if="!loading" name="refresh" :size="15" /></Button>
		</Teleport>
		<div class="flex flex-wrap items-end gap-3">
			<LinkInput v-if="!report" v-model="person" doctype="Sales Person" label="Sales Person" placeholder="Select Sales Person..." :search="searchSalesPersons" class="w-full sm:w-64" />
			<Input v-model="from" type="date" label="From Date" />
			<Input v-model="to" type="date" label="To Date" :min="from" />
			<template v-if="report">
				<Button variant="solid" :loading="loading" @click="load"><Icon v-if="!loading" name="refresh" :size="14" />Generate</Button>
				<Button v-if="can('components.attendanceReport.export')" variant="outline" :disabled="!data?.people.length || loading" @click="exportRows"><Icon name="download" :size="14" />XLSX</Button>
			</template>
		</div>
		<p v-if="error" role="alert" class="rounded-lg border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4">{{ error }}</p>
		<p v-if="!report && !person" class="py-16 text-center text-sm text-ink-gray-5">Select a Sales Person to view the attendance calendar.</p>
		<p v-else-if="loading && !data" role="status" class="py-16 text-center text-sm text-ink-gray-5">Loading attendance…</p>
		<template v-else-if="data && !error">
			<template v-if="report">
				<div v-if="data.dates.length" class="flex flex-wrap items-center justify-between gap-3 text-sm">
					<div class="flex flex-wrap items-center gap-3">
						<Select v-model="pageSize" :options="PAGE_SIZES" aria-label="Dates per view" class="w-32" @update:model-value="page = 0" />
						<Button variant="outline" aria-label="Previous dates" title="Previous dates" :disabled="!page" @click="page--"><Icon name="chevronLeft" :size="15" /></Button>
						<span class="text-xs text-ink-gray-5 tabular-nums">{{ formatDate(visibleDates[0]) }} – {{ formatDate(visibleDates.at(-1)) }} · {{ page * count + 1 }}-{{ page * count + visibleDates.length }} of {{ data.dates.length }}</span>
						<Button variant="outline" aria-label="Next dates" title="Next dates" :disabled="(page + 1) * count >= data.dates.length" @click="page++"><Icon name="chevronRight" :size="15" /></Button>
					</div>
					<span class="text-xs text-ink-gray-5">Use the pin icon in any visible column header to freeze it.</span>
				</div>
				<p v-if="!data.people.length" class="py-16 text-center text-sm text-ink-gray-5">No Sales Persons with HRMS attendance found</p>
				<div v-else class="overflow-auto rounded-lg border border-outline-gray-2">
					<table class="min-w-max border-collapse text-sm">
						<thead>
							<tr>
								<th v-for="column in columns" :key="column.key" :class="column.pinned && 'sticky z-10'" :style="{ minWidth: `${column.width}px`, left: `${column.left}px` }" class="border-b border-outline-gray-3 bg-surface-cards px-3 py-2 text-left text-xs font-semibold text-ink-gray-6">
									<span class="flex items-center justify-between gap-1.5">
										<span class="truncate">{{ column.label }}</span>
										<button type="button" class="flex size-5.5 items-center justify-center rounded-sm text-ink-gray-5 hover:bg-accent-soft hover:text-accent" :class="column.pinned && 'bg-accent-soft text-accent'" :aria-label="`${column.pinned ? 'Unpin' : 'Pin'} ${column.label}`" :title="`${column.pinned ? 'Unpin' : 'Pin'} ${column.label}`" :aria-pressed="column.pinned" @click="togglePin(column.key)">
											<Icon :name="column.pinned ? 'pinOff' : 'pin'" :size="12" />
										</button>
									</span>
								</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="p in data.people" :key="p.name" class="border-t border-outline-gray-1">
								<td v-for="column in columns" :key="column.key" :class="column.pinned && 'sticky'" :style="{ left: `${column.left}px` }" class="border-r border-outline-gray-1 bg-surface-cards px-3 py-2">
									<button v-if="column.date" type="button" class="flex min-h-7 w-full items-center justify-center" :disabled="column.key > today" :aria-label="`${p.sales_person_name} ${column.key}`" @click="openDay(p.name, column.key)">
										<span v-if="isPresent(p.attendance[column.key])" class="inline-flex size-6.5 items-center justify-center rounded-full bg-surface-green-1 text-xs font-bold text-ink-green-3">P</span>
									</button>
									<span v-else-if="column.key === 'total_present'" class="inline-flex h-6.5 min-w-8 items-center justify-center rounded-full bg-surface-green-1 px-2 text-xs font-bold text-ink-green-3">{{ p.total_present }}</span>
									<span v-else>{{ p[column.key] ?? "—" }}</span>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</template>
			<p v-else-if="!calendarPerson" class="py-16 text-center text-sm text-ink-gray-5">No sales representatives found.</p>
			<div v-else ref="calendar" class="bg-surface-cards p-1" data-attendance-calendar>
				<div class="mb-3 flex flex-wrap items-start justify-between gap-2 px-1">
					<div>
						<div class="flex items-center gap-2">
							<Icon name="user" :size="16" class="text-accent" />
							<span class="text-sm font-semibold text-ink-gray-9">{{ calendarPerson.sales_person_name }}</span>
							<span class="text-xs text-ink-gray-5">({{ calendarPerson.name }})</span>
						</div>
						<div class="mt-1 flex items-center gap-1.5 text-xs font-medium text-ink-gray-9">
							<Icon name="calendar" :size="13" class="text-accent" />
							<span>Attendance period: <span class="font-semibold tabular-nums">{{ formatDate(from) }} — {{ formatDate(to) }}</span></span>
						</div>
					</div>
					<div class="flex items-center gap-3 text-xs font-semibold">
						<span class="flex items-center gap-1.5 text-ink-gray-9"><span class="size-3 rounded-full bg-surface-green-3" />Present: {{ totals.present }}</span>
						<span class="flex items-center gap-1.5 text-ink-gray-9"><span class="size-3 rounded-full bg-ink-red-3" />Absent: {{ totals.absent }}</span>
						<span class="flex items-center gap-1.5 text-ink-amber-3"><Icon name="package" :size="12" />Boxes: {{ formatNumber(totals.boxes) }}</span>
						<button type="button" class="flex size-8 items-center justify-center rounded-lg text-ink-gray-5 hover:bg-surface-gray-2" title="Copy calendar to clipboard" aria-label="Screenshot" @click="captureAttendance(calendar)"><Icon name="camera" :size="16" /></button>
					</div>
				</div>
				<div class="rounded-xl border border-outline-gray-2">
					<div class="grid grid-cols-7 rounded-t-xl border-b border-outline-gray-2 bg-surface-gray-1">
						<div v-for="label in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']" :key="label" class="py-2.5 text-center text-xs font-bold tracking-wide text-ink-gray-9 uppercase">{{ label }}</div>
					</div>
					<div class="grid grid-cols-7 overflow-hidden rounded-b-xl">
						<button
							v-for="cell in cells"
							:key="cell.date"
							type="button"
							class="flex min-h-22 flex-col justify-start border-r border-b border-outline-gray-1 p-1.5 text-left sm:min-h-24"
							:class="cell.outOfRange ? 'bg-surface-gray-1' : cell.status === 'future' ? 'bg-surface-gray-2' : cell.status === 'present' ? 'bg-surface-green-1 hover:brightness-95' : 'bg-surface-red-1 hover:brightness-95'"
							:disabled="cell.outOfRange || cell.status === 'future'"
							:data-calendar-day="cell.date"
							@click="openDay(calendarPerson.name, cell.date)"
						>
							<span class="flex items-start justify-between">
								<span class="flex items-center gap-1 text-sm leading-none font-bold" :class="cell.outOfRange ? 'text-ink-gray-4' : cell.isToday ? 'text-accent' : cell.status === 'future' ? 'text-ink-gray-5' : 'text-ink-gray-9'">
									<span v-if="cell.month" class="rounded-sm px-1 py-0.5 text-[10px] font-extrabold tracking-wide uppercase" :class="cell.outOfRange ? 'bg-surface-gray-2 text-ink-gray-4' : 'bg-accent-soft text-accent'">{{ cell.month }}</span>
									{{ cell.day }}
								</span>
								<span v-if="!cell.outOfRange && cell.status !== 'future'" class="size-2.5 shrink-0 rounded-full" :class="cell.status === 'present' ? 'bg-surface-green-3' : 'bg-ink-red-3'" />
							</span>
							<template v-if="cell.status === 'present'">
								<span v-if="cell.attendance.station" class="mt-1 flex items-center gap-0.5 truncate text-xs font-medium text-ink-green-3"><Icon name="mapPin" :size="9" />{{ cell.attendance.station }}</span>
								<span class="mt-0.5 flex items-center gap-0.5 text-xs font-medium text-ink-gray-8"><Icon name="clock" :size="8" />{{ attendanceTime(cell.attendance.check_in) }}</span>
								<span v-if="cell.attendance.check_out" class="mt-0.5 flex items-center gap-0.5 text-xs text-ink-gray-7"><Icon name="clock" :size="8" />{{ attendanceTime(cell.attendance.check_out) }}</span>
								<span v-if="workingHours(cell.attendance)" class="mt-0.5 block text-[11px] font-semibold text-ink-blue-link">{{ workingHours(cell.attendance) }}</span>
								<span v-if="cell.boxes" class="mt-0.5 flex items-center gap-0.5 text-[11px] font-semibold text-ink-amber-3"><Icon name="package" :size="8" />{{ formatNumber(cell.boxes) }}</span>
							</template>
						</button>
					</div>
				</div>
			</div>
		</template>
		<AttendanceDayDialog v-if="selected" v-model:open="dayOpen" v-bind="selected" @changed="load" />
	</section>
</template>
