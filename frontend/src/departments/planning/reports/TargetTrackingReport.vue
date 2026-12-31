<template>
	<section class="target-tracking" aria-label="Target Tracking">
		<div class="tt-tabs" role="tablist" aria-label="Target Tracking sections">
			<button
				type="button"
				role="tab"
				class="tt-tabs__button"
				:class="{ 'is-active': activeTab === 'report' }"
				:aria-selected="activeTab === 'report'"
				@click="activeTab = 'report'"
			>
				<i class="pi pi-chart-bar" aria-hidden="true" />
				<span>Target Tracking</span>
			</button>
			<button
				type="button"
				role="tab"
				class="tt-tabs__button"
				:class="{ 'is-active': activeTab === 'targets' }"
				:aria-selected="activeTab === 'targets'"
				@click="openPlannedTargetTab"
			>
				<i class="pi pi-sliders-h" aria-hidden="true" />
				<span>Planned Target</span>
				<span v-if="targetsDirty" class="tt-tabs__dot" aria-label="Unsaved changes" />
			</button>
		</div>

		<section v-show="activeTab === 'report'" role="tabpanel" aria-label="Target Tracking Report">
			<ReportShell
				:actions="shellActions"
				:export-source="exportSource"
				title="Target Tracking"
				:generated="generated"
				:loading="loading"
				:error="reportValidationError || reportError || reasonError"
				:has-results="displayRows.length > 0"
				:status-only="statusOnly"
				hide-generate
				empty-title="No target tracking records found."
				empty-description="Open the Planned Target tab, select a date, and click Generate."
				copyable
				printable
				:print-subtitle="printSubtitle"
				@generate="generate"
				@reset="reset"
			>
				<template #filters>
					<div class="common-field">
						<label for="tt-report-mode" class="erp-field-label">Report Mode</label>
						<select
							id="tt-report-mode"
							class="erp-native-select"
							:value="reportFilters.mode"
							:disabled="isBusy"
							@change="setReportMode($event.target.value)"
						>
							<option value="date">Single Date</option>
							<option value="range">Date Range</option>
						</select>
					</div>
					<DateField v-if="reportFilters.mode === 'date'" v-model="reportFilters.date" class="tt-filter-field" label="Date" show-clear />
					<template v-else>
						<DateField v-model="reportFilters.from_date" class="tt-filter-field" label="From Date" show-clear />
						<DateField v-model="reportFilters.to_date" class="tt-filter-field" label="To Date" show-clear />
					</template>
				</template>

				<template #status>
					<Message v-if="partialRangeHint" severity="info" :closable="false" class="tt-range-hint">
						Select both From Date and To Date (up to {{ MAX_RANGE_DAYS }} days) to view a custom date range.
					</Message>
					<ReportRunStatus
						:state="state"
						:job="job"
						:generated-at="generatedAt"
						:tracking-started-at="trackingStartedAt"
						:show-generated="isBackgroundResult || reused"
						:error="reportError"
						determinate
						@rebuild="rebuild"
					/>
				</template>

				<header class="tt-results-heading">
					<div>
						<p>{{ reportHeadingEyebrow }}</p>
						<h3>{{ printSubtitle }}</h3>
						<div class="tt-results-meta">
							<span class="tt-legend" aria-label="Department groups">
								<span><i class="tt-dept-dot tt-dept-dot--cutting" aria-hidden="true" />Cutting</span>
								<span><i class="tt-dept-dot tt-dept-dot--finishing" aria-hidden="true" />Finishing</span>
								<span><i class="tt-dept-dot tt-dept-dot--packing" aria-hidden="true" />Packing</span>
								<span><i class="tt-dept-dot tt-dept-dot--sewing" aria-hidden="true" />Sewing</span>
							</span>
							<span class="tt-results-tip">Hover Achieved Line OP for style &amp; attribute breakdown</span>
						</div>
					</div>
					<div class="tt-results-heading__controls" data-export-ignore data-capture-hide>
						<label class="tt-inline-filter">
							<span class="erp-field-label">Department</span>
							<select v-model="departmentFilter" class="erp-native-select">
								<option value="">All departments</option>
								<option v-for="dept in TARGET_TRACKING_DEPARTMENTS" :key="dept" :value="dept">{{ dept }}</option>
							</select>
						</label>
						<label class="tt-inline-filter">
							<span class="erp-field-label">Style / Reason</span>
							<InputText v-model="searchText" size="small" placeholder="Filter style or reason…" />
						</label>
						<Button
							v-if="departmentFilter || searchText"
							type="button"
							label="Clear"
							icon="pi pi-times"
							severity="secondary"
							text
							size="small"
							class="tt-inline-clear"
							@click="clearInlineFilters"
						/>
						<span class="tt-row-badge"><b>{{ filteredRows.length.toLocaleString() }}</b> rows</span>
					</div>
				</header>

				<div class="finishing-scroll tt-table-scroll" role="region" tabindex="0" aria-label="Target Tracking results" @scroll="closeBreakdownNow">
					<table class="finishing-table report-table tt-table">
						<thead>
							<tr>
								<th>Date</th>
								<th>Department</th>
								<th>Style</th>
								<th class="report-cell--number">Planned Target</th>
								<th class="report-cell--number">Achieved Target Line OP</th>
								<th class="report-cell--number">Checking OP</th>
								<th class="report-cell--number">Diff</th>
								<th class="report-cell--number">Achieved %</th>
								<th>Reason</th>
							</tr>
						</thead>
						<tbody>
							<tr
								v-for="(row, index) in filteredRows"
								:key="rowKey(row)"
								:class="{
									'tt-row--date-start': isDateStart(index),
									'tt-row--alt-date': isAlternateDate(row.date),
								}"
							>
								<td class="tt-cell--date">{{ formatTargetDate(row.date) }}</td>
								<td class="tt-cell--dept">
									<span class="tt-dept-dot" :class="departmentGroupClass(row.department)" aria-hidden="true" />
									<span>{{ row.department }}</span>
								</td>
								<td class="tt-cell--style" :data-export-value="row.style || ''">
									<div v-if="rowStylesList(row).length" class="tt-style-list">
										<template v-for="(styleName, styleIdx) in rowStylesList(row)" :key="styleName">
											<span v-if="styleIdx > 0" class="tt-style-sep">, </span>
											<ReportDocumentLink doctype="Item" :name="styleName" />
										</template>
									</div>
									<span v-else class="tt-empty-cell">—</span>
								</td>
								<td class="report-cell--number tt-num">{{ formatTargetNumber(row.planned_target) }}</td>
								<td class="report-cell--number tt-num tt-num--strong">
									<span
										v-if="hasStyleBreakdown(row)"
										class="tt-achieved-trigger"
										:class="{ 'is-active': activeBreakdown && rowKey(activeBreakdown.row) === rowKey(row) }"
										tabindex="0"
										:aria-label="`Achieved Target Line OP ${formatTargetNumber(row.achieved_target)} — hover, click, or focus for style and attribute breakdown`"
										@mouseenter="openBreakdown(row, $event)"
										@mouseleave="scheduleCloseBreakdown"
										@focus="openBreakdown(row, $event)"
										@blur="scheduleCloseBreakdown"
										@click.stop="toggleBreakdown(row, $event)"
										@keydown.escape="closeBreakdownNow"
									>
										{{ formatTargetNumber(row.achieved_target) }}
									</span>
									<span v-else>{{ formatTargetNumber(row.achieved_target) }}</span>
								</td>
								<td class="report-cell--number tt-num">{{ formatTargetNumber(row.checking_op, { blankWhenNull: true }) }}</td>
								<td class="report-cell--number tt-num">{{ formatTargetNumber(row.diff) }}</td>
								<td
									class="report-cell--number tt-num tt-cell--pct"
									:class="pctCellClass(row.achieved_pct)"
								>
									{{ formatAchievedPct(row.achieved_pct) }}
								</td>
								<td class="tt-cell--reason" :data-export-value="row.reason || ''">
									<div v-if="effectiveCanWrite" class="tt-reason-editor">
										<input
											v-model="reasonDrafts[rowKey(row)]"
											type="text"
											class="tt-reason-input"
											placeholder="Add reason…"
											:aria-label="`Reason for ${formatTargetDate(row.date)} ${row.department}`"
											@blur="commitReason(row)"
											@keydown.enter.prevent="$event.target.blur()"
										/>
										<i
											v-if="savingReasons[rowKey(row)]"
											class="pi pi-spin pi-spinner tt-reason-status"
											aria-label="Saving reason"
										/>
										<i
											v-else-if="savedReasons[rowKey(row)]"
											class="pi pi-check tt-reason-status tt-reason-status--saved"
											aria-label="Saved"
										/>
									</div>
									<span class="tt-reason-print">{{ row.reason }}</span>
									<span v-if="!effectiveCanWrite" class="tt-reason-readonly">{{ row.reason }}</span>
								</td>
							</tr>
							<tr v-if="displayRows.length && !filteredRows.length" data-export-ignore data-capture-hide>
								<td colspan="9" class="tt-no-match-cell">No matching rows for the current filter.</td>
							</tr>
							<tr v-if="filteredRows.length" class="report-total-row">
								<td>Total</td>
								<td></td>
								<td></td>
								<td class="report-cell--number tt-num">{{ formatTargetNumber(filteredTotals.planned_target) }}</td>
								<td class="report-cell--number tt-num">{{ formatTargetNumber(filteredTotals.achieved_target) }}</td>
								<td class="report-cell--number tt-num">{{ formatTargetNumber(filteredTotals.checking_op, { blankWhenNull: true }) }}</td>
								<td class="report-cell--number tt-num">{{ formatTargetNumber(filteredTotals.diff) }}</td>
								<td
									class="report-cell--number tt-num tt-cell--pct"
									:class="pctCellClass(filteredTotals.achieved_pct)"
								>
									{{ formatAchievedPct(filteredTotals.achieved_pct) }}
								</td>
								<td></td>
							</tr>
						</tbody>
					</table>
				</div>
			</ReportShell>
		</section>

		<Teleport to="body">
			<div
				v-if="activeBreakdown"
				ref="breakdownPopoverRef"
				class="tt-breakdown-popover"
				role="tooltip"
				:style="breakdownStyle"
				@mouseenter="cancelCloseBreakdown"
				@mouseleave="scheduleCloseBreakdown"
				@click.stop
			>
				<header class="tt-breakdown-popover__header">
					<div class="tt-breakdown-popover__title">
						<span class="tt-dept-dot" :class="departmentGroupClass(activeBreakdown.row.department)" aria-hidden="true" />
						<strong>{{ activeBreakdown.row.department }}</strong>
						<span class="tt-breakdown-popover__date">{{ formatTargetDate(activeBreakdown.row.date) }}</span>
					</div>
					<div class="tt-breakdown-popover__summary">
						<span class="tt-breakdown-pill tt-breakdown-pill--primary">
							Line OP: <b>{{ formatTargetNumber(activeBreakdown.row.achieved_target) }}</b>
						</span>
						<span
							v-if="activeBreakdown.row.checking_op !== null && activeBreakdown.row.checking_op !== undefined"
							class="tt-breakdown-pill"
						>
							Checking: <b>{{ formatTargetNumber(activeBreakdown.row.checking_op) }}</b>
						</span>
					</div>
				</header>

				<div class="tt-breakdown-popover__body">
					<section
						v-for="detail in activeBreakdown.row.style_details"
						:key="detail.style || '_unnamed'"
						class="tt-breakdown-style"
					>
						<div class="tt-breakdown-style__head">
							<span class="tt-breakdown-style__name">{{ detail.style || "Unassigned Style" }}</span>
							<div class="tt-breakdown-style__totals">
								<span v-if="detail.primary_values?.length" class="tt-breakdown-style__attr-tag">
									{{ detail.primary_attribute || "Size" }}
								</span>
								<span v-if="detail.checking_op !== null && detail.checking_op !== undefined" class="tt-breakdown-style__sub">
									Chk: {{ formatTargetNumber(detail.checking_op) }}
								</span>
								<strong class="tt-breakdown-style__qty">{{ formatTargetNumber(detail.total_qty) }} pcs</strong>
							</div>
						</div>

						<div v-if="detail.rows?.length && (detail.primary_values?.length || detail.attributes?.length)" class="tt-breakdown-table-wrap">
							<table class="tt-breakdown-table">
								<thead>
									<tr>
										<th v-for="attr in detail.attributes" :key="attr">{{ attr }}</th>
										<th v-if="!detail.attributes?.length && detail.primary_values?.length">
											{{ detail.primary_attribute || "Size" }}
										</th>
										<th v-for="pv in detail.primary_values" :key="pv" class="is-num">{{ pv }}</th>
										<th class="is-num">Total</th>
									</tr>
								</thead>
								<tbody>
									<tr v-for="(itemRow, idx) in detail.rows" :key="idx">
										<td v-for="attr in detail.attributes" :key="attr" class="tt-breakdown-table__attr">
											{{ itemRow.attributes?.[attr] || "—" }}
										</td>
										<td v-if="!detail.attributes?.length && detail.primary_values?.length" class="tt-breakdown-table__attr">
											Qty
										</td>
										<td v-for="pv in detail.primary_values" :key="pv" class="is-num">
											{{ itemRow.values?.[pv] ? formatTargetNumber(itemRow.values[pv]) : "—" }}
										</td>
										<td class="is-num is-total">{{ formatTargetNumber(itemRow.total_qty) }}</td>
									</tr>
								</tbody>
								<tfoot v-if="detail.rows.length > 1">
									<tr>
										<td
											v-if="detail.attributes?.length || detail.primary_values?.length"
											:colspan="detail.attributes?.length || 1"
											class="tt-breakdown-table__attr"
										>
											Total
										</td>
										<td v-for="pv in detail.primary_values" :key="pv" class="is-num">
											{{ formatTargetNumber(stylePrimarySum(detail, pv)) }}
										</td>
										<td class="is-num is-total">{{ formatTargetNumber(detail.total_qty) }}</td>
									</tr>
								</tfoot>
							</table>
						</div>
					</section>
				</div>
			</div>
		</Teleport>

		<section v-show="activeTab === 'targets'" class="erp-card tt-planned" role="tabpanel" aria-label="Planned Target Entry">
			<form class="tt-planned__filters" @submit.prevent="submitPlannedFilters">
				<div class="tt-planned__filter-grid">
					<div class="common-field">
						<label for="tt-planned-mode" class="erp-field-label">Report Mode</label>
						<select
							id="tt-planned-mode"
							class="erp-native-select"
							:value="plannedFilters.mode"
							:disabled="targetsBusy"
							@change="setPlannedMode($event.target.value)"
						>
							<option value="date">Single Date</option>
							<option value="range">Date Range</option>
						</select>
					</div>
					<DateField v-if="plannedFilters.mode === 'date'" v-model="plannedFilters.date" class="tt-filter-field" label="Date" required :disabled="targetsBusy" />
					<template v-else>
						<DateField v-model="plannedFilters.from_date" class="tt-filter-field" label="From Date" required :disabled="targetsBusy" />
						<DateField v-model="plannedFilters.to_date" class="tt-filter-field" label="To Date" required :disabled="targetsBusy" />
					</template>
				</div>
				<div class="tt-planned__commands erp-command-bar">
					<Button
						v-if="effectiveCanGenerate"
						type="button"
						label="Generate"
						icon="pi pi-play"
						class="erp-action-button erp-action-button--primary"
						:loading="targetsGenerating"
						:disabled="Boolean(plannedValidationError) || hasDateMismatch || targetsBusy"
						:title="hasDateMismatch ? 'Save or discard your unsaved Planned Target changes before generating for a new date.' : 'Fetch production data and open the Planned Target table for the selected date(s)'"
						@click="generatePlannedTargets"
					/>
					<Button
						v-else
						type="button"
						label="Load Targets"
						icon="pi pi-folder-open"
						class="erp-action-button erp-action-button--primary"
						:loading="targetsLoading"
						:disabled="Boolean(plannedValidationError) || hasDateMismatch || targetsBusy"
						@click="loadPlannedTargets"
					/>
					<Button
						v-if="effectiveCanWrite && plannedDateGroups.length > 1"
						type="button"
						label="Copy First Date to All"
						icon="pi pi-copy"
						severity="secondary"
						outlined
						class="erp-action-button"
						:disabled="targetsBusy"
						@click="copyFirstDayToAll"
					/>
					<Button
						v-if="effectiveCanWrite && targetsDirty"
						type="button"
						label="Discard"
						icon="pi pi-undo"
						severity="secondary"
						outlined
						class="erp-action-button"
						:disabled="targetsBusy"
						@click="discardPlannedEdits"
					/>
					<Button
						v-if="effectiveCanWrite"
						type="button"
						label="Save Planned Targets"
						icon="pi pi-save"
						class="erp-action-button erp-action-button--primary"
						:loading="targetsSaving"
						:disabled="targetsLoading || targetsGenerating || !plannedRows.length || !targetsDirty"
						@click="savePlanned"
					/>
				</div>
			</form>

			<div class="tt-planned__body">
				<Message v-if="plannedValidationError" severity="error" :closable="false" class="tt-planned__msg">
					{{ plannedValidationError }}
				</Message>
				<Message v-if="targetsError" severity="error" :closable="false" class="tt-planned__msg">
					{{ targetsError }}
				</Message>
				<div v-if="hasDateMismatch && (targetsDirty || !plannedValidationError)" class="tt-dirty-banner" role="status">
					<div>
						<i class="pi pi-exclamation-circle" aria-hidden="true" />
						<span v-if="targetsDirty">You have unsaved Planned Target changes from the previous date selection. Save them or discard to switch.</span>
						<span v-else>Date selection changed. Clear the previous table and click {{ effectiveCanGenerate ? "Generate" : "Load Targets" }} for the newly selected date.</span>
					</div>
					<Button
						type="button"
						:label="targetsDirty ? 'Discard & Clear' : 'Clear Table'"
						size="small"
						severity="secondary"
						outlined
						:disabled="targetsBusy"
						@click="discardPlannedEdits"
					/>
				</div>

				<div v-if="targetsLoading || targetsGenerating" class="tt-planned__loading" aria-live="polite">
					<Skeleton width="100%" height="56px" border-radius="10px" />
					<Skeleton width="100%" height="240px" border-radius="10px" />
				</div>

				<div v-else-if="!plannedDateGroups.length" class="erp-empty-state tt-planned__empty">
					<div>
						<i class="pi pi-calendar" aria-hidden="true" />
						<strong>Select a date or range (up to {{ MAX_RANGE_DAYS }} days) and click {{ effectiveCanGenerate ? "Generate" : "Load Targets" }}</strong>
						<span v-if="effectiveCanGenerate">Production data is fetched and the Planned Target table appears only after you click Generate.</span>
						<span v-else>Click Load Targets to {{ effectiveCanWrite ? "view and edit" : "view" }} Planned Targets for the selected date(s).</span>
					</div>
				</div>

				<div v-else class="tt-planned__days">
					<section v-for="group in plannedDateGroups" :key="group.date" class="tt-day-card">
						<header class="tt-day-card__header">
							<div class="tt-day-card__identity">
								<div class="tt-day-card__date">
									<span aria-hidden="true"><i class="pi pi-calendar" /></span>
									<h3>{{ formatTargetDate(group.date) }}</h3>
								</div>
								<span
									class="tt-day-status"
									:class="`tt-day-status--${dayStatus(group).tone}`"
								>
									<i :class="['pi', dayStatus(group).icon]" aria-hidden="true" />
									{{ dayStatus(group).label }}
								</span>
							</div>
							<div class="tt-day-card__counts">
								<span><small>Configured</small><b>{{ configuredCount(group.rows) }} / {{ group.rows.length }}</b></span>
								<span class="tt-day-card__total"><small>Total Planned</small><b>{{ formatTargetNumber(dayPlannedSum(group.rows)) }}</b></span>
							</div>
						</header>
						<div class="finishing-scroll">
							<table class="finishing-table report-table tt-planned-table">
								<thead>
									<tr>
										<th>Department</th>
										<th>Style</th>
										<th class="report-cell--number">Planned Target</th>
									</tr>
								</thead>
								<tbody>
									<tr v-for="entry in group.rows" :key="entry._uid">
										<td class="tt-cell--dept">
											<span class="tt-dept-dot" :class="departmentGroupClass(entry.department)" aria-hidden="true" />
											<span>{{ entry.department }}</span>
										</td>
										<td class="tt-cell--style">
											<div v-if="rowStylesList(entry).length" class="tt-style-list">
												<template v-for="(styleName, styleIdx) in rowStylesList(entry)" :key="styleName">
													<span v-if="styleIdx > 0" class="tt-style-sep">, </span>
													<ReportDocumentLink doctype="Item" :name="styleName" />
												</template>
											</div>
											<span v-else class="tt-empty-cell">—</span>
										</td>
										<td class="report-cell--number">
											<input
												v-if="effectiveCanWrite"
												v-model="entry.planned_target"
												type="number"
												min="0"
												step="any"
												class="tt-number-input"
												:class="{ 'is-modified': isPlannedEntryModified(entry) }"
												:disabled="targetsSaving"
												:aria-label="`Planned Target for ${formatTargetDate(entry.target_date)} ${entry.department}`"
												placeholder="0"
												@input="markTargetsDirty"
												@blur="handlePlannedInputBlur"
											/>
											<span v-else class="tt-num">{{ formatTargetNumber(entry.planned_target, { blankWhenNull: true }) }}</span>
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</section>
				</div>
			</div>
		</section>
	</section>
</template>

<script setup>
import Button from "primevue/button"
import InputText from "primevue/inputtext"
import Message from "primevue/message"
import Skeleton from "primevue/skeleton"
import { useToast } from "primevue/usetoast"
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue"

import {
	generateTargetTracking,
	getTargetTrackingPlans,
	saveTargetTrackingPlans,
	saveTargetTrackingReason,
} from "../../../api/planning.js"
import DateField from "../../../components/common/DateField.vue"
import ReportDocumentLink from "../../../components/reports/ReportDocumentLink.vue"
import { appliedFilterLabels } from "../../../components/reports/reportExport.js"
import ReportRunStatus from "../../../components/reports/ReportRunStatus.vue"
import ReportShell from "../../../components/reports/ReportShell.vue"
import { todayIso } from "../../../components/reports/reportUtils.js"
import { useWebReport } from "../../../composables/useWebReport.js"
import {
	MAX_RANGE_DAYS,
	TARGET_TRACKING_DEPARTMENTS,
	achievedPctTone,
	applyDayTargetsToAllDates,
	applySavedTargetsToRows,
	computeTargetTrackingTotals,
	defaultPlannedFilters,
	defaultReportFilters,
	formatAchievedPct,
	formatReportSubtitle,
	formatTargetDate,
	formatTargetNumber,
	groupPlannedRowsByDate,
	hasStyleBreakdown,
	isPartialDateRange,
	mergeGeneratedPlannedRows,
	normalizeTargetDraft,
	plannedDayStatus,
	rowKey,
	rowStylesList,
	sameReportRequest,
	validateTargetTrackingFilters,
} from "./targetTracking.js"

const props = defineProps({
	canWrite: { type: Boolean, default: false },
	canGenerate: { type: Boolean, default: null },
})

const toast = useToast()
const activeTab = ref("report")
const reportFilters = reactive(defaultReportFilters())
const plannedFilters = reactive(defaultPlannedFilters(todayIso()))
const departmentFilter = ref("")
const searchText = ref("")

const singleReport = useWebReport({ reportKey: "planning-target-tracking" })
const rangeReport = useWebReport({ reportKey: "planning-target-tracking-range" })

const activeChannel = ref("single")
const partialRangeHint = computed(() => isPartialDateRange(reportFilters))
const activeReportKey = computed(() =>
	activeChannel.value === "range" ? "planning-target-tracking-range" : "planning-target-tracking"
)
const activeReport = computed(() => (activeChannel.value === "range" ? rangeReport : singleReport))

const state = computed(() => activeReport.value.state.value)
const job = computed(() => activeReport.value.job.value)
const generatedAt = computed(() => activeReport.value.generatedAt.value)
const reused = computed(() => activeReport.value.reused.value)
const reportError = computed(() => activeReport.value.error.value)
const trackingStartedAt = computed(() => activeReport.value.trackingStartedAt.value)
const loading = computed(() => activeReport.value.loading.value)
const isBusy = computed(() => activeReport.value.isBusy.value)
const generated = computed(() => activeReport.value.generated.value)
const isBackgroundResult = computed(() => activeReport.value.isBackgroundResult.value)
const statusOnly = computed(() => activeReport.value.statusOnly.value)

const reportValidationError = computed(() => validateTargetTrackingFilters(reportFilters, { allowDefault: true }))
const plannedValidationError = computed(() => validateTargetTrackingFilters(plannedFilters))

const serverCanWrite = ref(null)
const serverCanGenerate = ref(null)
const effectiveCanWrite = computed(() => (serverCanWrite.value !== null ? serverCanWrite.value : props.canWrite))
const effectiveCanGenerate = computed(() => {
	if (serverCanGenerate.value !== null) return serverCanGenerate.value
	if (props.canGenerate !== null) return props.canGenerate
	return effectiveCanWrite.value
})

const displayRows = ref([])
const reasonDrafts = reactive({})
const savingReasons = reactive({})
const savedReasons = reactive({})
const reasonError = ref("")
let autoLoadTimer = null
let suppressFilterWatch = false
let suppressSourceSync = false

/* --- Hover / Tap Popover for Achieved Target Line OP --- */
const activeBreakdown = ref(null)
const breakdownPopoverRef = ref(null)
const breakdownCoords = reactive({ top: 0, left: 0, maxHeight: 440, ready: false })
let closeBreakdownTimer = null

const breakdownStyle = computed(() => ({
	top: `${breakdownCoords.top}px`,
	left: `${breakdownCoords.left}px`,
	maxHeight: `${breakdownCoords.maxHeight}px`,
	visibility: breakdownCoords.ready ? "visible" : "hidden",
}))

function cancelCloseBreakdown() {
	if (closeBreakdownTimer) {
		window.clearTimeout(closeBreakdownTimer)
		closeBreakdownTimer = null
	}
}

function closeBreakdownNow() {
	cancelCloseBreakdown()
	activeBreakdown.value = null
	breakdownCoords.ready = false
}

function scheduleCloseBreakdown() {
	if (activeBreakdown.value?.pinned) return
	cancelCloseBreakdown()
	closeBreakdownTimer = window.setTimeout(() => {
		if (activeBreakdown.value?.pinned) return
		activeBreakdown.value = null
		breakdownCoords.ready = false
		closeBreakdownTimer = null
	}, 140)
}

function positionBreakdownPopover(anchorEl) {
	if (!anchorEl || !breakdownPopoverRef.value) return
	const popEl = breakdownPopoverRef.value
	const anchorRect = anchorEl.getBoundingClientRect()
	const margin = 12
	const gap = 8
	const capHeight = Math.min(440, Math.max(160, window.innerHeight - margin * 2))

	const spaceBelow = Math.max(0, window.innerHeight - anchorRect.bottom - gap - margin)
	const spaceAbove = Math.max(0, anchorRect.top - gap - margin)
	const placeBelow = spaceBelow >= spaceAbove
	const availableHeight = Math.round(Math.max(120, Math.min(capHeight, placeBelow ? spaceBelow : spaceAbove)))

	// Apply maxHeight synchronously before measuring so upward popovers never read a stale constrained height.
	popEl.style.maxHeight = `${availableHeight}px`
	breakdownCoords.maxHeight = availableHeight

	const popRect = popEl.getBoundingClientRect()
	const renderedHeight = Math.min(popRect.height, availableHeight)
	const top = placeBelow
		? Math.min(anchorRect.bottom + gap, Math.max(margin, window.innerHeight - renderedHeight - margin))
		: Math.max(margin, anchorRect.top - gap - renderedHeight)

	let left = anchorRect.right - popRect.width
	if (left < margin) left = anchorRect.left
	left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin))

	breakdownCoords.top = Math.round(top)
	breakdownCoords.left = Math.round(left)
	breakdownCoords.ready = true
}

function openBreakdown(row, event, { pin = false } = {}) {
	if (!hasStyleBreakdown(row)) return
	const sameRow = Boolean(activeBreakdown.value && rowKey(activeBreakdown.value.row) === rowKey(row))
	if (!pin && activeBreakdown.value?.pinned && !sameRow) return
	cancelCloseBreakdown()
	const anchorEl = event?.currentTarget || event?.target
	const nextPinned = pin || (sameRow && Boolean(activeBreakdown.value?.pinned))
	const alreadyPositioned = sameRow && breakdownCoords.ready
	activeBreakdown.value = { row, anchorEl, pinned: nextPinned }
	if (!alreadyPositioned) {
		breakdownCoords.ready = false
		nextTick(() => positionBreakdownPopover(anchorEl))
	}
}

function toggleBreakdown(row, event) {
	if (activeBreakdown.value && rowKey(activeBreakdown.value.row) === rowKey(row) && activeBreakdown.value.pinned) {
		closeBreakdownNow()
		return
	}
	openBreakdown(row, event, { pin: true })
}

function stylePrimarySum(detail, pv) {
	return (detail.rows || []).reduce((sum, itemRow) => sum + Number(itemRow.values?.[pv] || 0), 0)
}

function handleViewportChange() {
	if (activeBreakdown.value) closeBreakdownNow()
}

function handleGlobalKeydown(event) {
	if (event.key === "Escape" && activeBreakdown.value) {
		closeBreakdownNow()
	}
}

function handleViewportScroll(event) {
	if (!activeBreakdown.value) return
	if (breakdownPopoverRef.value && event?.target && breakdownPopoverRef.value.contains(event.target)) {
		return
	}
	closeBreakdownNow()
}

function cancelAutoLoad() {
	if (autoLoadTimer) {
		window.clearTimeout(autoLoadTimer)
		autoLoadTimer = null
	}
}

function scheduleAutoLoad(delayMs = 0, { force = false } = {}) {
	cancelAutoLoad()
	if (reportValidationError.value || isPartialDateRange(reportFilters)) return
	const targetReq = reportRequestFilters()
	const targetChannel = targetReq.mode === "range" ? "range" : "single"
	const targetReport = targetChannel === "range" ? rangeReport : singleReport
	if (
		!force
		&& ["ready", "loading", "queued", "running"].includes(targetReport.state.value)
		&& sameReportRequest(targetReport.activeFilters.value, targetReq)
	) {
		activeChannel.value = targetChannel
		return
	}
	const runNow = () => {
		if (reportValidationError.value || isPartialDateRange(reportFilters)) return
		generate()
	}
	if (delayMs <= 0) {
		runNow()
		return
	}
	autoLoadTimer = window.setTimeout(() => {
		autoLoadTimer = null
		runNow()
	}, delayMs)
}

onMounted(() => {
	window.addEventListener("scroll", handleViewportScroll, true)
	window.addEventListener("resize", handleViewportChange)
	window.addEventListener("click", handleViewportChange)
	window.addEventListener("keydown", handleGlobalKeydown)
	if (activeReport.value.state.value === "idle" && !reportValidationError.value) {
		scheduleAutoLoad(0)
	}
})

onBeforeUnmount(() => {
	cancelCloseBreakdown()
	cancelAutoLoad()
	window.removeEventListener("scroll", handleViewportScroll, true)
	window.removeEventListener("resize", handleViewportChange)
	window.removeEventListener("click", handleViewportChange)
	window.removeEventListener("keydown", handleGlobalKeydown)
})

const EXPORT_FILTER_FIELDS = [
	{ fieldname: "mode", label: "Report Mode", fieldtype: "Data" },
	{ fieldname: "date", label: "Date", fieldtype: "Date" },
	{ fieldname: "from_date", label: "From Date", fieldtype: "Date" },
	{ fieldname: "to_date", label: "To Date", fieldtype: "Date" },
]

const shellActions = computed(() => [
	{
		label: "Download",
		icon: "pi pi-download",
		visible: isBackgroundResult.value,
		command: () => activeReport.value.download(),
	},
])

const exportSource = computed(() => ({
	reportKey: activeReportKey.value,
	appliedFilters: appliedFilterLabels(EXPORT_FILTER_FIELDS, activeReport.value.activeFilters.value || {}),
}))

const displayedRequest = computed(() => activeReport.value.activeFilters.value || reportRequestFilters())

const reportHeadingEyebrow = computed(() => {
	const req = displayedRequest.value
	if (req?.mode === "range") return "Date range target tracking"
	if (req?.mode === "date" && req.date) return "Daily target tracking"
	return "All stored target tracking records"
})

const printSubtitle = computed(() => formatReportSubtitle(displayedRequest.value, displayRows.value))

const filteredRows = computed(() => {
	const dept = departmentFilter.value
	const needle = searchText.value.trim().toLowerCase()
	return displayRows.value.filter(row => {
		if (dept && row.department !== dept) return false
		if (!needle) return true
		return (
			String(row.style || "").toLowerCase().includes(needle)
			|| rowStylesList(row).some(style => style.toLowerCase().includes(needle))
			|| String(row.reason || "").toLowerCase().includes(needle)
			|| String(row.department || "").toLowerCase().includes(needle)
		)
	})
})

const alternateDates = computed(() => {
	const seen = new Set()
	const alt = new Set()
	let idx = 0
	for (const row of filteredRows.value) {
		if (seen.has(row.date)) continue
		seen.add(row.date)
		if (idx % 2 === 1) alt.add(row.date)
		idx += 1
	}
	return alt
})
const filteredTotals = computed(() => computeTargetTrackingTotals(filteredRows.value))

function clearInlineFilters() {
	departmentFilter.value = ""
	searchText.value = ""
}

function pctCellClass(value) {
	const tone = achievedPctTone(value)
	return tone ? `tt-pct--${tone}` : ""
}

function departmentGroupClass(department) {
	const text = String(department || "")
	if (text.includes("Cutting")) return "tt-dept-dot--cutting"
	if (text === "Finishing") return "tt-dept-dot--finishing"
	if (text === "Packing") return "tt-dept-dot--packing"
	return "tt-dept-dot--sewing"
}

function isDateStart(index) {
	if (index <= 0) return false
	return filteredRows.value[index].date !== filteredRows.value[index - 1].date
}

function isAlternateDate(date) {
	return alternateDates.value.has(date)
}

function configuredCount(rows) {
	return rows.filter(r => r.planned_target !== "" && r.planned_target !== null && r.planned_target !== undefined).length
}

function dayPlannedSum(rows) {
	return rows.reduce((sum, r) => sum + (Number(r.planned_target) || 0), 0)
}

function reportRequestFilters() {
	if (reportFilters.mode === "range" && reportFilters.from_date && reportFilters.to_date) {
		return { mode: "range", from_date: reportFilters.from_date, to_date: reportFilters.to_date }
	}
	if (reportFilters.mode === "date" && reportFilters.date) {
		return { mode: "date", date: reportFilters.date }
	}
	return { mode: "default" }
}

function plannedRequestFilters() {
	if (plannedFilters.mode === "range") {
		return { mode: "range", from_date: plannedFilters.from_date, to_date: plannedFilters.to_date }
	}
	return { mode: "date", date: plannedFilters.date }
}

function plannedFilterSignature() {
	return JSON.stringify(plannedRequestFilters())
}

function syncDisplayRows(rows = []) {
	closeBreakdownNow()
	displayRows.value = rows.map(row => ({ ...row }))
	for (const key of Object.keys(reasonDrafts)) delete reasonDrafts[key]
	for (const key of Object.keys(savedReasons)) delete savedReasons[key]
	for (const row of displayRows.value) {
		reasonDrafts[rowKey(row)] = row.reason || ""
	}
}

watch(
	() => activeReport.value.sourceRows.value,
	rows => {
		if (suppressSourceSync) return
		syncDisplayRows(rows || [])
	},
	{ immediate: true },
)

watch(
	() => rangeReport.activeFilters.value,
	request => {
		if (!request || (!request.from_date && !request.to_date)) return
		suppressFilterWatch = true
		activeChannel.value = "range"
		reportFilters.mode = "range"
		reportFilters.from_date = request.from_date || reportFilters.from_date
		reportFilters.to_date = request.to_date || reportFilters.to_date
		nextTick(() => {
			suppressFilterWatch = false
		})
	},
	{ flush: "sync" },
)

watch(
	() => [reportFilters.mode, reportFilters.date, reportFilters.from_date, reportFilters.to_date],
	() => {
		closeBreakdownNow()
		cancelAutoLoad()
		reasonError.value = ""
		if (suppressFilterWatch) return
		if (isPartialDateRange(reportFilters)) {
			// Keep the current report displayed until both From Date and To Date are selected.
			return
		}
		if (reportValidationError.value) {
			if (rangeReport.state.value !== "idle") rangeReport.clear()
			return
		}
		const nextReq = reportRequestFilters()
		const nextChannel = nextReq.mode === "range" ? "range" : "single"
		if (nextChannel === "range") {
			rangeReport.filtersChanged(nextReq)
		} else {
			if (rangeReport.state.value !== "idle") rangeReport.clear()
			singleReport.filtersChanged(nextReq)
		}
		scheduleAutoLoad(nextChannel === "range" ? 180 : 0)
	},
)

watch(activeTab, () => closeBreakdownNow())

function setReportMode(mode) {
	if (reportFilters.mode === mode) return
	const alreadyDefault = activeChannel.value === "single"
		&& sameReportRequest(singleReport.activeFilters.value, { mode: "default" })
		&& singleReport.state.value === "ready"
	if (mode === "range" && alreadyDefault) {
		suppressFilterWatch = true
		reportFilters.mode = "range"
		reportFilters.date = ""
		reportFilters.from_date = ""
		reportFilters.to_date = ""
		nextTick(() => {
			suppressFilterWatch = false
		})
		return
	}
	reportFilters.mode = mode
	reportFilters.date = ""
	reportFilters.from_date = ""
	reportFilters.to_date = ""
}

function generate() {
	if (reportValidationError.value || isPartialDateRange(reportFilters)) return
	reasonError.value = ""
	const nextReq = reportRequestFilters()
	activeChannel.value = nextReq.mode === "range" ? "range" : "single"
	return activeReport.value.generate(nextReq)
}

function rebuild() {
	if (reportValidationError.value || isPartialDateRange(reportFilters)) return
	reasonError.value = ""
	const nextReq = reportRequestFilters()
	activeChannel.value = nextReq.mode === "range" ? "range" : "single"
	return activeReport.value.generate(nextReq, { refresh: true })
}

function reset() {
	cancelAutoLoad()
	suppressFilterWatch = true
	Object.assign(reportFilters, defaultReportFilters())
	departmentFilter.value = ""
	searchText.value = ""
	reasonError.value = ""
	activeChannel.value = "single"
	singleReport.clear()
	rangeReport.clear()
	syncDisplayRows([])
	nextTick(() => {
		suppressFilterWatch = false
	})
	scheduleAutoLoad(0, { force: true })
}

function patchReportSourceReason(targetDate, department, nextReason) {
	const key = `${targetDate}|${department}`
	suppressSourceSync = true
	for (const report of [singleReport, rangeReport]) {
		if (!report.sourceRows.value?.length) continue
		let changed = false
		const nextRows = report.sourceRows.value.map(row => {
			if (rowKey(row) !== key) return row
			changed = true
			return { ...row, reason: nextReason }
		})
		if (changed) report.sourceRows.value = nextRows
	}
	nextTick(() => {
		suppressSourceSync = false
	})
}

function patchReportSourceTargets(payload) {
	if (!payload?.length) return
	suppressSourceSync = true
	for (const report of [singleReport, rangeReport]) {
		if (!report.sourceRows.value?.length) continue
		report.sourceRows.value = applySavedTargetsToRows(report.sourceRows.value, payload)
	}
	nextTick(() => {
		suppressSourceSync = false
	})
}

async function commitReason(row) {
	if (!effectiveCanWrite.value) return
	const key = rowKey(row)
	const nextReason = String(reasonDrafts[key] ?? "").trim()
	const currentReason = String(row.reason || "").trim()
	if (nextReason === currentReason || savingReasons[key]) return

	savingReasons[key] = true
	savedReasons[key] = false
	reasonError.value = ""
	try {
		const saved = await saveTargetTrackingReason({
			target_date: row.date,
			department: row.department,
			reason: nextReason,
		})
		const finalReason = saved?.reason ?? nextReason
		row.reason = finalReason
		reasonDrafts[key] = finalReason
		patchReportSourceReason(row.date, row.department, finalReason)
		savedReasons[key] = true
		window.setTimeout(() => {
			if (savedReasons[key]) savedReasons[key] = false
		}, 1800)
	} catch (reason) {
		reasonError.value = reason?.message || "Could not save reason."
		reasonDrafts[key] = currentReason
	} finally {
		savingReasons[key] = false
	}
}

/* --- Tab 2: Planned Target Entry (Today default; Department, Style, whole Planned Target) --- */
let nextRowUid = 1
let plannedLoadSeq = 0
const plannedRows = ref([])
const targetsLoading = ref(false)
const targetsGenerating = ref(false)
const targetsSaving = ref(false)
const targetsDirty = ref(false)
const targetsError = ref("")
const lastLoadedPlannedSig = ref("")
const targetsBusy = computed(() => targetsLoading.value || targetsGenerating.value || targetsSaving.value)
const plannedDateGroups = computed(() => groupPlannedRowsByDate(plannedRows.value))
const hasDateMismatch = computed(() =>
	Boolean(plannedRows.value.length && lastLoadedPlannedSig.value && plannedFilterSignature() !== lastLoadedPlannedSig.value)
)

function showTargetsToast(detail, severity = "success", summary = "Target Tracking") {
	toast.add({
		severity,
		summary,
		detail,
		life: severity === "success" ? 3000 : 5000,
	})
}

function dayStatus(group) {
	return plannedDayStatus(group.date, group.rows, todayIso())
}

function isPlannedEntryModified(entry) {
	return normalizeTargetDraft(entry.planned_target) !== entry._initialTarget
}

function markTargetsDirty() {
	targetsDirty.value = plannedRows.value.some(isPlannedEntryModified)
	targetsError.value = ""
}

function clearPlannedTable() {
	plannedLoadSeq += 1
	plannedRows.value = []
	lastLoadedPlannedSig.value = ""
	targetsDirty.value = false
	targetsError.value = ""
}

function handlePlannedInputBlur() {
	if (!targetsDirty.value && hasDateMismatch.value && !targetsBusy.value) {
		clearPlannedTable()
	}
}

function discardPlannedEdits() {
	if (targetsBusy.value) return
	targetsError.value = ""
	targetsDirty.value = false
	if (hasDateMismatch.value) {
		clearPlannedTable()
		return
	}
	for (const row of plannedRows.value) {
		row.planned_target = row._initialTarget === "" ? "" : Number(row._initialTarget)
	}
}

function refreshTargetTrackingReport() {
	if (reportValidationError.value || isPartialDateRange(reportFilters)) {
		if (rangeReport.state.value !== "idle") rangeReport.clear()
		if (singleReport.activeFilters.value && !reportValidationError.value) {
			activeChannel.value = "single"
			return singleReport.generate(singleReport.activeFilters.value, { refresh: true })
		}
		if (singleReport.state.value !== "idle") singleReport.clear()
		return
	}
	const nextReq = reportRequestFilters()
	const nextChannel = nextReq.mode === "range" ? "range" : "single"
	const inactiveReport = nextChannel === "range" ? singleReport : rangeReport
	if (inactiveReport.state.value !== "idle") inactiveReport.clear()
	activeChannel.value = nextChannel
	const targetReport = nextChannel === "range" ? rangeReport : singleReport
	return targetReport.generate(nextReq, { refresh: true })
}

function submitPlannedFilters() {
	if (effectiveCanGenerate.value) {
		return generatePlannedTargets()
	}
	return loadPlannedTargets()
}

function openPlannedTargetTab() {
	activeTab.value = "targets"
}

function setPlannedMode(mode) {
	if (targetsBusy.value || plannedFilters.mode === mode) return
	plannedFilters.mode = mode
	if (mode === "range") {
		if (!plannedFilters.from_date) plannedFilters.from_date = plannedFilters.date || todayIso()
		if (!plannedFilters.to_date) plannedFilters.to_date = plannedFilters.date || todayIso()
	} else if (!plannedFilters.date) {
		plannedFilters.date = plannedFilters.to_date || todayIso()
	}
}

watch(
	() => [plannedFilters.mode, plannedFilters.date, plannedFilters.from_date, plannedFilters.to_date],
	() => {
		targetsError.value = ""
		// Never auto-load a table when date/range changes — clear the previous table until the user clicks Generate.
		if (!targetsDirty.value) clearPlannedTable()
	},
)

async function loadPlannedTargets() {
	if (targetsBusy.value || plannedValidationError.value || hasDateMismatch.value) return
	const seq = ++plannedLoadSeq
	const reqSig = plannedFilterSignature()
	targetsLoading.value = true
	targetsError.value = ""
	try {
		const response = await getTargetTrackingPlans(plannedRequestFilters())
		if (seq !== plannedLoadSeq) return
		serverCanWrite.value = Boolean(response?.can_write)
		serverCanGenerate.value = response?.can_generate !== undefined ? Boolean(response.can_generate) : Boolean(response?.can_write)
		plannedRows.value = (response?.rows || []).map(row => {
			const normalized = row.planned_target === null || row.planned_target === undefined ? "" : row.planned_target
			return {
				...row,
				planned_target: normalized,
				_initialTarget: normalizeTargetDraft(normalized),
				_uid: `tt-${nextRowUid++}`,
			}
		})
		lastLoadedPlannedSig.value = reqSig
		targetsDirty.value = false
	} catch (reason) {
		if (seq !== plannedLoadSeq) return
		targetsError.value = reason?.message || "Could not load planned targets."
	} finally {
		if (seq === plannedLoadSeq) targetsLoading.value = false
	}
}

async function generatePlannedTargets() {
	if (targetsBusy.value || !effectiveCanGenerate.value) return
	if (plannedValidationError.value || hasDateMismatch.value) return
	const seq = ++plannedLoadSeq
	const reqFilters = plannedRequestFilters()
	const reqSig = plannedFilterSignature()
	targetsGenerating.value = true
	targetsError.value = ""
	try {
		const response = await generateTargetTracking(reqFilters)
		if (seq !== plannedLoadSeq) return
		serverCanWrite.value = Boolean(response?.can_write)
		serverCanGenerate.value = response?.can_generate !== undefined ? Boolean(response.can_generate) : Boolean(response?.can_write)
		const merged = mergeGeneratedPlannedRows(plannedRows.value, response?.rows || [], {
			makeUid: () => `tt-${nextRowUid++}`,
		})
		plannedRows.value = merged.rows
		targetsDirty.value = merged.dirty
		lastLoadedPlannedSig.value = reqSig
		const generatedCount = Number(response?.generated_count || 0)
		const skippedEmpty = response?.skipped_empty_dates || []
		if (generatedCount > 0 || skippedEmpty.length > 0) {
			refreshTargetTrackingReport()
		}
	} catch (reason) {
		if (seq !== plannedLoadSeq) return
		targetsError.value = reason?.message || "Could not generate target tracking data."
	} finally {
		if (seq === plannedLoadSeq) targetsGenerating.value = false
	}
}

function copyFirstDayToAll() {
	const firstDate = plannedDateGroups.value[0]?.date
	if (!firstDate) return
	plannedRows.value = applyDayTargetsToAllDates(plannedRows.value, firstDate)
	markTargetsDirty()
}

async function savePlanned() {
	if (targetsBusy.value || !effectiveCanWrite.value) return
	targetsError.value = ""

	const payload = []
	const seen = new Set()
	for (const row of plannedRows.value) {
		const rawTarget = row.planned_target
		const isBlank = rawTarget === "" || rawTarget === null || rawTarget === undefined
		if (!isBlank && (!Number.isFinite(Number(rawTarget)) || Number(rawTarget) < 0)) {
			targetsError.value = `Planned Target cannot be negative (${row.department} on ${formatTargetDate(row.target_date)}).`
			return
		}
		const key = `${row.target_date}|${row.department}`
		if (seen.has(key)) {
			targetsError.value = `Duplicate entry for ${formatTargetDate(row.target_date)} · ${row.department}.`
			return
		}
		seen.add(key)
		if (normalizeTargetDraft(rawTarget) === row._initialTarget) continue
		payload.push({
			target_date: row.target_date,
			department: row.department,
			planned_target: isBlank ? null : Number(rawTarget),
		})
	}

	if (!payload.length) {
		targetsDirty.value = false
		if (hasDateMismatch.value) {
			clearPlannedTable()
		}
		return
	}

	let savedOk = false
	targetsSaving.value = true
	try {
		await saveTargetTrackingPlans(payload)
		for (const row of plannedRows.value) {
			row._initialTarget = normalizeTargetDraft(row.planned_target)
		}
		targetsDirty.value = false
		savedOk = true
		showTargetsToast("Planned targets saved.", "success", "Saved")
		const existingKeys = new Set(displayRows.value.map(row => rowKey(row)))
		const clearedAny = payload.some(entry => entry.planned_target === null)
		const allPresentInReport = !clearedAny
			&& displayRows.value.length > 0
			&& payload.every(entry => existingKeys.has(`${entry.target_date}|${entry.department}`))
		if (allPresentInReport) {
			patchReportSourceTargets(payload)
			displayRows.value = applySavedTargetsToRows(displayRows.value, payload)
		} else {
			refreshTargetTrackingReport()
		}
	} catch (reason) {
		targetsError.value = reason?.message || "Could not save planned targets."
	} finally {
		targetsSaving.value = false
	}
	if (savedOk && hasDateMismatch.value) {
		clearPlannedTable()
	}
}
</script>

<style scoped>
.target-tracking {
	display: flex;
	flex-direction: column;
	gap: var(--erp-space-3);
}

/* Top section tabs */
.tt-tabs {
	display: inline-flex;
	align-self: flex-start;
	gap: 4px;
	padding: 3px;
	border: 1px solid var(--erp-border);
	border-radius: var(--erp-control-radius);
	background: var(--erp-surface-muted);
}

.tt-tabs__button {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 34px;
	padding: 5px 14px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--erp-text-muted);
	font: inherit;
	font-size: var(--erp-font-size-table);
	font-weight: var(--erp-font-weight-medium);
	cursor: pointer;
	transition: background-color 0.15s ease, color 0.15s ease;
}

.tt-tabs__button:hover {
	color: var(--erp-text);
}

.tt-tabs__button.is-active {
	background: var(--erp-surface);
	color: var(--erp-accent-ink);
	box-shadow: var(--erp-shadow-xs);
	font-weight: var(--erp-font-weight-semibold);
}

.tt-tabs__dot {
	width: 7px;
	height: 7px;
	border-radius: 999px;
	background: var(--erp-accent);
}

/* Results header + inline toolbar */
.tt-results-heading {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	justify-content: space-between;
	gap: var(--erp-space-3);
	padding: 2px 2px var(--erp-space-2);
}

.tt-results-heading p {
	margin: 0 0 2px;
	color: var(--erp-accent);
	font-size: var(--erp-font-size-min);
	font-weight: 800;
	letter-spacing: 0.055em;
	text-transform: uppercase;
}

.tt-results-heading h3 {
	margin: 0;
	color: var(--erp-text);
	font-size: 15px;
}

.tt-results-meta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px 14px;
	margin-top: 4px;
}

.tt-legend {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
}

.tt-legend > span {
	display: inline-flex;
	align-items: center;
}

.tt-results-tip {
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
}

.tt-results-heading__controls {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: var(--erp-space-2);
}

.tt-inline-filter {
	display: grid;
	gap: 4px;
	min-width: 170px;
}

.tt-inline-clear {
	min-height: 32px;
}

.tt-row-badge {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-height: 32px;
	padding: 0 10px;
	border: 1px solid var(--erp-border);
	border-radius: var(--erp-control-radius);
	background: var(--erp-surface-soft);
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
}

.tt-row-badge b {
	color: var(--erp-text);
}

/* Table */
.tt-table-scroll {
	max-height: 70vh;
}

.tt-table thead th {
	position: sticky;
	top: 0;
	z-index: 2;
	background: var(--erp-surface-muted);
	white-space: nowrap;
}

.tt-table tbody tr:not(.report-total-row):hover > td:not(.tt-pct--pass):not(.tt-pct--fail),
.tt-planned-table tbody tr:hover > td {
	background: rgba(15, 118, 110, 0.045);
}

.tt-row--date-start > td {
	border-top: 2px solid var(--erp-border-strong, #cbd5e1);
}

.tt-row--alt-date > td:not(.tt-pct--pass):not(.tt-pct--fail) {
	background: var(--erp-surface-soft);
}

.tt-cell--date {
	white-space: nowrap;
	color: var(--erp-text-muted);
	font-variant-numeric: tabular-nums;
}

.tt-cell--dept {
	font-weight: 600;
	white-space: nowrap;
}

.tt-dept-dot {
	display: inline-block;
	width: 7px;
	height: 7px;
	margin-right: 7px;
	border-radius: 999px;
	vertical-align: middle;
}

.tt-dept-dot--cutting { background: #2563eb; }
.tt-dept-dot--finishing { background: #7c3aed; }
.tt-dept-dot--packing { background: #0d9488; }
.tt-dept-dot--sewing { background: #d97706; }

.tt-cell--style {
	min-width: 18ch;
	max-width: 34ch;
}

.tt-style-list {
	line-height: 1.45;
	white-space: normal;
}

.tt-style-sep {
	color: var(--erp-text-muted);
}

.tt-empty-cell {
	color: var(--erp-text-muted);
}

.tt-no-match-cell {
	padding: 20px 12px;
	text-align: center;
	color: var(--erp-text-muted);
}

.tt-num {
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.tt-num--strong {
	font-weight: 600;
}

/* Achieved Target Line OP hover trigger */
.tt-achieved-trigger {
	display: inline-block;
	padding: 2px 6px;
	margin: -2px -6px;
	border-radius: 5px;
	border-bottom: 1.5px dashed var(--erp-accent);
	color: var(--erp-accent-ink, var(--erp-text));
	cursor: help;
	transition: background-color 0.15s ease, color 0.15s ease;
}

.tt-achieved-trigger:hover,
.tt-achieved-trigger:focus-visible,
.tt-achieved-trigger.is-active {
	outline: none;
	background: var(--erp-accent-soft);
	color: var(--erp-accent);
}

/* Achieved % color indication ONLY (Diff has no color) */
.tt-cell--pct {
	font-weight: 700;
}

.tt-pct--pass {
	background: #c6efce;
	color: #006100;
}

.tt-pct--fail {
	background: #ffc7ce;
	color: #9c0006;
}

/* Sleek inline Reason input */
.tt-cell--reason {
	min-width: 220px;
}

.tt-reason-editor {
	display: flex;
	align-items: center;
	gap: 6px;
}

.tt-reason-input {
	width: 100%;
	padding: 5px 8px;
	border: 1px solid transparent;
	border-radius: 6px;
	background: transparent;
	color: var(--erp-text);
	font: inherit;
	font-size: var(--erp-font-size-table);
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.tt-reason-input:hover {
	border-color: var(--erp-border);
	background: var(--erp-surface);
}

.tt-reason-input:focus {
	outline: none;
	border-color: var(--erp-accent);
	background: var(--erp-surface);
	box-shadow: 0 0 0 2px var(--erp-accent-soft);
}

.tt-reason-status {
	font-size: 0.85rem;
	color: var(--erp-text-muted);
	flex-shrink: 0;
}

.tt-reason-status--saved {
	color: #006100;
}

.tt-reason-print {
	display: none;
}

/* Planned Target Tab (mirrors ReportShell layout) */
.tt-planned {
	overflow: hidden;
}

.tt-planned__filters {
	display: flex;
	align-items: flex-end;
	gap: var(--erp-space-3);
	padding: 14px 18px;
	background: var(--erp-surface-soft);
	border-bottom: 1px solid var(--erp-border);
}

.tt-planned__filter-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(175px, 240px));
	gap: 16px 20px;
	min-width: 0;
	flex: 1;
	align-items: end;
}

.tt-planned__commands {
	flex: 0 0 auto;
	padding-bottom: 1px;
}

.tt-planned__body {
	display: flex;
	flex-direction: column;
	gap: var(--erp-space-3);
	padding: var(--erp-space-4);
}

.tt-planned__msg {
	margin: 0;
}

.tt-dirty-banner {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 10px 14px;
	padding: 10px 14px;
	border: 1px solid var(--erp-attention-border);
	border-radius: var(--erp-control-radius);
	background: var(--erp-attention-soft);
	color: var(--erp-attention-text);
	font-size: var(--erp-font-size-caption);
}

.tt-dirty-banner > div {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

.tt-day-card__identity {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px 12px;
}

.tt-day-status {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 3px 9px;
	border-radius: 999px;
	border: 1px solid var(--erp-border);
	font-size: 11px;
	font-weight: 700;
	letter-spacing: 0.02em;
}

.tt-day-status i {
	font-size: 11px;
}

.tt-day-status--success {
	border-color: var(--erp-success);
	background: var(--erp-success-soft);
	color: var(--erp-success-text, var(--erp-success));
}

.tt-day-status--info {
	border-color: var(--erp-info);
	background: var(--erp-info-soft);
	color: var(--erp-info);
}

.tt-day-status--warn {
	border-color: var(--erp-attention-border);
	background: var(--erp-attention-soft);
	color: var(--erp-attention-text);
}

.tt-day-status--muted {
	border-color: var(--erp-border);
	background: var(--erp-surface);
	color: var(--erp-text-muted);
}

.tt-number-input.is-modified {
	border-color: var(--erp-accent);
	background: var(--erp-accent-soft);
	color: var(--erp-text);
}

.tt-range-hint {
	margin: 0 0 var(--erp-space-2);
}

.tt-planned__loading {
	display: flex;
	flex-direction: column;
	gap: var(--erp-space-2);
}

.tt-planned__empty {
	padding: var(--erp-space-5);
}

.tt-planned__days {
	display: flex;
	flex-direction: column;
	gap: var(--erp-space-3);
}

.tt-day-card {
	display: grid;
	gap: var(--erp-space-2);
	padding: var(--erp-space-3);
	border: 1px solid var(--erp-border);
	border-radius: var(--erp-panel-radius);
	background: var(--erp-surface-soft);
}

.tt-day-card__header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 14px;
	padding: 2px 2px 4px;
}

.tt-day-card__date {
	display: flex;
	align-items: center;
	gap: 9px;
}

.tt-day-card__date > span {
	display: grid;
	width: 34px;
	height: 34px;
	border-radius: var(--erp-control-radius);
	background: var(--erp-accent);
	color: var(--erp-on-accent);
	font-size: 14px;
	font-weight: 800;
	place-items: center;
}

.tt-day-card__date h3 {
	margin: 0;
	font-size: 14px;
	font-variant-numeric: tabular-nums;
}

.tt-day-card__counts {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.tt-day-card__counts span {
	display: grid;
	min-width: 82px;
	padding: 5px var(--erp-space-2);
	border: 1px solid var(--erp-border);
	border-radius: 7px;
	background: var(--erp-surface);
	color: var(--erp-text-muted);
}

.tt-day-card__counts small {
	font-size: var(--erp-font-size-min);
	font-weight: 700;
	text-transform: uppercase;
}

.tt-day-card__counts b {
	margin-top: 1px;
	color: var(--erp-text);
	font-size: var(--erp-font-size-caption);
	font-variant-numeric: tabular-nums;
}

.tt-day-card__total {
	border-color: var(--erp-accent-border, var(--erp-accent)) !important;
	background: var(--erp-accent-soft) !important;
}

.tt-day-card__total b {
	color: var(--erp-accent) !important;
}

.tt-planned-table {
	background: var(--erp-surface);
}

.tt-number-input {
	width: 145px;
	padding: 6px 9px;
	border: 1px solid var(--erp-border);
	border-radius: var(--erp-control-radius);
	background: var(--erp-surface);
	color: var(--erp-text);
	text-align: right;
	font: inherit;
	font-variant-numeric: tabular-nums;
}

.tt-number-input:focus {
	outline: none;
	border-color: var(--erp-accent);
	box-shadow: 0 0 0 2px var(--erp-accent-soft);
}

@media (max-width: 820px) {
	.tt-planned__filters {
		flex-direction: column;
		align-items: stretch;
	}
	.tt-planned__filter-grid {
		grid-template-columns: 1fr;
	}
}

@media print {
	.tt-reason-editor { display: none; }
	.tt-reason-readonly { display: none; }
	.tt-reason-print { display: inline; }
	.tt-achieved-trigger { border-bottom: 0; padding: 0; margin: 0; }
}
</style>

<style>
/* Teleported Achieved Target Line OP hover popover */
.tt-breakdown-popover {
	position: fixed;
	z-index: 1200;
	width: max-content;
	min-width: 280px;
	max-width: min(560px, calc(100vw - 24px));
	max-height: min(440px, calc(100vh - 24px));
	display: flex;
	flex-direction: column;
	overflow: hidden;
	border: 1px solid var(--erp-border-strong, #cbd5e1);
	border-radius: 10px;
	background: var(--erp-surface, #ffffff);
	color: var(--erp-text, #0f172a);
	box-shadow: 0 14px 36px -10px rgba(15, 23, 42, 0.24), 0 4px 12px -4px rgba(15, 23, 42, 0.12);
	font-size: 12px;
}

.tt-breakdown-popover__header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px 12px;
	padding: 9px 12px;
	border-bottom: 1px solid var(--erp-border, #e2e8f0);
	background: var(--erp-surface-soft, #f8fafc);
}

.tt-breakdown-popover__title {
	display: inline-flex;
	align-items: center;
	gap: 6px;
}

.tt-breakdown-popover .tt-dept-dot {
	display: inline-block;
	width: 7px;
	height: 7px;
	border-radius: 999px;
	flex-shrink: 0;
}

.tt-breakdown-popover .tt-dept-dot--cutting { background: #2563eb; }
.tt-breakdown-popover .tt-dept-dot--finishing { background: #7c3aed; }
.tt-breakdown-popover .tt-dept-dot--packing { background: #0d9488; }
.tt-breakdown-popover .tt-dept-dot--sewing { background: #d97706; }

.tt-breakdown-popover__title strong {
	font-size: 13px;
	font-weight: 700;
}

.tt-breakdown-popover__date {
	color: var(--erp-text-muted, #64748b);
	font-size: 11px;
	font-variant-numeric: tabular-nums;
}

.tt-breakdown-popover__summary {
	display: inline-flex;
	align-items: center;
	gap: 6px;
}

.tt-breakdown-pill {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 2px 8px;
	border: 1px solid var(--erp-border, #e2e8f0);
	border-radius: 999px;
	background: var(--erp-surface, #ffffff);
	color: var(--erp-text-muted, #475569);
	font-size: 11px;
	font-variant-numeric: tabular-nums;
}

.tt-breakdown-pill b {
	color: var(--erp-text, #0f172a);
}

.tt-breakdown-pill--primary {
	border-color: #cbe5d7;
	background: var(--erp-mint, #edf7f1);
	color: var(--erp-accent, #0f766e);
}

.tt-breakdown-pill--primary b {
	color: var(--erp-accent, #0f766e);
}

.tt-breakdown-popover__body {
	overflow: auto;
	padding: 10px 12px;
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.tt-breakdown-style {
	border: 1px solid var(--erp-border, #e2e8f0);
	border-radius: 8px;
	background: var(--erp-surface, #ffffff);
	overflow: hidden;
}

.tt-breakdown-style__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 6px 10px;
	background: var(--erp-surface-muted, #f1f5f9);
	border-bottom: 1px solid var(--erp-border, #e2e8f0);
}

.tt-breakdown-style__name {
	font-weight: 700;
	color: var(--erp-text, #0f172a);
}

.tt-breakdown-style__totals {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	white-space: nowrap;
	font-variant-numeric: tabular-nums;
}

.tt-breakdown-style__attr-tag {
	padding: 1px 6px;
	border: 1px solid var(--erp-border, #cbd5e1);
	border-radius: 4px;
	background: var(--erp-surface, #ffffff);
	color: var(--erp-text-muted, #475569);
	font-size: 10px;
	font-weight: 700;
	text-transform: uppercase;
	letter-spacing: 0.03em;
}

.tt-breakdown-style__sub {
	color: var(--erp-text-muted, #64748b);
	font-size: 11px;
}

.tt-breakdown-style__qty {
	color: var(--erp-accent, #0f766e);
	font-weight: 700;
}

.tt-breakdown-table-wrap {
	overflow-x: auto;
}

.tt-breakdown-table {
	width: 100%;
	border-collapse: collapse;
	font-variant-numeric: tabular-nums;
}

.tt-breakdown-table th,
.tt-breakdown-table td {
	padding: 5px 8px;
	border-bottom: 1px solid var(--erp-border, #e2e8f0);
	text-align: left;
	white-space: nowrap;
}

.tt-breakdown-table tbody tr:last-child td {
	border-bottom: 0;
}

.tt-breakdown-table thead th {
	background: var(--erp-surface-soft, #f8fafc);
	color: var(--erp-text-muted, #64748b);
	font-size: 11px;
	font-weight: 700;
}

.tt-breakdown-table .is-num {
	text-align: right;
}

.tt-breakdown-table .is-total {
	font-weight: 700;
	color: var(--erp-text, #0f172a);
}

.tt-breakdown-table__attr {
	font-weight: 600;
	color: var(--erp-text, #0f172a);
}

.tt-breakdown-table tfoot td {
	border-top: 1px solid var(--erp-border-strong, #cbd5e1);
	border-bottom: 0;
	background: var(--erp-surface-soft, #f8fafc);
	font-weight: 700;
}
</style>
