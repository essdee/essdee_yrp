<template>
	<DepartmentPage title="Cutting Work Entry" back-to="/cutting/work-entry" back-label="Cutting Work Entry" :show-title="false" flat full-width inline-navigation>
		<ListPageSkeleton v-if="initializing" />
		<WorkspaceLoadError v-else-if="initError" :message="initError" :loading="initializing" @retry="init" />

		<section v-else class="erp-card erp-editor-shell we-editor-shell" aria-label="Cutting Work Entry editor">
			<header class="erp-editor-header we-editor-header">
				<div class="we-editor-leading">
					<InlinePageNavigation />
					<DocumentStepButtons
						v-if="draftName && (adjacentEntries.previous || adjacentEntries.next)"
						document-label="work entry"
						:previous-name="adjacentEntries.previous?.name || ''"
						:next-name="adjacentEntries.next?.name || ''"
						:disabled="busy || initializing"
						@previous="goToEntry(adjacentEntries.previous)"
						@next="goToEntry(adjacentEntries.next)"
					/>
					<div class="we-editor-identity">
						<span>{{ draftName ? formatDdmmyyyy(date) : "YRP Daily Production" }}</span>
						<h1 class="erp-doc-title">
							<DocumentNameCopy v-if="draftName" :name="draftName" />
							<template v-else>Cutting Work Entry</template>
						</h1>
					</div>
					<DocumentStatusBadge v-if="draftName" label="Draft" tone="warning" />
					<span class="we-save-state" :class="saveStateClass">{{ saveStateText }}</span>
				</div>

				<div class="erp-editor-actions we-editor-actions">
					<Button
						v-if="draftName && canDelete"
						label="Delete"
						icon="pi pi-trash"
						severity="danger"
						text
						:disabled="busy"
						@click="openConfirm('delete')"
					/>
					<Button
						v-if="canSave"
						:label="draftName ? 'Save' : 'Save as Draft'"
						icon="pi pi-save"
						severity="secondary"
						outlined
						:loading="busy && activeAction === 'save'"
						:disabled="busy"
						@click="saveDraft"
					/>
					<Button
						v-if="canSubmit"
						label="Submit"
						icon="pi pi-check"
						:loading="busy && activeAction === 'submit'"
						:disabled="busy"
						@click="requestSubmit"
					/>
				</div>
			</header>

			<div class="we-editor-body">
				<Message v-if="errorLines.length" severity="error" :closable="false">
					<div class="we-error-list">
						<strong>
							Can't {{ triedAction }} — {{ errorLines.length }}
							{{ errorLines.length === 1 ? "problem" : "problems" }} to fix
						</strong>
						<ul>
							<li v-for="(line, idx) in errorLines" :key="idx">{{ line }}</li>
						</ul>
					</div>
				</Message>

				<Message v-if="appliedDate && grouped.unlinkedCutters.length" severity="warn" :closable="false">
					{{ grouped.unlinkedCutters.length }} unlinked
					{{ grouped.unlinkedCutters.length === 1 ? "cutter" : "cutters" }}:
					<strong>{{ grouped.unlinkedCutters.join(", ") }}</strong>. Map employee in SD YRP Cutter before submitting.
				</Message>

				<!-- 2-Column Top Grid (NO Advance field anywhere!) -->
				<div class="we-editor-grid">
					<section class="erp-card we-panel">
						<header class="erp-section-header we-panel__header">
							<h2>Cutting Details</h2>
						</header>

						<div class="we-cut-form-grid">
							<div class="we-form-field">
								<label class="erp-field-label" for="we-cut-date">
									Date <span class="erp-required-mark" aria-hidden="true">*</span>
								</label>
								<DateField
									input-id="we-cut-date"
									v-model="date"
									aria-label="Date"
									required
									@change="dirty = true"
								/>
							</div>

							<div class="we-form-field">
								<label class="erp-field-label" for="we-cut-unit">Unit</label>
								<Select
									input-id="we-cut-unit"
									v-model="unit"
									:options="unitList"
									fluid
									aria-label="Unit"
									@change="dirty = true"
								/>
							</div>

							<div class="we-form-field">
								<label class="erp-field-label" for="we-cut-location">Cutting Location</label>
								<Select
									input-id="we-cut-location"
									v-model="cuttingLocation"
									:options="CUTTING_LOCATION_OPTIONS"
									option-label="label"
									option-value="value"
									fluid
									aria-label="Cutting Location"
									@change="onLocationChange"
								/>
							</div>

							<div class="we-cut-fetch">
								<Button
									label="Fetch from YRP"
									icon="pi pi-download"
									:loading="fetching"
									:disabled="fetching || !date"
									@click="fetchProduction()"
								/>
								<span v-if="dateChangedAfterFetch" class="we-fetch-hint">
									Date changed — press Fetch
								</span>
							</div>
						</div>
					</section>

					<section class="erp-card we-panel">
						<header class="erp-section-header we-panel__header">
							<h2>Summary</h2>
						</header>
						<div class="we-summary-grid">
							<div class="we-summary-tile">
								<span class="we-summary-tile__label">Cutters</span>
								<strong class="we-summary-tile__val">{{ grouped.cutterCount }}</strong>
							</div>
							<div class="we-summary-tile">
								<span class="we-summary-tile__label">Total Qty</span>
								<strong class="we-summary-tile__val">{{ grouped.grandQtyByUom }}</strong>
							</div>
							<div class="we-summary-tile we-summary-tile--total">
								<span class="we-summary-tile__label">Total Amount</span>
								<strong class="we-summary-tile__val we-summary-tile__val--big">{{ formatCurrency(grouped.grandAmount) }}</strong>
							</div>
							<div class="we-summary-status">
								<Tag :severity="summaryTagSeverity" :value="summaryStat.text" />
							</div>
						</div>
					</section>
				</div>

				<!-- Grouped Cutting Wage Table Card -->
				<section class="erp-card we-rows-card">
					<header class="erp-section-header we-rows-card__header">
						<div class="we-rows-card__title-group">
							<h2>Cutting Rows</h2>
							<span v-if="appliedDate" class="we-src-note">
								YRP Daily Production · {{ formatDdmmyyyy(appliedDate) }} · Creates one entry per employee on submit
							</span>
						</div>
						<Button
							label="Add Row"
							icon="pi pi-plus"
							size="small"
							outlined
							:disabled="busy || fetching"
							@click="openAddRowDialog"
						/>
					</header>

					<Message v-if="deletedRowNotice" severity="info" :closable="false" class="we-undo-banner">
						<div class="we-undo-row">
							<span>{{ deletedRowNotice }}</span>
							<Button label="Undo" size="small" text @click="undoRemoveRow" />
						</div>
					</Message>

					<div v-if="!appliedDate && !rows.length" class="we-empty-wrap">
						<div class="erp-empty-state">
							<span class="erp-empty-state__icon"><i class="pi pi-download" aria-hidden="true" /></span>
							<strong>No data fetched yet</strong>
							<span>Select a date and click <strong>Fetch from YRP</strong> or click <strong>Add Row</strong>. Submitting creates one submitted entry per employee.</span>
						</div>
					</div>

					<div v-else-if="!grouped.groups.length" class="we-empty-wrap">
						<div class="erp-empty-state">
							<span class="erp-empty-state__icon"><i class="pi pi-inbox" aria-hidden="true" /></span>
							<strong>No piece-rate cutting production on {{ formatDdmmyyyy(appliedDate) }}</strong>
							<span>Select another date, change Cutting Location above, or click <strong>Add Row</strong>.</span>
						</div>
					</div>

					<div v-else class="we-table-wrap">
						<table class="we-table we-wage">
							<thead>
								<tr>
									<th>Employee ID</th>
									<th>Cutter / Employee</th>
									<th>Lot</th>
									<th>Item</th>
									<th>UOM</th>
									<th class="we-r">Qty</th>
									<th class="we-r">Rate (₹)</th>
									<th class="we-r">Amount (₹)</th>
									<th class="we-col-act" aria-label="Actions" />
								</tr>
							</thead>
							<tbody>
								<template v-for="group in grouped.groups" :key="group.cutter">
									<tr v-for="(item, idx) in group.items" :key="`${group.cutter}-${item.lot}-${item.item}-${item._idx}`">
										<td>
											<template v-if="idx === 0">
												<strong v-if="group.linked" class="we-emp-id">{{ group.employee }}</strong>
												<Tag v-else severity="warn" value="Not linked" />
											</template>
										</td>
										<td>
											<template v-if="idx === 0">
												<div v-if="group.linked" class="we-cutter-inline" :title="`Cutter: ${group.cutter}`">
													<span class="we-emp-name">{{ group.employee_name || group.employee }}</span>
													<span v-if="group.cutter && group.cutter !== (group.employee_name || group.employee)" class="we-cutter-tag">({{ group.cutter }})</span>
												</div>
												<div v-else class="we-cutter-unlinked">
													<span class="we-emp-name">{{ group.cutter }}</span>
												</div>
											</template>
										</td>
										<td>
											<span class="we-lot-link" :title="item.production_detail ? `${item.lot || ''} · ${item.production_detail}` : (item.lot || '')">
												<DocumentLink doctype="SD YRP Lot" :name="item.lot" :label="item.lot || '—'" new-tab @click.stop />
											</span>
										</td>
										<td>
											<span class="we-item-cell" :title="item.item_name && item.item_name !== item.item ? `${item.item} · ${item.item_name}` : item.item">
												<DocumentLink doctype="Item" :name="item.item" new-tab @click.stop />
											</span>
										</td>
										<td>
											<Select
												:model-value="item.uom || 'Pcs'"
												:options="cuttingUomList"
												size="small"
												class="we-uom-select"
												:aria-label="`UOM for ${item.item}`"
												@update:model-value="(val) => onRowUomChange(item._idx, val)"
											/>
										</td>
										<td
											class="we-r we-num"
											:title="item.uom === 'Dozen' ? `${formatQty(item.qty)} Pcs = ${formatQty(item.displayQty)} Dozen` : undefined"
										>
											<strong>{{ formatQty(item.displayQty) }}</strong>
										</td>
										<td class="we-r we-num">
											<template v-if="item.rate !== null">
												<span
													:title="item.uom === 'Dozen' ? `${formatCurrency(item.rate)} / Dozen` : undefined"
												>{{ formatCurrency(item.rate) }}</span>
											</template>
											<template v-else-if="item.rateRecord?.status === 'Pending'">
												<Tag severity="warn" value="Pending approval" />
											</template>
											<template v-else-if="item.rateRecord?.status === 'Expired'">
												<Tag severity="secondary" value="Expired" />
											</template>
											<template v-else-if="item.rateRecord?.status === 'Rejected'">
												<Tag severity="danger" value="Rejected" />
											</template>
											<span v-else class="we-dash">—</span>
										</td>
										<td class="we-r we-num">
											<strong v-if="item.amount !== null">{{ formatCurrency(item.amount) }}</strong>
											<span v-else class="we-dash">—</span>
										</td>
										<td class="we-col-act">
											<Button
												icon="pi pi-trash"
												severity="danger"
												text
												rounded
												size="small"
												title="Remove row"
												:aria-label="`Remove ${item.item || 'row'}`"
												:disabled="busy"
												@click="requestRemoveRow(item._idx)"
											/>
										</td>
									</tr>
									<tr class="we-subtotal-row">
										<td />
										<td />
										<td colspan="3">Subtotal</td>
										<td class="we-r we-num">{{ group.qtyByUom }}</td>
										<td />
										<td class="we-r we-num">{{ formatCurrency(group.amountSum) }}</td>
										<td />
									</tr>
								</template>
							</tbody>
							<tfoot>
								<tr>
									<td />
									<td>Total</td>
									<td />
									<td />
									<td />
									<td class="we-r we-num">{{ grouped.grandQtyByUom }}</td>
									<td />
									<td class="we-r we-num">{{ formatCurrency(grouped.grandAmount) }}</td>
									<td />
								</tr>
							</tfoot>
						</table>
					</div>
				</section>

				<DocumentActivity
					v-if="draftName"
					class="erp-card we-activity-card"
					doctype="SD YRP Work Entry"
					:name="draftName"
					:record="activityRecord"
				/>
			</div>
		</section>

		<!-- Add Cutting Row Modal -->
		<Dialog
			v-model:visible="addRowVisible"
			header="Add Cutting Row"
			modal
			class="erp-dialog--md"
		>
			<div class="we-add-row-form">
				<Message v-if="addRowError" severity="error" :closable="false">{{ addRowError }}</Message>
				<div class="we-form-field">
					<label class="erp-field-label" for="we-cut-add-cutter">
						Cutter / Employee <span class="erp-required-mark" aria-hidden="true">*</span>
					</label>
					<Select
						input-id="we-cut-add-cutter"
						v-model="addRowForm.cutter"
						:options="cutterSelectOptions"
						option-label="label"
						option-value="value"
						filter
						placeholder="Select piece-rate cutter"
						fluid
					/>
				</div>
				<div class="we-add-row-grid">
					<div class="we-form-field">
						<label class="erp-field-label" for="we-cut-add-lot">Lot</label>
						<LinkField
							input-id="we-cut-add-lot"
							:model-value="addRowForm.lot"
							:reset-version="addRowLotResetVersion"
							doctype="SD YRP Lot"
							:search-handler="searchLots"
							:disabled="!cuttingLotChoices.length"
							:allow-create="false"
							:show-validation-message="false"
							:delay="0"
							:placeholder="addRowForm.item ? (cuttingLotChoices.length ? 'Search lot for item…' : 'No lots for item') : (cuttingLotChoices.length ? 'Search lot…' : 'No lots available')"
							show-clear
							@update:model-value="onAddLotModelUpdate"
							@select="onAddLotSelect"
							@clear="onAddLotClear"
						/>
						<span v-if="selectedAddLotMeta?.production_detail" class="we-field-note">{{ selectedAddLotMeta.production_detail }}</span>
						<span v-else-if="selectedAddLotMeta?.is_folding_lot" class="we-field-note">Folding Lot</span>
					</div>
					<div class="we-form-field">
						<label class="erp-field-label" for="we-cut-add-item">
							Item <span class="erp-required-mark" aria-hidden="true">*</span>
						</label>
						<LinkField
							input-id="we-cut-add-item"
							:model-value="addRowForm.item"
							:reset-version="addRowItemResetVersion"
							doctype="Item"
							:search-handler="searchItems"
							:disabled="Boolean(addRowForm.lot) || !cuttingItemChoices.length"
							:allow-create="false"
							:show-validation-message="false"
							:delay="0"
							:show-clear="!addRowForm.lot && Boolean(addRowForm.item)"
							:placeholder="cuttingItemChoices.length ? 'Search item…' : 'No items available'"
							@update:model-value="onAddItemModelUpdate"
							@select="onAddItemSelect"
							@clear="onAddItemClear"
						/>
						<span v-if="addRowForm.lot" class="we-field-note">Auto-set from lot (clear lot to change)</span>
					</div>
				</div>
				<div class="we-add-row-grid">
					<div class="we-form-field">
						<label class="erp-field-label" for="we-cut-add-uom">UOM</label>
						<Select
							input-id="we-cut-add-uom"
							v-model="addRowForm.uom"
							:options="cuttingUomList"
							fluid
						/>
					</div>
					<div class="we-form-field">
						<label class="erp-field-label" for="we-cut-add-qty">
							Qty (Pcs) <span class="erp-required-mark" aria-hidden="true">*</span>
						</label>
						<InputText
							id="we-cut-add-qty"
							v-model="addRowForm.qty"
							inputmode="decimal"
							placeholder="0"
							fluid
							@keyup.enter="confirmAddRow"
						/>
					</div>
				</div>
			</div>
			<template #footer>
				<Button label="Cancel" severity="secondary" text @click="addRowVisible = false" />
				<Button label="Add Row" icon="pi pi-plus" @click="confirmAddRow" />
			</template>
		</Dialog>

		<!-- Simple Confirm Modal -->
		<WorkEntryConfirmDialog
			v-model:visible="confirmVisible"
			:title="confirmState.title"
			:message="confirmState.message"
			:confirm-label="confirmState.confirmLabel"
			:severity="confirmState.severity"
			:busy="busy"
			@confirm="executeConfirm"
		/>
	</DepartmentPage>
</template>

<script setup>
import "./workEntry.css"

import Button from "primevue/button"
import Dialog from "primevue/dialog"
import InputText from "primevue/inputtext"
import Message from "primevue/message"
import Select from "primevue/select"
import Tag from "primevue/tag"
import { useToast } from "primevue/usetoast"
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"

import DocumentLink from "../../components/common/DocumentLink.vue"
import DepartmentPage from "../../components/DepartmentPage.vue"
import DateField from "../../components/common/DateField.vue"
import LinkField from "../../components/common/LinkField.vue"
import DocumentNameCopy from "../../components/common/DocumentNameCopy.vue"
import ListPageSkeleton from "../../components/common/ListPageSkeleton.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import DocumentActivity from "../../components/documents/DocumentActivity.vue"
import DocumentStatusBadge from "../../components/documents/DocumentStatusBadge.vue"
import DocumentStepButtons from "../../components/navigation/DocumentStepButtons.vue"
import InlinePageNavigation from "../../components/navigation/InlinePageNavigation.vue"
import WorkEntryConfirmDialog from "./WorkEntryConfirmDialog.vue"
import {
	bulkDeleteWorkEntries,
	fetchCuttingProduction,
	getGrnOptions,
	getRateMap,
	getWorkEntry,
	getWorkEntryContext,
	listPieceRateCutters,
	listWorkEntries,
	saveWorkEntry,
	submitCuttingBatch,
} from "./workEntryApi.js"
import {
	CUTTING_UOM_OPTIONS,
	UNIT_OPTIONS,
	findAdjacentEntry,
	formatCurrency,
	formatDdmmyyyy,
	formatQty,
	groupCuttingRows,
	lookupRate,
	readWorkEntryNavSequence,
	resolveAllowedDesignations,
	round2,
	saveWorkEntryNavSequence,
	toNumber,
	todayIso,
} from "./workEntryUtils.js"

const router = useRouter()
const route = useRoute()
const toast = useToast()

const initializing = ref(true)
const initError = ref("")
const context = ref({})
const rateMap = ref({})

const DEFAULT_CUTTING_LOCATION = "Manual Cutting"

const CUTTING_LOCATION_OPTIONS = [
	{ label: "All locations", value: "" },
	{ label: "Manual Cutting", value: "Manual Cutting" },
	{ label: "Machine Cutting", value: "Machine Cutting" },
]

function normalizeCuttingLocation(val) {
	const s = String(val ?? "").trim()
	if (!s || s === "All" || s === "All locations") return ""
	if (s === "Manual") return "Manual Cutting"
	if (s === "Machine") return "Machine Cutting"
	return s
}

const draftName = ref("")
const draftModified = ref("")
const date = ref(todayIso())
const unit = ref("Unit - 2")
const cuttingLocation = ref(DEFAULT_CUTTING_LOCATION)
const appliedDate = ref("")
const rows = ref([])

function cleanEmpName(name, id) {
	let s = String(name || "").trim()
	const cleanId = String(id || "").trim()
	if (!cleanId || !s) return s
	const suffix = `(${cleanId})`
	while (s.endsWith(suffix)) {
		s = s.slice(0, -suffix.length).trim()
	}
	return s
}

const fetching = ref(false)
let fetchSeq = 0
let initSeq = 0
const busy = ref(false)
const activeAction = ref("")
const dirty = ref(false)
const showErrors = ref(false)
const triedAction = ref("save")
const serverErrors = ref([])

const pieceRateCutters = ref([])
const cuttingGrnOptions = ref({ lots: [], items: [], combinations: [] })
const addRowVisible = ref(false)
const addRowError = ref("")
const addRowForm = ref({ cutter: "", lot: "", item: "", uom: "Pcs", qty: "" })
const addRowItemAutoSetFromLot = ref(false)
const addRowLotResetVersion = ref(0)
const addRowItemResetVersion = ref(0)
const deletedRowNotice = ref("")
const undoDeletedRow = ref(null)
let deleteNoticeTimer = null

function clearDeleteNoticeTimer() {
	if (deleteNoticeTimer) {
		clearTimeout(deleteNoticeTimer)
		deleteNoticeTimer = null
	}
}

const cutterSelectOptions = computed(() => {
	const map = new Map()
	for (const c of pieceRateCutters.value || []) {
		if (!c?.cutter) continue
		map.set(c.cutter, {
			value: c.cutter,
			cutter: c.cutter,
			employee: c.employee || "",
			employee_name: c.employee_name || c.cutter,
			label: c.employee ? `${c.employee_name || c.cutter} (${c.employee}) · ${c.cutter}` : c.cutter,
		})
	}
	for (const r of rows.value || []) {
		if (!r?.cutter || map.has(r.cutter)) continue
		map.set(r.cutter, {
			value: r.cutter,
			cutter: r.cutter,
			employee: r.employee || "",
			employee_name: r.employee_name || r.cutter,
			label: r.employee ? `${r.employee_name || r.cutter} (${r.employee}) · ${r.cutter}` : r.cutter,
		})
	}
	return [...map.values()]
})

const confirmVisible = ref(false)
const confirmState = ref({
	action: "",
	title: "",
	message: "",
	confirmLabel: "Submit",
	severity: "primary",
})

const unitList = computed(() => (context.value?.units?.length ? context.value.units : UNIT_OPTIONS))
const cuttingUomList = computed(() => {
	const raw = context.value?.cutting_uoms?.length ? context.value.cutting_uoms : CUTTING_UOM_OPTIONS
	const allowed = new Set(CUTTING_UOM_OPTIONS)
	const filtered = raw.filter((u) => allowed.has(u))
	return filtered.length ? filtered : [...CUTTING_UOM_OPTIONS]
})
const canSave = computed(() =>
	draftName.value
		? Boolean(context.value?.can_write_entries ?? true)
		: Boolean(context.value?.can_create_entries ?? true),
)
const canSubmit = computed(() =>
	Boolean(context.value?.can_create_entries ?? true)
	&& Boolean(context.value?.can_submit_entries ?? true),
)
const canDelete = computed(() => Boolean(context.value?.can_delete_entries ?? context.value?.is_manager))
const navSequence = ref([])
const adjacentEntries = computed(() => findAdjacentEntry(navSequence.value, draftName.value))
const activityRecord = computed(() =>
	draftName.value
		? {
				name: draftName.value,
				doctype: "SD YRP Work Entry",
				modified: draftModified.value,
				docstatus: 0,
				status: "Draft",
			}
		: null,
)

async function ensureNavSequence(currentId) {
	if (!currentId) {
		navSequence.value = []
		return
	}
	const cached = readWorkEntryNavSequence("cutting")
	if (cached.some((item) => item.name === currentId)) {
		navSequence.value = cached
		return
	}
	try {
		const res = await listWorkEntries({
			department_scope: "cutting",
			start: 0,
			page_length: 200,
		})
		const list = Array.isArray(res) ? res : Array.isArray(res?.rows) ? res.rows : []
		saveWorkEntryNavSequence("cutting", list)
		navSequence.value = readWorkEntryNavSequence("cutting")
	} catch {
		navSequence.value = cached
	}
}

function goToEntry(target) {
	if (!target?.name || busy.value || initializing.value) return
	if (target.entry_type === "Cutting" && target.status === "Draft") {
		router.replace({ name: "cutting-work-entry-new", query: { draft: target.name } })
		return
	}
	router.replace({ name: "cutting-work-entry-doc", params: { entryId: target.name } })
}
const cutterDesignations = computed(() =>
	resolveAllowedDesignations(context.value?.allowed_designations, {
		departmentScope: "cutting",
		isCuttingDoc: true,
	}),
)
const dateChangedAfterFetch = computed(() => Boolean(appliedDate.value && appliedDate.value !== date.value))

const grouped = computed(() => groupCuttingRows(rows.value, rateMap.value))

const checkIssues = computed(() => {
	const base = []
	if (!appliedDate.value || dateChangedAfterFetch.value) {
		base.push("Fetch from YRP for the selected date first.")
	} else if (!rows.value.length) {
		base.push("No piece-rate cutting production on this date.")
	}
	const submitOnly = [
		...grouped.value.unlinkedCutters.map((c) => `Map cutter ${c} to an employee in SD YRP Cutter.`),
	]
	return { base, submitOnly }
})

const errorLines = computed(() => {
	const list = []
	if (showErrors.value) {
		list.push(...checkIssues.value.base)
		if (triedAction.value === "submit") list.push(...checkIssues.value.submitOnly)
	}
	list.push(...serverErrors.value)
	return list
})

const summaryStat = computed(() => {
	if (errorLines.value.length > 0) {
		const n = errorLines.value.length
		return { tone: "err", text: `${n} ${n === 1 ? "problem" : "problems"} to fix` }
	}
	const pendingCount = checkIssues.value.submitOnly.length
	if (!appliedDate.value) return { tone: "warn", text: "Fetch data to begin" }
	if (pendingCount > 0) {
		return { tone: "warn", text: `${pendingCount} ${pendingCount === 1 ? "issue" : "issues"} before submit` }
	}
	return { tone: "ok", text: "Ready to submit" }
})

const summaryTagSeverity = computed(() => {
	if (summaryStat.value.tone === "err") return "danger"
	if (summaryStat.value.tone === "warn") return "warn"
	return "success"
})

const saveStateClass = computed(() => {
	if (errorLines.value.length) return "we-save-state--err"
	if (!draftName.value || dirty.value) return "we-save-state--warn"
	return "we-save-state--ok"
})

const saveStateText = computed(() => {
	if (errorLines.value.length) return `Fix errors to ${triedAction.value}`
	if (!draftName.value) return "Not saved"
	if (dirty.value) return "Unsaved changes"
	return "Saved"
})

async function fetchProduction(targetDate = null) {
	const useDate = targetDate || date.value
	if (!useDate) return
	const seq = ++fetchSeq
	const reqLocation = cuttingLocation.value
	date.value = useDate
	fetching.value = true
	serverErrors.value = []
	showErrors.value = false
	try {
		const res = await fetchCuttingProduction(useDate, reqLocation)
		if (seq !== fetchSeq) return
		appliedDate.value = res?.date || useDate
		cuttingLocation.value = res?.location !== undefined ? normalizeCuttingLocation(res.location) : reqLocation
		rows.value = Array.isArray(res?.rows)
			? res.rows.map((r) => {
				const cutter = String(r.cutter || "").trim()
				const empId = String(r.employee || "").trim()
				const empName = cleanEmpName(r.employee_name || "", empId)
				return {
					operation: "Cutting",
					cutter,
					employee: empId,
					employee_name: empName,
					lot: r.lot || "",
					production_detail: r.production_detail || "",
					item: r.item || "",
					item_name: r.item_name || "",
					uom: r.uom || r.rate_info?.uom || "Pcs",
					uomExplicit: true,
					qty: toNumber(r.qty),
					laysheets: r.laysheets || [],
					rate_info: r.rate_info || null,
				}
			})
			: []
		dirty.value = true
	} catch (err) {
		if (seq === fetchSeq) {
			serverErrors.value = [err?.message || "Unable to fetch cutting production."]
		}
	} finally {
		if (seq === fetchSeq) fetching.value = false
	}
}

function onLocationChange() {
	dirty.value = true
	if (appliedDate.value && date.value) {
		fetchProduction(date.value)
	}
}

function onRowUomChange(rowIndex, nextUom) {
	if (rows.value[rowIndex]) {
		rows.value[rowIndex].uom = nextUom || "Pcs"
		rows.value[rowIndex].uomExplicit = true
		dirty.value = true
	}
}

const FOLDING_LOT_SAMPLE_ITEM = "Sample Item"

const cuttingNormalizedLots = computed(() => {
	const map = new Map()
	const rawLots = Array.isArray(cuttingGrnOptions.value?.lots) ? cuttingGrnOptions.value.lots : []
	for (const l of rawLots) {
		if (!l?.name) continue
		const isFolding = Boolean(l.is_folding_lot)
		const resolvedItem = l.item || (isFolding ? FOLDING_LOT_SAMPLE_ITEM : "")
		map.set(l.name, {
			name: l.name,
			item: resolvedItem,
			item_name: l.item_name || resolvedItem,
			production_detail: l.production_detail || "",
			work_orders: Array.isArray(l.work_orders) ? l.work_orders : [],
			is_folding_lot: isFolding,
		})
	}
	const rawCombos = Array.isArray(cuttingGrnOptions.value?.combinations) ? cuttingGrnOptions.value.combinations : []
	for (const c of rawCombos) {
		if (!c?.lot) continue
		const existing = map.get(c.lot)
		if (existing) {
			if (!existing.is_folding_lot && c.is_folding_lot) existing.is_folding_lot = Boolean(c.is_folding_lot)
			const fallbackItem = c.item || (existing.is_folding_lot ? FOLDING_LOT_SAMPLE_ITEM : "")
			if (!existing.item && fallbackItem) existing.item = fallbackItem
			if (!existing.item_name && (c.item_name || fallbackItem)) existing.item_name = c.item_name || fallbackItem
			if (!existing.production_detail && c.production_detail) existing.production_detail = c.production_detail
			continue
		}
		const isFolding = Boolean(c.is_folding_lot)
		const resolvedItem = c.item || (isFolding ? FOLDING_LOT_SAMPLE_ITEM : "")
		map.set(c.lot, {
			name: c.lot,
			item: resolvedItem,
			item_name: c.item_name || resolvedItem,
			production_detail: c.production_detail || "",
			work_orders: Array.isArray(c.work_orders) ? c.work_orders : [],
			is_folding_lot: isFolding,
		})
	}
	return [...map.values()]
})

const cuttingItemChoices = computed(() => {
	const map = new Map()
	const rawItems = Array.isArray(cuttingGrnOptions.value?.items) ? cuttingGrnOptions.value.items : []
	for (const it of rawItems) {
		if (!it?.name) continue
		map.set(it.name, {
			name: it.name,
			item_name: it.item_name || it.name,
			lots: new Set(Array.isArray(it.lots) ? it.lots.filter(Boolean) : []),
		})
	}
	for (const l of cuttingNormalizedLots.value) {
		if (!l.item) continue
		const existing = map.get(l.item)
		if (existing) {
			existing.lots.add(l.name)
			if ((!existing.item_name || existing.item_name === existing.name) && l.item_name) {
				existing.item_name = l.item_name
			}
		} else {
			map.set(l.item, {
				name: l.item,
				item_name: l.item_name || l.item,
				lots: new Set([l.name]),
			})
		}
	}
	return [...map.values()].map((entry) => {
		const lotsArr = [...entry.lots]
		const count = lotsArr.length
		const parts = []
		if (entry.item_name && entry.item_name !== entry.name) parts.push(entry.item_name)
		if (count) parts.push(`${count} ${count === 1 ? "lot" : "lots"}`)
		return {
			name: entry.name,
			item_name: entry.item_name,
			lots: lotsArr,
			label: entry.name,
			subLabel: parts.join(" · "),
		}
	})
})

const selectedAddItemMeta = computed(() => cuttingItemChoices.value.find((it) => it.name === addRowForm.value.item) || null)

const cuttingLotChoices = computed(() => {
	const allowedLotSet = selectedAddItemMeta.value?.lots?.length ? new Set(selectedAddItemMeta.value.lots) : null
	const list = []
	for (const l of cuttingNormalizedLots.value) {
		if (addRowForm.value.item) {
			const matchesItem = l.item === addRowForm.value.item || (allowedLotSet && allowedLotSet.has(l.name))
			if (!matchesItem) continue
		}
		const subParts = []
		if (l.is_folding_lot) subParts.push("Folding Lot")
		if (l.production_detail) subParts.push(l.production_detail)
		if (!addRowForm.value.item && l.item) subParts.push(l.item)
		list.push({
			...l,
			is_folding_lot: Boolean(l.is_folding_lot),
			label: l.name,
			subLabel: subParts.join(" · "),
		})
	}
	return list
})

const selectedAddLotMeta = computed(() => cuttingLotChoices.value.find((l) => l.name === addRowForm.value.lot) || null)

async function searchLots(query = "") {
	const q = String(query || "").trim().toLowerCase()
	return cuttingLotChoices.value
		.filter((l) => !q || l.name.toLowerCase().includes(q) || l.subLabel.toLowerCase().includes(q) || l.item.toLowerCase().includes(q))
		.map((l) => ({ name: l.name, label: l.name, description: l.subLabel }))
}

async function searchItems(query = "") {
	const q = String(query || "").trim().toLowerCase()
	return cuttingItemChoices.value
		.filter((it) => !q || it.name.toLowerCase().includes(q) || it.item_name.toLowerCase().includes(q) || it.subLabel.toLowerCase().includes(q))
		.map((it) => ({ name: it.name, label: it.name, description: it.subLabel }))
}

function onAddLotChange(val) {
	const nextLot = String(val || "").trim()
	addRowForm.value.lot = nextLot
	if (nextLot) {
		const lotMeta = cuttingNormalizedLots.value.find((l) => l.name === nextLot)
		const nextItem = lotMeta?.item || (lotMeta?.is_folding_lot ? FOLDING_LOT_SAMPLE_ITEM : "")
		if (nextItem) {
			if (!addRowForm.value.item) addRowItemAutoSetFromLot.value = true
			addRowForm.value.item = nextItem
			addRowItemResetVersion.value += 1
		}
	} else if (addRowItemAutoSetFromLot.value) {
		addRowForm.value.item = ""
		addRowItemResetVersion.value += 1
		addRowItemAutoSetFromLot.value = false
	}
}

function onAddLotModelUpdate(val) {
	const next = String(val || "").trim()
	if (next !== addRowForm.value.lot) onAddLotChange(next)
}

function onAddLotSelect(payload) {
	onAddLotChange(payload?.name || "")
}

function onAddLotClear() {
	onAddLotChange("")
}

function onAddItemChange(val) {
	const nextItem = String(val || "").trim()
	addRowForm.value.item = nextItem
	addRowItemAutoSetFromLot.value = false
	addRowLotResetVersion.value += 1
	if (!nextItem) return
	const matching = cuttingLotChoices.value
	if (matching.length === 1) {
		addRowForm.value.lot = matching[0].name
	}
}

function onAddItemModelUpdate(val) {
	const next = String(val || "").trim()
	if (next !== addRowForm.value.item) onAddItemChange(next)
}

function onAddItemSelect(payload) {
	onAddItemChange(payload?.name || "")
}

function onAddItemClear() {
	onAddItemChange("")
}

function openAddRowDialog() {
	addRowError.value = ""
	addRowItemAutoSetFromLot.value = false
	addRowForm.value = {
		cutter: cutterSelectOptions.value[0]?.value || "",
		lot: "",
		item: "",
		uom: "Pcs",
		qty: "",
	}
	addRowLotResetVersion.value += 1
	addRowItemResetVersion.value += 1
	addRowVisible.value = true
}

function confirmAddRow() {
	const selectedCutter = cutterSelectOptions.value.find((c) => c.value === addRowForm.value.cutter)
	const lot = String(addRowForm.value.lot || "").trim()
	const item = String(addRowForm.value.item || "").trim()
	const qty = round2(toNumber(addRowForm.value.qty))
	if (!selectedCutter) {
		addRowError.value = "Select a piece-rate cutter."
		return
	}
	if (!item) {
		addRowError.value = "Select an item."
		return
	}
	if (qty <= 0) {
		addRowError.value = "Enter a quantity greater than 0."
		return
	}
	if (!appliedDate.value && date.value) {
		appliedDate.value = date.value
	}
	rows.value.push({
		operation: "Cutting",
		cutter: selectedCutter.cutter,
		employee: selectedCutter.employee,
		employee_name: cleanEmpName(selectedCutter.employee_name || "", selectedCutter.employee),
		lot,
		production_detail: selectedAddLotMeta.value?.production_detail || "",
		item,
		item_name: selectedAddItemMeta.value?.item_name || selectedAddLotMeta.value?.item_name || item,
		uom: addRowForm.value.uom || "Pcs",
		uomExplicit: true,
		qty,
		laysheets: [],
		rate_info: null,
	})
	clearDeleteNoticeTimer()
	deletedRowNotice.value = ""
	undoDeletedRow.value = null
	dirty.value = true
	addRowVisible.value = false
}

function requestRemoveRow(rowIndex) {
	if (rowIndex < 0 || rowIndex >= rows.value.length || busy.value) return
	const target = rows.value[rowIndex]
	const label = [target?.item, target?.lot].filter(Boolean).join(" · ") || "this row"
	confirmState.value = {
		action: "remove-row",
		rowIndex,
		title: "Remove row?",
		message: `Remove ${label}?`,
		confirmLabel: "Remove",
		severity: "danger",
	}
	confirmVisible.value = true
}

function removeRow(rowIndex) {
	if (rowIndex < 0 || rowIndex >= rows.value.length) return
	const [removed] = rows.value.splice(rowIndex, 1)
	undoDeletedRow.value = { index: rowIndex, row: removed }
	deletedRowNotice.value = "Row removed."
	clearDeleteNoticeTimer()
	deleteNoticeTimer = setTimeout(() => {
		deleteNoticeTimer = null
		deletedRowNotice.value = ""
		undoDeletedRow.value = null
	}, 4000)
	dirty.value = true
}

function undoRemoveRow() {
	if (!undoDeletedRow.value) return
	const { index, row } = undoDeletedRow.value
	rows.value.splice(Math.min(index, rows.value.length), 0, row)
	clearDeleteNoticeTimer()
	undoDeletedRow.value = null
	deletedRowNotice.value = ""
	dirty.value = true
}

async function saveDraft() {
	if (busy.value) return
	serverErrors.value = []
	triedAction.value = "save"
	if (checkIssues.value.base.length > 0) {
		showErrors.value = true
		window.scrollTo({ top: 0, behavior: "smooth" })
		return
	}
	busy.value = true
	activeAction.value = "save"
	try {
		const payload = {
			entry_type: "Cutting",
			date: appliedDate.value || date.value,
			unit: unit.value || "Unit - 2",
			cutting_location: cuttingLocation.value || "All locations",
			advance: 0,
			details: grouped.value.rows.map((r) => ({
				operation: "Cutting",
				cutter: r.cutter,
				employee: r.employee || undefined,
				employee_name: r.employee_name || undefined,
				lot: r.lot,
				item: r.item,
				uom: r.uom || "Pcs",
				qty: toNumber(r.qty),
				excess_qty: 0,
				rate: r.rate ?? 0,
				amount: r.amount ?? 0,
			})),
		}
		const saved = await saveWorkEntry(payload, {
			name: draftName.value || null,
			submit: false,
			departmentScope: "cutting",
		})
		draftName.value = saved?.name || draftName.value
		draftModified.value = saved?.modified || ""
		dirty.value = false
		showErrors.value = false
		toast.add({
			severity: "success",
			summary: `Saved draft ${draftName.value}`,
			life: 3500,
		})
		if (draftName.value && route.query.draft !== draftName.value) {
			router.replace({ query: { draft: draftName.value } })
		}
	} catch (err) {
		serverErrors.value = [err?.message || "Unable to save cutting draft."]
		showErrors.value = true
	} finally {
		busy.value = false
		activeAction.value = ""
	}
}

function requestSubmit() {
	if (busy.value) return
	serverErrors.value = []
	triedAction.value = "submit"
	if (checkIssues.value.base.length > 0 || checkIssues.value.submitOnly.length > 0) {
		showErrors.value = true
		window.scrollTo({ top: 0, behavior: "smooth" })
		return
	}
	openConfirm("submit")
}

function openConfirm(action) {
	if (action === "delete") {
		confirmState.value = {
			action: "delete",
			title: `Delete ${draftName.value}?`,
			message: `Are you sure you want to delete ${draftName.value}?`,
			confirmLabel: "Delete",
			severity: "danger",
		}
	} else {
		const n = grouped.value.cutterCount
		confirmState.value = {
			action: "submit",
			title: `Submit cutting for ${formatDdmmyyyy(appliedDate.value)}?`,
			message: `Are you sure you want to submit ${n} ${n === 1 ? "employee entry" : "employee entries"} for ${formatDdmmyyyy(appliedDate.value)}?`,
			confirmLabel: "Submit",
			severity: "primary",
		}
	}
	confirmVisible.value = true
}

async function executeConfirm() {
	const action = confirmState.value.action
	if (!action || busy.value) return
	if (action === "remove-row") {
		const idx = confirmState.value.rowIndex
		confirmVisible.value = false
		removeRow(idx)
		return
	}
	busy.value = true
	activeAction.value = action
	serverErrors.value = []
	try {
		if (action === "delete") {
			const id = draftName.value
			await bulkDeleteWorkEntries([id], "cutting")
			confirmVisible.value = false
			router.push({ name: "cutting-work-entry", query: { flash: `Deleted draft ${id}.` } })
		} else {
			const values = {
				date: appliedDate.value,
				unit: unit.value || "Unit - 2",
				cutting_location: cuttingLocation.value || "All locations",
				rows: grouped.value.rows.map((r) => ({
					cutter: r.cutter,
					employee: r.employee,
					employee_name: r.employee_name,
					lot: r.lot,
					item: r.item,
					uom: r.uom || "Pcs",
					qty: round2(toNumber(r.qty)),
				})),
			}
			const res = await submitCuttingBatch(values, draftName.value || null)
			confirmVisible.value = false
			const created = Array.isArray(res?.created) ? res.created : []
			const count = res?.count ?? created.length
			const names = created
				.map((e) => (typeof e === "string" ? e : `${e.name}${e.employee_name ? ` ${e.employee_name}` : ""}`))
				.join(", ")
			const msg = `Created ${count} ${count === 1 ? "entry" : "entries"} for ${formatDdmmyyyy(appliedDate.value)}${names ? `: ${names}` : ""}`
			router.push({ name: "cutting-work-entry", query: { flash: msg } })
		}
	} catch (err) {
		confirmVisible.value = false
		serverErrors.value = [err?.message || `Unable to ${action} cutting batch.`]
		showErrors.value = true
		window.scrollTo({ top: 0, behavior: "smooth" })
	} finally {
		busy.value = false
		activeAction.value = ""
	}
}

async function init() {
	const seq = ++initSeq
	fetchSeq++
	fetching.value = false
	confirmVisible.value = false
	initializing.value = true
	initError.value = ""
	try {
		const draftId = route.query.draft ? String(route.query.draft) : ""
		const [ctx, ratesRes, doc, cuttersRes, grnRes] = await Promise.all([
			getWorkEntryContext("cutting"),
			getRateMap("cutting").catch(() => ({ map: {} })),
			draftId ? getWorkEntry(draftId, "cutting") : Promise.resolve(null),
			listPieceRateCutters().catch(() => []),
			getGrnOptions({ entryType: "Cutting", departmentScope: "cutting" }).catch(() => ({
				lots: [],
				items: [],
				combinations: [],
			})),
		])
		if (seq !== initSeq) return
		context.value = ctx || {}
		rateMap.value = ratesRes?.by_key || ratesRes?.map || {}
		pieceRateCutters.value = Array.isArray(cuttersRes) ? cuttersRes : []
		cuttingGrnOptions.value = grnRes || { lots: [], items: [], combinations: [] }
		unit.value = ctx?.default_unit || "Unit - 2"

		if (draftId) {
			if (doc) {
				draftName.value = doc.name
				draftModified.value = doc.modified || ""
				date.value = doc.date || todayIso()
				unit.value = doc.unit || unit.value
				cuttingLocation.value = doc.cutting_location
					? normalizeCuttingLocation(doc.cutting_location)
					: DEFAULT_CUTTING_LOCATION
				appliedDate.value = doc.date || ""
				const details = doc.work_details || doc.details || []
				rows.value = details.map((d) => {
					const empId = String(d.employee || "").trim()
					return {
						operation: "Cutting",
						cutter: d.cutter || d.employee_name || d.employee || "",
						employee: empId,
						employee_name: cleanEmpName(d.employee_name || "", empId),
						lot: d.lot || "",
						production_detail: d.production_detail || "",
						item: d.item || "",
						item_name: d.item_name || "",
						uom: d.uom || "Pcs",
						uomExplicit: true,
						qty: toNumber(d.qty),
					}
				})
				ensureNavSequence(doc.name)
			} else {
				draftName.value = ""
				draftModified.value = ""
			}
		} else {
			draftName.value = ""
			draftModified.value = ""
			cuttingLocation.value = DEFAULT_CUTTING_LOCATION
			appliedDate.value = ""
			rows.value = []
			navSequence.value = []
		}
	} catch (err) {
		if (seq === initSeq) {
			initError.value = err?.message || "Unable to load Cutting editor."
		}
	} finally {
		if (seq === initSeq) initializing.value = false
	}
}

watch(
	() => route.query.draft,
	(nextDraft, prevDraft) => {
		if (nextDraft !== prevDraft && (initError.value || String(nextDraft || "") !== draftName.value)) init()
	},
)

onMounted(() => {
	init()
})

onBeforeUnmount(() => {
	initSeq++
	fetchSeq++
	clearDeleteNoticeTimer()
})
</script>

<style scoped>
.we-editor-shell {
	display: flex;
	width: 100%;
	min-height: calc(100dvh - var(--erp-shell-header-height) - 78px);
	flex-direction: column;
	gap: var(--erp-space-3);
}

.we-editor-header > .we-editor-leading {
	display: flex;
	min-width: 0;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.we-editor-identity {
	display: grid;
	min-width: 0;
	gap: 2px;
}

.we-editor-identity > span {
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-min);
	font-weight: var(--erp-font-weight-semibold);
	letter-spacing: .06em;
	text-transform: uppercase;
}

.we-save-state {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
	font-weight: 500;
	white-space: nowrap;
}

.we-editor-body {
	display: grid;
	gap: var(--erp-space-3);
	min-width: 0;
}

.we-error-list {
	display: grid;
	gap: 4px;
}

.we-error-list ul {
	margin: 2px 0 0;
	padding-left: 18px;
	font-size: var(--erp-font-size-caption);
}

/* 2-column top grid */
.we-editor-grid {
	display: grid;
	grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr);
	gap: var(--erp-space-3);
	min-width: 0;
}

.we-panel {
	padding: var(--erp-space-4);
	min-width: 0;
	box-shadow: var(--erp-shadow-xs);
}

.we-panel__header {
	margin-bottom: var(--erp-space-3);
}

.we-cut-form-grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
	gap: var(--erp-space-3);
	align-items: end;
}

.we-form-field {
	display: grid;
	gap: 6px;
	min-width: 0;
}

.we-ro-value {
	display: flex;
	align-items: center;
	min-height: var(--erp-control-height);
	padding: 0 11px;
	border: 1px solid var(--erp-border);
	border-radius: var(--erp-control-radius);
	background: var(--erp-surface-muted);
	color: var(--erp-text);
	font-size: var(--erp-font-size-table);
}

.we-cut-fetch {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.we-fetch-hint {
	color: var(--erp-attention-text);
	font-size: var(--erp-font-size-caption);
	font-weight: 600;
}

/* Summary card */
.we-summary-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}

.we-summary-tile {
	display: flex;
	flex-direction: column;
	gap: 2px;
	padding: 8px 10px;
	background: var(--erp-surface-soft);
	border: 1px solid var(--erp-border-subtle);
	border-radius: var(--erp-control-radius);
}

.we-summary-tile__label {
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
}

.we-summary-tile__val {
	color: var(--erp-text);
	font-size: var(--erp-font-size-section);
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.we-summary-tile--total {
	grid-column: 1 / -1;
	background: linear-gradient(180deg, var(--erp-surface), var(--erp-accent-soft));
	border-color: var(--erp-accent-border);
}

.we-summary-tile__val--big {
	font-size: var(--erp-font-size-hero);
}

.we-summary-status {
	grid-column: 1 / -1;
	padding-top: 2px;
}

/* Cutting Rows Card */
.we-rows-card {
	min-width: 0;
	overflow: hidden;
	box-shadow: var(--erp-shadow-xs);
}

.we-editor-body > .we-activity-card {
	margin-top: 0;
	min-width: 0;
	box-shadow: var(--erp-shadow-xs);
}

.we-rows-card__header {
	padding: var(--erp-space-3) var(--erp-space-4);
	border-bottom: 1px solid var(--erp-border-subtle);
	flex-wrap: wrap;
}

.we-src-note {
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
}

.we-empty-wrap {
	padding: var(--erp-space-4);
}

.we-table-wrap {
	overflow-x: auto;
	-webkit-overflow-scrolling: touch;
}

.we-table {
	width: 100%;
	border-collapse: collapse;
	font-size: var(--erp-font-size-table);
}

.we-table th {
	padding: 7px 10px;
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-min);
	font-weight: 600;
	letter-spacing: .05em;
	text-transform: uppercase;
	text-align: left;
	white-space: nowrap;
	background: var(--erp-surface-muted);
	border-bottom: 1px solid var(--erp-border);
}

.we-table th:first-child,
.we-table td:first-child {
	padding-left: var(--erp-space-3);
}

.we-table th.we-r,
.we-table td.we-r {
	text-align: right;
}

.we-table td {
	height: 36px;
	padding: 5px 10px;
	color: var(--erp-text-secondary);
	line-height: 1.25;
	border-bottom: 1px solid var(--erp-border-subtle);
	vertical-align: middle;
	white-space: nowrap;
}

.we-table tfoot td {
	height: 36px;
	padding: 6px 10px;
	background: var(--erp-surface-soft);
	color: var(--erp-text);
	font-weight: 600;
	border-top: 1px solid var(--erp-border);
	border-bottom: 0;
}

.we-subtotal-row td {
	height: 32px;
	padding: 4px 10px;
	background: var(--erp-surface-soft);
	color: var(--erp-text-secondary);
	font-size: var(--erp-font-size-caption);
	font-weight: 600;
	border-bottom: 1px solid var(--erp-border);
}

.we-num { font-variant-numeric: tabular-nums; }
.we-emp-name {
	color: var(--erp-text);
	font-size: var(--erp-font-size-table);
	font-weight: 500;
	line-height: 1.25;
}
.we-emp-id {
	color: var(--erp-accent-ink);
	font-family: var(--erp-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
	font-size: var(--erp-font-size-caption);
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}
.we-lot-link { color: var(--erp-accent-ink); font-weight: 500; }
.we-item-cell { color: var(--erp-text); font-weight: 500; }
.we-cell-bold { color: var(--erp-text); font-weight: 600; }
.we-cell-cap { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); margin-top: 2px; }
.we-dash { color: var(--erp-text-subtle); }

.we-cutter-inline {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	line-height: 1.25;
}

.we-cutter-tag {
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
}

.we-cutter-unlinked {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.we-table td :deep(.p-button-sm:not(.p-button-icon-only)) {
	min-height: 24px;
	height: 24px;
	padding: 0 8px;
	font-size: var(--erp-font-size-min);
}

.we-uom-select {
	width: 96px;
}

.we-rate-inline {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
	gap: 6px;
	flex-wrap: wrap;
}

.we-rows-card__header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
}

.we-rows-card__title-group {
	display: flex;
	align-items: baseline;
	gap: 10px;
	flex-wrap: wrap;
}

.we-col-act {
	width: 44px;
	text-align: center;
}

.we-undo-banner {
	margin: 10px 14px 0;
}

.we-undo-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	width: 100%;
}

.we-add-row-form {
	display: grid;
	gap: 12px;
}

.we-add-row-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;
}

@media (max-width: 1080px) {
	.we-editor-grid {
		grid-template-columns: 1fr;
	}
}

@media (max-width: 900px) {
	.we-cut-form-grid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

@media (max-width: 640px) {
	.we-editor-shell {
		padding-bottom: 112px;
	}

	.we-editor-identity > span {
		display: none;
	}

	.we-editor-actions {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: var(--erp-layer-sticky);
		justify-content: stretch;
		padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
		background: color-mix(in srgb, var(--erp-surface) 96%, transparent);
		backdrop-filter: blur(8px);
		border-top: 1px solid var(--erp-border);
		box-shadow: 0 -4px 14px rgb(16 32 28 / 8%);
	}

	.we-editor-actions :deep(.p-button) {
		flex: 1 1 auto;
		min-height: 42px;
	}

	.we-cut-form-grid {
		grid-template-columns: 1fr;
	}
}
</style>
