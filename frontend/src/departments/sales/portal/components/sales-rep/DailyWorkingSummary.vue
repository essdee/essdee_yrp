<script setup>
import { computed, reactive, ref, watch } from "vue"
import { getDailySummaries, getDailySummary, setDailySummaryStatus } from "@/api/sales-rep"
import { formatDate, formatDatetime, formatNumber } from "@/components/list/format"
import { usePanelState } from "@/composables/usePanelState"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"
import AttendanceDayDialog from "./AttendanceDayDialog.vue"
import { isPresent, workingHours } from "./attendance"

/** Fusion's Daily Summary: one card per day, and the day's detail with Close and Reopen. */
const filters = reactive({ from_date: "", to_date: "", status: "" })
const page = ref(1)
const PAGE_SIZE = 20
const STATUSES = [{ value: "", label: "All" }, "Open", "Closed"]
const STATIONS = { headquarters: "Headquarters", ex_headquarters: "Ex Headquarters", outstation: "Outstation" }
const data = ref(null)
const detail = ref(null)
const busy = ref(false)
const error = ref("")
const actionError = ref("")
const panel = usePanelState("daily-summary")
const day = ref(null)
const dayOpen = ref(false)

const totalPages = computed(() => Math.max(1, Math.ceil((data.value?.total_count ?? 0) / PAGE_SIZE)))
const people = computed(() => {
	const date = panel.name.value
	return (detail.value?.sales_persons ?? []).map((person) => ({ ...person, day: person.attendance[date] ?? null }))
})
const present = computed(() => people.value.filter((person) => isPresent(person.day)))
const absent = computed(() => people.value.filter((person) => !isPresent(person.day)))
const canEdit = computed(() => detail.value?.can_edit && detail.value.summary.status === "Open" && !detail.value.edit_error)

async function load() {
	busy.value = true
	error.value = ""
	try {
		data.value = await getDailySummaries({ ...filters, page: page.value, page_size: PAGE_SIZE })
	} catch (e) {
		error.value = e.message
	} finally {
		busy.value = false
	}
}

async function loadDetail() {
	detail.value = null
	actionError.value = ""
	if (!panel.name.value) return
	try {
		detail.value = await getDailySummary(panel.name.value)
	} catch (e) {
		actionError.value = e.message
	}
}

async function setStatus(status) {
	const message = status === "Closed" ? "Close this summary? Attendance for the day can no longer be edited." : "Reopen this summary? Attendance for the day can be edited again."
	if (!window.confirm(message)) return
	busy.value = true
	actionError.value = ""
	try {
		detail.value = await setDailySummaryStatus(panel.name.value, status)
		await load()
	} catch (e) {
		actionError.value = e.message
	} finally {
		busy.value = false
	}
}

function search() {
	page.value = 1
	load()
}

function weekday(date) {
	return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" })
}

function time(value) {
	return value ? String(value).slice(11, 16) : ""
}

function editDay(person) {
	day.value = { person: person.name, date: panel.name.value }
	dayOpen.value = true
}

watch(panel.name, loadDetail, { immediate: true })
load()
defineExpose({ refresh: load })
</script>

<template>
	<section class="space-y-4 overflow-auto p-3 sm:p-5" data-daily-summary>
		<Teleport defer to="[data-workspace-header-slot]">
			<Button variant="outline" :loading="busy" title="Refresh" aria-label="Refresh" @click="load"><Icon v-if="!busy" name="refresh" :size="15" /></Button>
		</Teleport>
		<div class="flex flex-col gap-3 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3">
			<Input v-model="filters.from_date" type="date" label="From Date" />
			<Input v-model="filters.to_date" type="date" label="To Date" />
			<div class="flex items-end gap-3">
				<Select v-model="filters.status" label="Status" :options="STATUSES" class="min-w-36" />
				<Button variant="solid" @click="search"><Icon name="search" :size="16" />Search</Button>
			</div>
		</div>
		<p v-if="busy && !data" role="status" class="py-16 text-center text-sm text-ink-gray-5">Loading summaries…</p>
		<p v-else-if="error" role="alert" class="rounded-xl border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4">{{ error }}</p>
		<div v-else-if="!data?.summaries.length" class="flex flex-col items-center gap-3 py-16 text-ink-gray-5">
			<Icon name="checkSquare" :size="40" class="text-ink-gray-4" />
			<p class="text-sm">No daily summaries found</p>
		</div>
		<template v-else>
			<div class="space-y-2">
				<button
					v-for="summary in data.summaries"
					:key="summary.summary_date"
					type="button"
					class="flex w-full flex-col gap-2 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-4 text-left hover:border-outline-gray-3 sm:flex-row sm:items-start sm:justify-between"
					:data-summary-date="summary.summary_date"
					@click="panel.show(summary.summary_date)"
				>
					<span class="min-w-0">
						<span class="mb-1 flex items-center gap-2 sm:gap-2.5">
							<Icon name="calendar" :size="16" class="shrink-0 text-ink-gray-5" />
							<span class="text-base font-semibold text-ink-gray-9 tabular-nums">{{ formatDate(summary.summary_date) }}</span>
							<span class="text-sm text-ink-gray-5">{{ weekday(summary.summary_date) }}</span>
							<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="summary.status === 'Open' ? 'bg-accent-soft text-accent' : 'bg-surface-green-1 text-ink-green-3'">{{ summary.status }}</span>
						</span>
						<span v-if="summary.status === 'Closed' && summary.closed_by" class="ml-6 block text-sm text-ink-gray-5">
							Closed by {{ summary.closed_by }}<template v-if="summary.closed_at"> on {{ formatDatetime(summary.closed_at) }}</template>
						</span>
					</span>
					<span class="ml-6 flex shrink-0 items-center gap-4 text-sm font-medium sm:ml-0 sm:gap-5">
						<span class="flex items-center gap-1.5" title="Present / Absent"><Icon name="users" :size="14" class="text-ink-green-3" /><span class="text-ink-green-3">{{ summary.total_present }}</span><span class="text-ink-gray-5">/</span><span class="text-ink-red-3">{{ summary.total_absent }}</span></span>
						<span class="flex items-center gap-1.5" title="Total Visits"><Icon name="eye" :size="14" class="text-accent" />{{ summary.total_visits }}</span>
						<span class="flex items-center gap-1.5" title="Total Boxes"><Icon name="package" :size="14" class="text-ink-amber-3" />{{ formatNumber(summary.total_boxes) }}</span>
					</span>
				</button>
			</div>
			<div v-if="totalPages > 1" class="flex flex-col items-center justify-between gap-3 pt-3 sm:flex-row">
				<p class="text-sm text-ink-gray-5">Page {{ page }} of {{ totalPages }} ({{ data.total_count }} total)</p>
				<div class="flex items-center gap-2">
					<Button variant="outline" :disabled="page <= 1" @click="page--; load()"><Icon name="chevronLeft" :size="16" /><span class="hidden sm:inline">Previous</span></Button>
					<Button variant="outline" :disabled="page >= totalPages" @click="page++; load()"><span class="hidden sm:inline">Next</span><Icon name="chevronRight" :size="16" /></Button>
				</div>
			</div>
		</template>

		<Dialog v-model:open="panel.open.value" :title="`Daily Working Summary — ${formatDate(panel.name.value)}`" size="document">
			<p v-if="actionError" role="alert" class="mb-3 rounded-lg border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4">{{ actionError }}</p>
			<p v-if="!detail && !actionError" role="status" class="py-10 text-center text-sm text-ink-gray-5">Loading daily summary…</p>
			<div v-else-if="detail" class="grid gap-3">
				<div class="flex items-center gap-2">
					<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="detail.summary.status === 'Open' ? 'bg-accent-soft text-accent' : 'bg-surface-green-1 text-ink-green-3'">{{ detail.summary.status }}</span>
					<span v-if="detail.summary.status === 'Closed' && detail.summary.closed_by" class="text-xs text-ink-gray-5">Closed by {{ detail.summary.closed_by }}</span>
				</div>
				<div class="grid grid-cols-5 gap-2 rounded-xl border border-outline-gray-2 bg-surface-gray-1 p-3">
					<div v-for="[icon, label, value] in [['users', 'Present', detail.summary.total_present], ['users', 'Absent', detail.summary.total_absent], ['eye', 'Visits', detail.summary.total_visits], ['receipt', 'Orders', detail.summary.total_orders], ['package', 'Boxes', formatNumber(detail.summary.total_boxes)]]" :key="label">
						<span class="flex items-center gap-1 text-xs font-medium text-ink-gray-5"><Icon :name="icon" :size="14" />{{ label }}</span>
						<p class="text-xl font-bold text-ink-gray-9 tabular-nums">{{ value }}</p>
					</div>
				</div>
				<p v-if="detail.edit_error && detail.summary.status === 'Open'" class="flex items-center gap-2 rounded-lg bg-surface-gray-2 p-3 text-sm text-ink-gray-6"><Icon name="lock" :size="15" />{{ detail.edit_error }}</p>
				<div v-for="person in present" :key="person.name" class="rounded-xl border border-outline-gray-2 p-3" :data-present-person="person.name">
					<div class="flex items-start justify-between gap-2">
						<div class="flex min-w-0 items-center gap-2">
							<p class="truncate font-semibold text-ink-gray-9">{{ person.sales_person_name }}</p>
							<span v-if="person.day.station" class="rounded-full bg-surface-green-1 px-2 py-0.5 text-xs text-ink-green-3">{{ STATIONS[person.day.station] ?? person.day.station }}</span>
						</div>
						<Button v-if="canEdit" variant="outline" aria-label="Edit attendance" @click="editDay(person)"><Icon name="pencil" :size="13" />Edit</Button>
					</div>
					<div class="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-gray-6">
						<span class="flex items-center gap-1"><Icon name="clock" :size="13" />In: {{ time(person.day.check_in) }}</span>
						<span v-if="person.day.check_out" class="flex items-center gap-1"><Icon name="clock" :size="13" />Out: {{ time(person.day.check_out) }}</span>
						<span v-if="workingHours(person.day)" class="font-semibold text-ink-blue-link">{{ workingHours(person.day) }}</span>
						<span v-if="person.day.total_km_travelled" class="flex items-center gap-1"><Icon name="mapPin" :size="13" />{{ person.day.total_km_travelled }} km</span>
						<span v-if="person.day.check_in_location">{{ person.day.check_in_location }}</span>
						<span v-if="person.day.check_out_location">{{ person.day.check_out_location }}</span>
						<span v-if="person.day.start_market">Market: {{ person.day.start_market }}</span>
					</div>
					<div class="mt-2 flex flex-wrap items-center gap-3 text-xs font-medium text-ink-gray-8">
						<span class="flex items-center gap-1"><Icon name="eye" :size="13" />{{ person.total_visits }} visit{{ person.total_visits === 1 ? "" : "s" }}</span>
						<span class="flex items-center gap-1"><Icon name="receipt" :size="13" />{{ person.total_orders }} order{{ person.total_orders === 1 ? "" : "s" }}</span>
						<span v-if="person.total_boxes" class="flex items-center gap-1"><Icon name="package" :size="13" />{{ formatNumber(person.total_boxes) }} boxes</span>
					</div>
					<div v-if="Object.keys(person.category_boxes ?? {}).length" class="mt-2 flex flex-wrap gap-2 text-xs text-ink-gray-6">
						<span v-for="(boxes, label) in person.category_boxes" :key="label">{{ label }}: {{ formatNumber(boxes) }}</span>
					</div>
				</div>
				<div v-for="person in absent" :key="person.name" class="flex items-center justify-between gap-2 rounded-xl border border-outline-gray-2 bg-surface-red-1 p-3" :data-absent-person="person.name">
					<div class="flex items-center gap-2">
						<p class="font-semibold text-ink-gray-9">{{ person.sales_person_name }}</p>
						<span class="rounded-full bg-surface-red-1 px-2 py-0.5 text-xs font-semibold text-ink-red-4">{{ person.day?.status === "NA" ? "Marked Absent" : "Absent" }}</span>
					</div>
					<Button v-if="canEdit" variant="outline" aria-label="Mark present" @click="editDay(person)"><Icon name="plus" :size="13" />Mark Present</Button>
				</div>
			</div>
			<template #footer>
				<template v-if="detail?.can_close">
					<Button v-if="detail.summary.status === 'Open'" variant="solid" :loading="busy" @click="setStatus('Closed')"><Icon name="lock" :size="15" />Close Summary</Button>
					<Button v-else variant="outline" :loading="busy" @click="setStatus('Open')"><Icon name="rotateCcw" :size="15" />Reopen Summary</Button>
				</template>
			</template>
		</Dialog>
		<AttendanceDayDialog v-if="day" v-model:open="dayOpen" v-bind="day" @changed="loadDetail" />
	</section>
</template>
