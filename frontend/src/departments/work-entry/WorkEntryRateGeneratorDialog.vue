<template>
	<Dialog
		:visible="visible"
		modal
		class="erp-dialog--lg we-rate-gen-dialog"
		:style="{ width: 'min(1040px, 95vw)' }"
		:closable="!applying"
		:dismissable-mask="false"
		@update:visible="onUpdateVisible"
	>
		<template #header>
			<div class="we-gen-head">
				<h3>{{ dialogTitle }}</h3>
				<span class="we-gen-head__sub">
					Fetch submitted {{ isCuttingScope ? "Cutting" : "Finishing / Ironing" }} Work Entries, enter or update item rates, and sync submitted records.
				</span>
			</div>
		</template>

		<div class="we-gen-body">
			<Message v-if="errorMessage" severity="error" :closable="false">{{ errorMessage }}</Message>
			<Message v-if="successMessage" severity="success" :closable="false">{{ successMessage }}</Message>

			<!-- FETCH BAR -->
			<section class="we-gen-bar">
				<div class="we-gen-field">
					<label for="we-gen-from">From Date</label>
					<DateField
						input-id="we-gen-from"
						v-model="fromDate"
						placeholder="DD-MM-YYYY"
						:disabled="fetching || applying"
					/>
				</div>
				<div class="we-gen-field">
					<label for="we-gen-to">To Date</label>
					<DateField
						input-id="we-gen-to"
						v-model="toDate"
						placeholder="DD-MM-YYYY"
						:disabled="fetching || applying"
					/>
				</div>
				<div v-if="isCuttingScope" class="we-gen-field">
					<label for="we-gen-loc">Location</label>
					<Select
						input-id="we-gen-loc"
						v-model="location"
						:options="CUTTING_LOCATION_OPTIONS"
						option-label="label"
						option-value="value"
						fluid
						:disabled="fetching || applying"
					/>
				</div>
				<div class="we-gen-field we-gen-field--btn">
					<Button
						label="Fetch"
						icon="pi pi-download"
						:loading="fetching"
						:disabled="!canFetch || applying"
						@click="fetchRows"
					/>
				</div>
			</section>

			<!-- QUICK FILL BAR -->
			<section class="we-gen-fill-bar">
				<div class="we-gen-fill-group">
					<div class="we-gen-field we-gen-field--item">
						<label for="we-gen-fill-item">Item</label>
						<LinkField
							input-id="we-gen-fill-item"
							:model-value="fillItem"
							:reset-version="fillItemResetVersion"
							doctype="Item"
							:search-handler="searchFillItems"
							:show-open-button="false"
							:allow-create="false"
							:show-validation-message="false"
							:disabled="applying"
							placeholder="Search item…"
							show-clear
							@update:model-value="onFillItemChange"
							@select="(opt) => onFillItemChange(opt?.name || '')"
							@clear="() => onFillItemChange('')"
						/>
					</div>

					<div v-if="!isCuttingScope" class="we-gen-field we-gen-field--sm">
						<label for="we-gen-fill-op">Operation</label>
						<Select
							input-id="we-gen-fill-op"
							v-model="fillOperation"
							:options="fillOperationOptions"
							placeholder="Operation"
							fluid
							:disabled="applying"
							@update:model-value="syncFillUom"
						/>
					</div>

					<div class="we-gen-field we-gen-field--xs">
						<label for="we-gen-fill-uom">UOM</label>
						<Select
							input-id="we-gen-fill-uom"
							v-model="fillUom"
							:options="fillUomOptions"
							fluid
							:disabled="applying"
							@update:model-value="syncFillRate"
						/>
					</div>

					<div class="we-gen-field we-gen-field--rate">
						<label for="we-gen-fill-rate">Rate (₹)</label>
						<InputText
							id="we-gen-fill-rate"
							v-model="fillRate"
							inputmode="decimal"
							placeholder="0.00"
							class="we-gen-num-input"
							fluid
							:disabled="applying"
							@keyup.enter="applyQuickFill"
						/>
					</div>

					<div class="we-gen-field we-gen-field--btn">
						<Button
							label="Fill"
							icon="pi pi-check-square"
							severity="secondary"
							outlined
							:disabled="!canFill || applying"
							@click="applyQuickFill"
						/>
					</div>
				</div>
			</section>

			<!-- EMPTY / INITIAL STATE -->
			<div v-if="!fetched && !fetching" class="we-gen-empty">
				Select {{ isCuttingScope ? "dates and location" : "dates" }} and click <strong>Fetch</strong> to load submitted Work Entries.
			</div>
			<div v-else-if="fetched && !fetching && totalRowCount === 0" class="we-gen-empty">
				No submitted {{ isCuttingScope ? "Cutting" : "Finishing / Ironing" }} Work Entries found for the selected filter.
			</div>

			<!-- TWO COLLAPSIBLE SECTIONS -->
			<div v-else-if="fetched" class="we-gen-sections">
				<!-- SECTION 1: WITHOUT ITEM RATE (TOP) -->
				<section class="we-gen-section">
					<button
						type="button"
						class="we-gen-section__head"
						:aria-expanded="openWithout"
						@click="openWithout = !openWithout"
					>
						<span class="we-gen-section__left">
							<i class="pi" :class="openWithout ? 'pi-chevron-down' : 'pi-chevron-right'" aria-hidden="true" />
							<strong>Without Item Rate</strong>
							<span class="we-gen-badge we-gen-badge--warn">{{ withoutRows.length }}</span>
						</span>
						<span class="we-gen-section__toggle">{{ openWithout ? "Close" : "Open" }}</span>
					</button>

					<div v-if="openWithout" class="we-gen-table-wrap">
						<table v-if="withoutRows.length" class="we-gen-table">
							<thead>
								<tr>
									<th>Employee</th>
									<th>Lot</th>
									<th>Item</th>
									<th class="we-gen-num">Qty</th>
									<th class="we-gen-num">Rate (₹)</th>
									<th class="we-gen-num">Total Salary</th>
								</tr>
							</thead>
							<tbody>
								<template v-for="group in withoutGroups" :key="group.key">
									<tr v-for="(row, rIdx) in group.rows" :key="row.detail_name" :class="{ 'we-gen-row--changed': row.dirty }">
										<td>
											<div v-if="rIdx === 0" class="we-gen-emp">
												<strong>{{ group.employee_name }}</strong>
												<span v-if="group.employee">{{ group.employee }}</span>
											</div>
										</td>
										<td><span class="we-gen-lot">{{ row.lot || "—" }}</span></td>
										<td>
											<div class="we-gen-item">
												<strong>{{ row.item_name || row.item }}</strong>
												<span v-if="rowMetaText(row)">{{ rowMetaText(row) }}</span>
											</div>
										</td>
										<td class="we-gen-num we-gen-qty-cell" :title="rowQtyTitle(row)">
											<strong>{{ rowQtyText(row) }}</strong>
										</td>
										<td class="we-gen-num we-gen-rate-cell">
											<div class="we-gen-rate-edit">
												<InputText
													:model-value="row.draftRate"
													inputmode="decimal"
													placeholder="0.00"
													class="we-gen-num-input we-gen-rate-input"
													:disabled="applying"
													@update:model-value="(val) => onRowRateInput(row, val)"
													@blur="commitRowRate(row)"
													@keyup.enter="commitRowRate(row, $event)"
													@keydown="onRowRateKeydown(row, $event)"
												/>
											</div>
										</td>
										<td class="we-gen-num we-gen-sal-cell">
											<strong>{{ computeRowSalary(row) > 0 ? formatCurrency(computeRowSalary(row)) : "—" }}</strong>
										</td>
									</tr>
									<tr class="we-gen-subtotal-row">
										<td colspan="5" class="we-gen-subtotal-label">Subtotal</td>
										<td class="we-gen-num we-gen-subtotal-val">{{ group.subtotal > 0 ? formatCurrency(group.subtotal) : "—" }}</td>
									</tr>
								</template>
							</tbody>
						</table>
						<div v-else class="we-gen-section__empty">
							No rows without item rate.
						</div>
					</div>
				</section>

				<!-- SECTION 2: WITH ITEM RATE (BOTTOM) -->
				<section class="we-gen-section">
					<button
						type="button"
						class="we-gen-section__head"
						:aria-expanded="openWith"
						@click="openWith = !openWith"
					>
						<span class="we-gen-section__left">
							<i class="pi" :class="openWith ? 'pi-chevron-down' : 'pi-chevron-right'" aria-hidden="true" />
							<strong>With Item Rate</strong>
							<span class="we-gen-badge we-gen-badge--ok">{{ withRows.length }}</span>
						</span>
						<span class="we-gen-section__toggle">{{ openWith ? "Close" : "Open" }}</span>
					</button>

					<div v-if="openWith" class="we-gen-table-wrap">
						<table v-if="withRows.length" class="we-gen-table">
							<thead>
								<tr>
									<th>Employee</th>
									<th>Lot</th>
									<th>Item</th>
									<th class="we-gen-num">Qty</th>
									<th class="we-gen-num">Rate (₹)</th>
									<th class="we-gen-num">Amount</th>
								</tr>
							</thead>
							<tbody>
								<template v-for="group in withGroups" :key="group.key">
									<tr v-for="(row, rIdx) in group.rows" :key="row.detail_name" :class="{ 'we-gen-row--changed': row.dirty }">
										<td>
											<div v-if="rIdx === 0" class="we-gen-emp">
												<strong>{{ group.employee_name }}</strong>
												<span v-if="group.employee">{{ group.employee }}</span>
											</div>
										</td>
										<td><span class="we-gen-lot">{{ row.lot || "—" }}</span></td>
										<td>
											<div class="we-gen-item">
												<strong>{{ row.item_name || row.item }}</strong>
												<span v-if="rowMetaText(row)">{{ rowMetaText(row) }}</span>
											</div>
										</td>
										<td class="we-gen-num we-gen-qty-cell" :title="rowQtyTitle(row)">
											<strong>{{ rowQtyText(row) }}</strong>
										</td>
										<td class="we-gen-num">
											<span class="we-gen-rate-ro">
												{{ Number(effectiveRowRate(row)).toFixed(2) }}
												<small class="we-gen-uom-tag">{{ row.draftUom }}</small>
											</span>
										</td>
										<td class="we-gen-num we-gen-sal-cell">
											<strong>{{ formatCurrency(computeRowSalary(row)) }}</strong>
										</td>
									</tr>
									<tr class="we-gen-subtotal-row">
										<td colspan="5" class="we-gen-subtotal-label">Subtotal</td>
										<td class="we-gen-num we-gen-subtotal-val">{{ formatCurrency(group.subtotal) }}</td>
									</tr>
								</template>
							</tbody>
						</table>
						<div v-else class="we-gen-section__empty">
							No rows with item rate.
						</div>
					</div>
				</section>
			</div>
		</div>

		<template #footer>
			<div class="we-gen-footer">
				<span class="we-gen-footer__summary">
					<template v-if="pendingUpdates.count > 0">
						<template v-if="pendingUpdates.rows > 0">
							<strong>{{ pendingUpdates.rows }}</strong> {{ pendingUpdates.rows === 1 ? "row" : "rows" }}
							·
						</template>
						<strong>{{ pendingUpdates.count }}</strong> item {{ pendingUpdates.count === 1 ? "rate" : "rates" }} ready to update
					</template>
					<template v-else-if="fetched">
						Enter rates or use Fill to update submitted records
					</template>
				</span>
				<div class="we-gen-footer__actions">
					<Button label="Close" severity="secondary" text :disabled="applying" @click="onUpdateVisible(false)" />
					<Button
						label="Update Rates"
						icon="pi pi-check"
						:loading="applying"
						:disabled="applying || pendingUpdates.count === 0"
						@click="submitUpdates"
					/>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import InputText from "primevue/inputtext"
import Message from "primevue/message"
import Select from "primevue/select"
import { computed, ref, watch } from "vue"

import DateField from "../../components/common/DateField.vue"
import LinkField from "../../components/common/LinkField.vue"
import { applyGeneratedRates, fetchWorkEntryRateRows, getRateMap, searchLocalLink } from "./workEntryApi.js"
import {
	CUTTING_UOM_OPTIONS,
	MANUAL_OPERATIONS,
	UOM_OPTIONS,
	formatCurrency,
	formatDdmmyyyy,
	formatQty,
	round2,
	toNumber,
	todayIso,
} from "./workEntryUtils.js"

const ALL_CUTTING_LOCATIONS = "__all__"

const CUTTING_LOCATION_OPTIONS = [
	{ label: "All locations", value: ALL_CUTTING_LOCATIONS },
	{ label: "Manual Cutting", value: "Manual Cutting" },
	{ label: "Machine Cutting", value: "Machine Cutting" },
]

const props = defineProps({
	visible: { type: Boolean, default: false },
	departmentScope: { type: String, default: "cutting" },
	context: { type: Object, default: () => ({}) },
})

const emit = defineEmits(["update:visible", "applied"])

const isCuttingScope = computed(() => props.departmentScope === "cutting")
const dialogTitle = computed(() => (isCuttingScope.value ? "Generate Cutting Rate" : "Generate Ironing Rate"))

function daysAgoIso(days = 7) {
	const d = new Date()
	d.setDate(d.getDate() - days)
	const y = d.getFullYear()
	const m = String(d.getMonth() + 1).padStart(2, "0")
	const day = String(d.getDate()).padStart(2, "0")
	return `${y}-${m}-${day}`
}

const fromDate = ref(daysAgoIso(7))
const toDate = ref(todayIso())
const location = ref(ALL_CUTTING_LOCATIONS)

function resolvedLocation() {
	if (!isCuttingScope.value) return ""
	return location.value === ALL_CUTTING_LOCATIONS ? "" : (location.value || "")
}

const fetching = ref(false)
const applying = ref(false)
const fetched = ref(false)
const errorMessage = ref("")
const successMessage = ref("")

const withoutRows = ref([])
const withRows = ref([])
const fetchedItems = ref([])
const fetchedOperations = ref([])
const rateMap = ref({})
const manualRateUpdates = ref([])
const fillItemResetVersion = ref(0)

const openWithout = ref(true)
const openWith = ref(false)

const fillItem = ref("")
const fillOperation = ref("")
const fillUom = ref("Pcs")
const fillRate = ref("")

const totalRowCount = computed(() => withoutRows.value.length + withRows.value.length)
const canFetch = computed(() => Boolean(fromDate.value && toDate.value && fromDate.value <= toDate.value))

async function searchFillItems(query = "") {
	const q = String(query || "").trim().toLowerCase()
	const withoutSet = new Set(withoutRows.value.map((r) => r.item).filter(Boolean))
	const results = []
	const seen = new Set()

	const sortedFetched = [...fetchedItems.value].sort((a, b) => {
		const aUnrated = withoutSet.has(a.item) ? 0 : 1
		const bUnrated = withoutSet.has(b.item) ? 0 : 1
		if (aUnrated !== bUnrated) return aUnrated - bUnrated
		return String(a.item_name || a.item || "").localeCompare(String(b.item_name || b.item || ""))
	})
	for (const entry of sortedFetched) {
		const code = String(entry?.item || "").trim()
		if (!code || seen.has(code)) continue
		const name = String(entry?.item_name || code).trim()
		if (q && !code.toLowerCase().includes(q) && !name.toLowerCase().includes(q)) continue
		seen.add(code)
		results.push({
			name: code,
			label: name && name !== code ? `${name} (${code})` : code,
			description: withoutSet.has(code) ? "Without item rate" : "With item rate",
		})
	}

	try {
		const hits = await searchLocalLink("Item", query, 25)
		for (const hit of hits || []) {
			const code = String(hit?.name || "").trim()
			if (!code || seen.has(code)) continue
			seen.add(code)
			const label = hit?.label && hit.label !== code ? `${hit.label} (${code})` : code
			results.push({
				name: code,
				label,
				description: hit?.description || "",
			})
		}
	} catch {
		// Fall back to fetched work-entry items if Item search fails.
	}

	return results
}

const fillOperationOptions = computed(() => {
	if (isCuttingScope.value) return ["Cutting"]
	const base = props.context?.allowed_operations?.length
		? props.context.allowed_operations
		: MANUAL_OPERATIONS
	const merged = [...base]
	for (const op of fetchedOperations.value || []) {
		if (op && !merged.includes(op)) merged.push(op)
	}
	return merged
})

const fillUomOptions = computed(() =>
	isCuttingScope.value ? [...CUTTING_UOM_OPTIONS] : [...UOM_OPTIONS],
)

function defaultUomForItemOp(item, op) {
	for (const list of [withoutRows.value, withRows.value]) {
		for (const row of list) {
			if (item && row.item !== item) continue
			if (op && row.operation !== op) continue
			const u = String(row.draftUom || row.uom || "Pcs").trim()
			if (u && fillUomOptions.value.includes(u)) return u
		}
	}
	const selectedMeta = fetchedItems.value.find((i) => i.item === item)
	const metaUom = selectedMeta?.uoms?.find((u) => fillUomOptions.value.includes(u))
	return metaUom || fillUomOptions.value[0] || "Pcs"
}

function findExistingRateFor(item, op, uom) {
	if (!item || !op || !uom) return null
	const matchedStaged = manualRateUpdates.value.find(
		(u) => u.item === item && u.operation === op && u.uom === uom && toNumber(u.rate) > 0,
	)
	if (matchedStaged) return round2(toNumber(matchedStaged.rate))
	const matchedWith = withRows.value.find(
		(r) => r.item === item && r.operation === op && (r.draftUom || r.uom || "Pcs") === uom && toNumber(r.rate) > 0,
	)
	if (matchedWith) return round2(toNumber(matchedWith.rate))
	const matchedApproved = [...withoutRows.value, ...withRows.value].find(
		(r) => r.item === item && r.operation === op && (r.draftUom || r.uom || "Pcs") === uom && toNumber(r.approved_rate) > 0,
	)
	if (matchedApproved) return round2(toNumber(matchedApproved.approved_rate))
	const mapRec = rateMap.value?.[`${item}||${op}||${uom}`]
	if (mapRec && mapRec.status === "Approved" && toNumber(mapRec.rate) > 0) {
		return round2(toNumber(mapRec.rate))
	}
	return null
}

function syncFillRate() {
	const op = isCuttingScope.value ? "Cutting" : fillOperation.value
	const existing = findExistingRateFor(fillItem.value, op, fillUom.value || "Pcs")
	fillRate.value = existing !== null ? Number(existing).toFixed(2) : ""
}

const canFill = computed(() => {
	const r = toNumber(fillRate.value)
	const op = isCuttingScope.value ? "Cutting" : fillOperation.value
	return Boolean(fillItem.value && op && fillUom.value && r > 0)
})

function effectiveRowRate(row) {
	const parsed = toNumber(row.appliedRate)
	return parsed > 0 ? parsed : 0
}

function rowFactor(row) {
	const uom = String(row.draftUom || row.uom || "Pcs").trim() || "Pcs"
	const isCut = isCuttingScope.value || row.operation === "Cutting"
	if (isCut) return uom === "Dozen" ? 1 / 12 : 1
	if (uom === "Dozen") return 12
	if (uom === "Set") return Math.max(Number(row.set_part_count) || 1, 1)
	return 1
}

function computeRowSalary(row) {
	const rate = effectiveRowRate(row)
	if (rate <= 0) return 0
	return round2(toNumber(row.qty) * rowFactor(row) * rate)
}

function groupRowsByEmployee(rows) {
	const map = new Map()
	for (const row of rows || []) {
		const empId = String(row.employee || "").trim()
		const empName = String(row.employee_name || empId || "—").trim()
		const key = empId || empName
		let group = map.get(key)
		if (!group) {
			group = {
				key,
				employee: empId,
				employee_name: empName,
				rows: [],
				subtotal: 0,
			}
			map.set(key, group)
		}
		group.rows.push(row)
	}
	const groups = [...map.values()]
	groups.sort((a, b) => {
		const nameCmp = a.employee_name.localeCompare(b.employee_name, undefined, { sensitivity: "base" })
		if (nameCmp !== 0) return nameCmp
		return a.employee.localeCompare(b.employee)
	})
	for (const g of groups) {
		g.rows.sort((a, b) => {
			const dateCmp = String(a.date || "").localeCompare(String(b.date || ""))
			if (dateCmp !== 0) return dateCmp
			const lotCmp = String(a.lot || "").localeCompare(String(b.lot || ""))
			if (lotCmp !== 0) return lotCmp
			return String(a.item || "").localeCompare(String(b.item || ""))
		})
		g.subtotal = round2(g.rows.reduce((sum, r) => sum + computeRowSalary(r), 0))
	}
	return groups
}

const withoutGroups = computed(() => groupRowsByEmployee(withoutRows.value))
const withGroups = computed(() => groupRowsByEmployee(withRows.value))

function rowQtyText(row) {
	const uom = String(row.draftUom || row.uom || "Pcs").trim() || "Pcs"
	const qty = toNumber(row.qty)
	const isCut = isCuttingScope.value || row.operation === "Cutting"
	if (isCut && uom === "Dozen") {
		return `${formatQty(round2(qty / 12))} Dozen`
	}
	return `${formatQty(qty)} ${uom}`
}

function rowQtyTitle(row) {
	const uom = String(row.draftUom || row.uom || "Pcs").trim() || "Pcs"
	const isCut = isCuttingScope.value || row.operation === "Cutting"
	if (isCut && uom === "Dozen") {
		return `${formatQty(row.qty)} Pcs = ${formatQty(round2(toNumber(row.qty) / 12))} Dozen`
	}
	return undefined
}

function rowMetaText(row) {
	const parts = []
	if (!isCuttingScope.value && row.operation) parts.push(row.operation)
	if (row.date) parts.push(formatDdmmyyyy(row.date))
	return parts.join(" · ")
}

function hydrateRow(raw) {
	const initialRate = toNumber(raw.rate)
	return {
		...raw,
		draftRate: initialRate > 0 ? String(initialRate) : "",
		appliedRate: initialRate > 0 ? initialRate : 0,
		draftUom: raw.uom || "Pcs",
		dirty: false,
	}
}

function onRowRateInput(row, val) {
	row.draftRate = val
	errorMessage.value = ""
	successMessage.value = ""
}

function commitRowRate(row, event = null) {
	const num = round2(toNumber(row.draftRate))
	if (num > 0) {
		row.appliedRate = num
		row.draftRate = String(num)
		row.dirty = num !== toNumber(row.rate) || row.draftUom !== (row.uom || "Pcs")
	} else {
		row.appliedRate = 0
		row.draftRate = ""
		row.dirty = false
	}
	if (event?.target?.blur) event.target.blur()
}

function onRowRateKeydown(row, event) {
	if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
	event.preventDefault()
	commitRowRate(row)
	const table = event.target?.closest?.("table")
	if (!table) return
	const inputs = Array.from(table.querySelectorAll("input.we-gen-rate-input:not(:disabled)"))
	const idx = inputs.indexOf(event.target)
	if (idx === -1) return
	const nextIdx = event.key === "ArrowDown" ? idx + 1 : idx - 1
	const target = inputs[nextIdx]
	if (target) {
		target.focus()
		target.select?.()
	}
}

function syncFillUom() {
	const op = isCuttingScope.value ? "Cutting" : fillOperation.value
	fillUom.value = defaultUomForItemOp(fillItem.value, op)
	syncFillRate()
}

function onFillItemChange(val) {
	const nextItem = String(val || "").trim()
	fillItem.value = nextItem
	if (!isCuttingScope.value) {
		const unratedMatch = withoutRows.value.find((r) => r.item === nextItem && r.operation)
		const ratedMatch = withRows.value.find((r) => r.item === nextItem && r.operation)
		const meta = fetchedItems.value.find((i) => i.item === nextItem)
		fillOperation.value = unratedMatch?.operation || ratedMatch?.operation || meta?.operations?.[0] || fillOperationOptions.value[0] || ""
	} else {
		fillOperation.value = "Cutting"
	}
	syncFillUom()
}

function applyQuickFill() {
	if (!canFill.value) return
	const targetItem = fillItem.value
	const targetOp = isCuttingScope.value ? "Cutting" : fillOperation.value
	const targetUom = fillUom.value || "Pcs"
	const targetRate = round2(toNumber(fillRate.value))
	if (targetRate <= 0) return

	const allRows = [...withoutRows.value, ...withRows.value]
	const exactMatches = allRows.filter(
		(r) => r.item === targetItem && r.operation === targetOp && (r.draftUom || r.uom || "Pcs") === targetUom,
	)

	let matches = exactMatches
	let changedUnratedUom = false
	if (!matches.length) {
		matches = withoutRows.value.filter(
			(r) => r.item === targetItem && r.operation === targetOp,
		)
		changedUnratedUom = matches.length > 0
	}

	if (!matches.length) {
		const nextManual = manualRateUpdates.value.filter(
			(u) => !(u.item === targetItem && u.operation === targetOp && u.uom === targetUom),
		)
		nextManual.push({
			item: targetItem,
			operation: targetOp,
			uom: targetUom,
			rate: targetRate,
		})
		manualRateUpdates.value = nextManual
		errorMessage.value = ""
		successMessage.value = `Staged ₹${targetRate.toFixed(2)} for ${targetItem} · ${targetOp} (${targetUom}). Click Update Rates to save.`
		return
	}

	for (const row of matches) {
		if (changedUnratedUom) row.draftUom = targetUom
		row.draftRate = String(targetRate)
		row.appliedRate = targetRate
		row.dirty = true
	}
	manualRateUpdates.value = manualRateUpdates.value.filter(
		(u) => !(u.item === targetItem && u.operation === targetOp && u.uom === targetUom),
	)
	errorMessage.value = ""
	successMessage.value = `Filled ₹${targetRate.toFixed(2)} for ${targetItem} · ${targetOp} (${targetUom}) on ${matches.length} ${matches.length === 1 ? "row" : "rows"}. Click Update Rates to save.`
	if (matches.some((r) => withRows.value.includes(r))) {
		openWith.value = true
	}
}

const pendingUpdates = computed(() => {
	const byKey = new Map()
	let dirtyRowCount = 0
	const conflicts = []
	for (const row of [...withoutRows.value, ...withRows.value]) {
		if (!row.dirty) continue
		const rate = round2(toNumber(row.appliedRate))
		if (rate <= 0) continue
		dirtyRowCount += 1
		const op = isCuttingScope.value ? "Cutting" : (row.operation || "")
		const uom = row.draftUom || row.uom || "Pcs"
		const key = `${row.item}||${op}||${uom}`
		const prev = byKey.get(key)
		if (prev) {
			if (Math.abs(prev.rate - rate) > 0.0001) {
				conflicts.push(`${row.item_name || row.item} · ${op} (${uom}) has conflicting rates (${prev.rate} vs ${rate})`)
			}
			prev.detail_names.push(row.detail_name)
		} else {
			byKey.set(key, {
				item: row.item,
				operation: op,
				uom,
				rate,
				detail_names: [row.detail_name],
			})
		}
	}
	for (const upd of manualRateUpdates.value) {
		const rate = round2(toNumber(upd.rate))
		if (!upd.item || !upd.operation || !upd.uom || rate <= 0) continue
		const key = `${upd.item}||${upd.operation}||${upd.uom}`
		if (!byKey.has(key)) {
			byKey.set(key, {
				item: upd.item,
				operation: upd.operation,
				uom: upd.uom,
				rate,
				detail_names: [],
			})
		}
	}
	return {
		list: [...byKey.values()],
		count: byKey.size,
		rows: dirtyRowCount,
		conflicts,
	}
})

async function loadRateMap() {
	try {
		const res = await getRateMap(props.departmentScope)
		rateMap.value = res?.by_key || res?.map || {}
	} catch {
		rateMap.value = {}
	}
}

async function fetchRows() {
	if (!canFetch.value || fetching.value) return
	fetching.value = true
	errorMessage.value = ""
	successMessage.value = ""
	try {
		const [res] = await Promise.all([
			fetchWorkEntryRateRows({
				fromDate: fromDate.value,
				toDate: toDate.value,
				location: resolvedLocation(),
				departmentScope: props.departmentScope,
			}),
			loadRateMap(),
		])
		withoutRows.value = Array.isArray(res?.without_rate) ? res.without_rate.map(hydrateRow) : []
		withRows.value = Array.isArray(res?.with_rate) ? res.with_rate.map(hydrateRow) : []
		fetchedItems.value = Array.isArray(res?.items) ? res.items : []
		fetchedOperations.value = Array.isArray(res?.operations) ? res.operations : []
		manualRateUpdates.value = []
		fetched.value = true
		openWithout.value = withoutRows.value.length > 0 || withRows.value.length === 0
		openWith.value = withoutRows.value.length === 0 && withRows.value.length > 0
		const defaultRow = withoutRows.value[0] || withRows.value[0] || null
		if (defaultRow) {
			fillItem.value = defaultRow.item || ""
			fillOperation.value = isCuttingScope.value ? "Cutting" : (defaultRow.operation || fillOperationOptions.value[0] || "")
			fillUom.value = defaultRow.uom || defaultUomForItemOp(fillItem.value, fillOperation.value)
			fillItemResetVersion.value += 1
			syncFillRate()
		} else {
			fillItem.value = ""
			fillOperation.value = isCuttingScope.value ? "Cutting" : (fillOperationOptions.value[0] || "")
			fillUom.value = "Pcs"
			fillRate.value = ""
			fillItemResetVersion.value += 1
		}
	} catch (err) {
		errorMessage.value = err?.message || "Unable to fetch work entries."
	} finally {
		fetching.value = false
	}
}

async function submitUpdates() {
	if (applying.value || pendingUpdates.value.count === 0) return
	if (pendingUpdates.value.conflicts.length > 0) {
		errorMessage.value = `${pendingUpdates.value.conflicts[0]}. Use the same rate per Item, Operation, and UOM.`
		return
	}
	applying.value = true
	errorMessage.value = ""
	successMessage.value = ""
	try {
		const res = await applyGeneratedRates({
			updates: pendingUpdates.value.list,
			fromDate: fromDate.value,
			toDate: toDate.value,
			location: resolvedLocation(),
			departmentScope: props.departmentScope,
		})
		const rateCount = (res?.created_rates?.length || 0) + (res?.approved_rates?.length || 0)
		const expiredCount = res?.expired_rates?.length || 0
		const entryCount = res?.updated_entries || 0
		emit("applied", res)
		manualRateUpdates.value = []
		if (fetched.value) {
			await fetchRows()
		} else {
			await loadRateMap()
			syncFillRate()
		}
		const parts = []
		if (rateCount > 0) parts.push(`${rateCount} ${rateCount === 1 ? "rate" : "rates"} saved`)
		if (expiredCount > 0) parts.push(`${expiredCount} old ${expiredCount === 1 ? "rate" : "rates"} expired`)
		parts.push(`${entryCount} submitted ${entryCount === 1 ? "entry" : "entries"} updated`)
		successMessage.value = parts.join(" · ")
	} catch (err) {
		errorMessage.value = err?.message || "Unable to update rates."
	} finally {
		applying.value = false
	}
}

function onUpdateVisible(val) {
	if (applying.value) return
	emit("update:visible", val)
}

watch(
	() => props.visible,
	(open) => {
		if (open) {
			errorMessage.value = ""
			successMessage.value = ""
			manualRateUpdates.value = []
			fillOperation.value = isCuttingScope.value ? "Cutting" : (fillOperationOptions.value[0] || "")
			if (isCuttingScope.value) location.value = ALL_CUTTING_LOCATIONS
			if (!fromDate.value) fromDate.value = daysAgoIso(7)
			if (!toDate.value) toDate.value = todayIso()
			fillItemResetVersion.value += 1
			loadRateMap()
		}
	},
)
</script>

<style scoped>
.we-gen-head {
	display: grid;
	gap: 2px;
}

.we-gen-head h3 {
	margin: 0;
	font-size: 16px;
	font-weight: 700;
}

.we-gen-head__sub {
	color: var(--erp-text-muted);
	font-size: 12.5px;
}

.we-gen-body {
	display: grid;
	gap: 10px;
}

.we-gen-bar {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: 10px;
	padding: 10px 12px;
	background: var(--erp-surface-muted);
	border: 1px solid var(--erp-border);
	border-radius: 8px;
}

.we-gen-fill-bar {
	padding: 8px 10px;
	background: var(--erp-surface);
	border: 1px solid var(--erp-border);
	border-radius: 8px;
}

.we-gen-fill-group {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: 8px;
}

.we-gen-field {
	display: grid;
	gap: 4px;
	min-width: 136px;
}

.we-gen-field--item {
	flex: 0 1 250px;
	width: 250px;
	min-width: 190px;
	max-width: 270px;
}

.we-gen-field--sm {
	min-width: 118px;
}

.we-gen-field--xs {
	min-width: 86px;
}

.we-gen-field--rate {
	width: 100px;
	min-width: 92px;
}

.we-gen-field--btn {
	min-width: auto;
}

.we-gen-field > label {
	color: var(--erp-text-muted);
	font-size: 11px;
	font-weight: 600;
	letter-spacing: .03em;
	text-transform: uppercase;
}

.we-gen-empty {
	padding: 18px 14px;
	text-align: center;
	color: var(--erp-text-muted);
	background: var(--erp-surface-muted);
	border: 1px dashed var(--erp-border);
	border-radius: 8px;
	font-size: 13px;
}

.we-gen-sections {
	display: grid;
	gap: 12px;
}

.we-gen-section {
	border: 1px solid var(--erp-border);
	border-radius: 8px;
	overflow: hidden;
	background: var(--erp-surface);
}

.we-gen-section__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	padding: 10px 14px;
	background: var(--erp-surface-muted);
	border: 0;
	border-bottom: 1px solid var(--erp-border);
	cursor: pointer;
	text-align: left;
	color: var(--erp-text);
}

.we-gen-section__left {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	font-size: 13.5px;
}

.we-gen-section__toggle {
	color: var(--erp-text-muted);
	font-size: 12px;
	font-weight: 600;
}

.we-gen-badge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 24px;
	height: 20px;
	padding: 0 7px;
	border-radius: 999px;
	font-size: 11.5px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.we-gen-badge--warn {
	background: var(--erp-warn-soft, #fef3c7);
	color: var(--erp-warn-ink, #92400e);
}

.we-gen-badge--ok {
	background: var(--erp-ok-soft, #dcfce7);
	color: var(--erp-ok-ink, #166534);
}

.we-gen-table-wrap {
	max-height: 320px;
	overflow: auto;
	-webkit-overflow-scrolling: touch;
}

.we-gen-table {
	width: 100%;
	min-width: 660px;
	border-collapse: collapse;
	font-size: 13px;
}

.we-gen-table th,
.we-gen-table td {
	padding: 8px 12px;
	border-bottom: 1px solid var(--erp-border-subtle);
	text-align: left;
	vertical-align: middle;
}

.we-gen-table th {
	position: sticky;
	top: 0;
	z-index: 1;
	background: var(--erp-surface);
	color: var(--erp-text-muted);
	font-size: 11px;
	font-weight: 600;
	letter-spacing: .05em;
	text-transform: uppercase;
	border-bottom: 1px solid var(--erp-border);
}

.we-gen-table tbody tr:last-child td {
	border-bottom: 0;
}

.we-gen-row--changed td {
	background: var(--erp-accent-soft, #eff6ff);
}

.we-gen-num {
	text-align: right !important;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.we-gen-emp,
.we-gen-item {
	display: grid;
	gap: 1px;
}

.we-gen-emp strong,
.we-gen-item strong {
	color: var(--erp-text);
	font-weight: 600;
}

.we-gen-emp span,
.we-gen-item span {
	color: var(--erp-text-muted);
	font-size: 11.5px;
}

.we-gen-lot {
	color: var(--erp-accent-ink);
	font-weight: 500;
	white-space: nowrap;
}

.we-gen-rate-cell {
	width: 120px;
}

.we-gen-rate-edit {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
}

.we-gen-rate-input {
	width: 96px;
}

.we-gen-num-input {
	text-align: right;
	font-variant-numeric: tabular-nums;
}

.we-gen-uom-tag {
	color: var(--erp-text-muted);
	font-size: 11px;
	font-weight: 600;
}

.we-gen-rate-ro {
	display: inline-flex;
	align-items: baseline;
	gap: 4px;
	font-weight: 600;
}

.we-gen-sal-cell strong {
	color: var(--erp-text);
	font-weight: 700;
}

.we-gen-subtotal-row td {
	padding: 4px 12px;
	background: var(--erp-surface-muted);
	border-bottom: 1px solid var(--erp-border);
	font-size: 11.5px;
}

.we-gen-subtotal-label {
	text-align: right !important;
	color: var(--erp-text-muted);
	font-weight: 600;
	letter-spacing: .02em;
}

.we-gen-subtotal-val {
	color: var(--erp-text);
	font-weight: 700;
	font-size: 11.5px;
}

.we-gen-section__empty {
	padding: 18px 14px;
	text-align: center;
	color: var(--erp-text-muted);
	font-size: 12.5px;
}

.we-gen-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	width: 100%;
	flex-wrap: wrap;
}

.we-gen-footer__summary {
	color: var(--erp-text-muted);
	font-size: 12.5px;
}

.we-gen-footer__actions {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

@media (max-width: 640px) {
	.we-gen-bar .we-gen-field:not(.we-gen-field--btn),
	.we-gen-field--item {
		flex: 1 1 100%;
		width: 100%;
		max-width: none;
	}

	.we-gen-footer__actions {
		width: 100%;
		justify-content: flex-end;
	}
}
</style>
