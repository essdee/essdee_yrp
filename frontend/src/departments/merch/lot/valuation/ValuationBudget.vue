<template>
	<section class="lvt-panel bva" aria-label="Budget vs actual">
		<header class="bva-head">
			<h3>Budget vs actual (per piece)</h3>
			<div v-if="hasActuals" class="bva-head__meta">
				<span v-if="!table.isPacking" class="bva-pill bva-pill--stage">Cost up to {{ table.stage }}</span>
				<template v-if="meta">
					<span class="bva-pill">
						{{ meta.type }} sheet
						<DocumentLink doctype="SD YRP Lotwise Item Profit" :name="meta.name" class="lvt-mono" />
					</span>
					<span class="bva-pill">Cut qty {{ formatQty(meta.cutQty) }} pcs</span>
					<span class="lvt-muted">Sheet dated {{ meta.date }} · {{ actualScopeText }}</span>
				</template>
				<template v-else>
					<span class="bva-pill bva-pill--warn">Budget not fixed</span>
					<span class="lvt-muted">{{ actualScopeText }}</span>
				</template>
			</div>
		</header>

		<Message v-if="!hasActuals" severity="warn" :closable="false">
			This result was calculated before the current Budget vs actual breakdown existed. Click Recalculate to see it.
		</Message>

		<template v-else>
			<div v-if="!table.isPacking" class="bva-stage-note" role="status">
				<strong>Cost up to {{ table.stage }}.</strong> Later processes are not included yet.
				<template v-if="table.pieceReason"> {{ table.pieceReason }}</template>
			</div>
			<div v-if="!meta" class="bva-notice" role="status">
				<strong>Budget not fixed.</strong> No active Cutting Qty Lotwise Item Profit sheet is linked to this lot; showing actual costs only.
			</div>
			<div v-else-if="meta.cutQty <= 0" class="bva-notice" role="status">
				Sheet <span class="lvt-mono">{{ meta.name }}</span> has 0 cut qty, so Cloth and Total budget per piece cannot be calculated.
			</div>

			<div class="bva-verdict">
				<div class="bva-kpi">
					<span class="bva-kpi__label">Budget / pc</span>
					<span class="bva-kpi__val" :class="{ 'lvt-zero': !hasBudget }">
						{{ hasBudget ? formatAmount(table.total.budgetPerPc) : meta ? "—" : "Not fixed" }}
					</span>
					<span class="bva-kpi__sub">
						<template v-if="meta">Sheet <span class="lvt-mono">{{ meta.name }}</span> · {{ formatQty(meta.cutQty) }} cut pcs</template>
						<template v-else>No Cutting Qty sheet</template>
					</span>
				</div>

				<div class="bva-kpi">
					<span class="bva-kpi__label">Actual / pc</span>
					<span
						class="bva-kpi__val"
						:class="{
							'lvt-zero': table.total.actualPerPc == null,
							'lvt-negative': table.total.actualPerPc != null && table.total.actualPerPc < -0.005,
						}"
					>
						{{ table.total.actualPerPc == null ? "—" : formatAmount(table.total.actualPerPc) }}
					</span>
					<span class="bva-kpi__sub">
						Actual total <b class="lvt-mono" :class="{ 'lvt-negative': table.total.actualTotal < -0.005 }">{{ formatAmount(table.total.actualTotal) }}</b>
					</span>
				</div>

				<div class="bva-kpi" :class="verdictKpiTone">
					<span class="bva-kpi__label">Difference / pc</span>
					<span class="bva-kpi__val" :class="`bva-diff--${table.total.diffDisplay.tone}`">
						{{ table.total.diffDisplay.text }}
					</span>
					<span class="bva-kpi__sub">
						<span v-if="table.total.diffDisplay.pct" class="lvt-mono">{{ table.total.diffDisplay.pct }}</span>
						<span v-if="table.total.diffDisplay.word" class="bva-word" :class="`bva-word--${table.total.diffDisplay.tone}`">
							{{ table.total.diffDisplay.word }}
						</span>
						<span v-else-if="!meta">Actuals only</span>
						<span v-else-if="table.total.actualPerPc == null">Per-piece unavailable</span>
						<span v-else-if="table.total.budgetPerPc == null">Budget unavailable</span>
						<span v-else>On budget</span>
					</span>
				</div>
			</div>

			<div class="bva-axis" aria-hidden="true">
				<span>Cost line</span>
				<div class="bva-axis__track">
					<span v-if="hasBudget" class="bva-axis__mark" :style="{ left: `${table.barScale.mark}%` }">Budget mark (100%)</span>
					<span v-else>Share of actual per piece</span>
				</div>
				<div class="bva-axis__nums">
					<span>{{ hasBudget ? "Difference / pc" : "Actual / pc" }}</span>
					<span>Actual total</span>
				</div>
			</div>

			<div class="bva-list">
				<div
					v-for="row in table.rows"
					:key="row.key"
					class="bva-item"
					:class="{ 'bva-item--unassigned': row.isNotAssigned, 'bva-item--open': isOpen(row.key) }"
				>
					<button
						type="button"
						class="bva-row-btn"
						:aria-expanded="isOpen(row.key)"
						:aria-label="`${isOpen(row.key) ? 'Hide' : 'Show'} ${row.label} breakdown`"
						@click="toggle(row.key)"
					>
						<span class="bva-name">
							<span class="bva-chev" aria-hidden="true">{{ isOpen(row.key) ? "▾" : "▸" }}</span>
							<span class="bva-name__text">
								<strong>{{ row.label }}</strong>
								<small v-if="row.subnote" class="bva-subnote">{{ row.subnote }}</small>
							</span>
						</span>

						<span class="bva-bar-col">
							<span class="bva-track" role="img" :aria-label="row.bar.label">
								<span
									v-if="row.bar.basePct > 0"
									class="bva-fill"
									:class="`bva-fill--${row.bar.baseTone}`"
									:style="{ width: `${row.bar.basePct}%` }"
								/>
								<span
									v-if="row.bar.overPct > 0"
									class="bva-fill--over"
									:style="{ left: `${row.bar.overLeftPct}%`, width: `${row.bar.overPct}%` }"
								/>
								<span
									v-if="row.bar.hasMarker"
									class="bva-marker"
									:style="{ left: `${row.bar.markerPct}%` }"
								/>
							</span>
							<span class="bva-bar-caption">
								<span>
									Budget
									<span :class="{ 'lvt-zero': row.budgetPerPc == null }">
										{{ row.budgetPerPc == null ? "—" : formatAmount(row.budgetPerPc) }}
									</span>
								</span>
								<span>
									Actual
									<b
										:class="{
											'lvt-zero': row.actualPerPc == null,
											'lvt-negative': row.actualPerPc != null && row.actualPerPc < -0.005,
										}"
									>
										{{ row.actualPerPc == null ? "—" : formatAmount(row.actualPerPc) }}
									</b>
								</span>
							</span>
						</span>

						<span class="bva-nums">
							<span v-if="row.isNotAssigned" class="bva-diff bva-diff--right">
								<span class="bva-word bva-word--warn">No budget line</span>
							</span>
							<span v-else-if="hasBudget" class="bva-diff bva-diff--right" :class="`bva-diff--${row.diffDisplay.tone}`">
								<span class="lvt-mono">{{ row.diffDisplay.text }}</span>
								<span v-if="row.diffDisplay.pct" class="bva-diff__pct lvt-mono">{{ row.diffDisplay.pct }}</span>
								<span v-if="row.diffDisplay.word" class="bva-word" :class="`bva-word--${row.diffDisplay.tone}`">
									{{ row.diffDisplay.word }}
								</span>
							</span>
							<span
								v-else
								class="bva-diff bva-diff--right lvt-mono"
								:class="{
									'lvt-zero': row.actualPerPc == null || isZero(row.actualPerPc),
									'lvt-negative': row.actualPerPc != null && row.actualPerPc < -0.005,
								}"
							>
								{{ row.actualPerPc == null ? "—" : formatAmount(row.actualPerPc) }}
							</span>
							<span class="bva-total-col" :class="{ 'lvt-negative': row.actualTotal < -0.005 }">
								{{ formatAmount(row.actualTotal) }}
							</span>
						</span>
					</button>

					<div v-if="isOpen(row.key)" class="bva-detail">
						<p class="bva-basis">{{ row.budgetBasis }}</p>
						<ul v-if="row.items.length" class="bva-items">
							<li v-for="(item, idx) in row.items" :key="`${row.key}-${idx}`">
								<div class="bva-item-main">
									<span>{{ item.name }}</span>
									<span v-if="item.note" class="bva-item-via">{{ item.note }}</span>
								</div>
								<div class="bva-item-nums">
									<strong
										:class="{
											'lvt-negative': item.perPc != null && item.perPc < -0.005,
											'lvt-zero': item.perPc == null,
										}"
									>
										{{ item.perPc == null ? "—" : `${formatAmount(item.perPc)} /pc` }}
									</strong>
									<small :class="{ 'lvt-negative': item.total < -0.005 }">{{ formatAmount(item.total) }}</small>
								</div>
							</li>
							<li class="bva-items__foot">
								<div class="bva-item-main">{{ row.label }} actual</div>
								<div class="bva-item-nums">
									<strong
										:class="{
											'lvt-negative': row.actualPerPc != null && row.actualPerPc < -0.005,
											'lvt-zero': row.actualPerPc == null,
										}"
									>
										{{ row.actualPerPc == null ? "—" : `${formatAmount(row.actualPerPc)} /pc` }}
									</strong>
									<small :class="{ 'lvt-negative': row.actualTotal < -0.005 }">{{ formatAmount(row.actualTotal) }}</small>
								</div>
							</li>
						</ul>
						<p v-else class="lvt-muted bva-empty">No actual costs recorded under this line.</p>
					</div>
				</div>

				<div class="bva-item bva-item--total">
					<div class="bva-row-static">
						<span class="bva-name">
							<span class="bva-chev-spacer" aria-hidden="true" />
							<span class="bva-name__text">
								<strong>{{ table.total.label }}</strong>
							</span>
						</span>

						<span class="bva-bar-col">
							<span v-if="hasBudget" class="bva-track" role="img" :aria-label="table.total.bar.label">
								<span
									v-if="table.total.bar.basePct > 0"
									class="bva-fill"
									:class="`bva-fill--${table.total.bar.baseTone}`"
									:style="{ width: `${table.total.bar.basePct}%` }"
								/>
								<span
									v-if="table.total.bar.overPct > 0"
									class="bva-fill--over"
									:style="{ left: `${table.total.bar.overLeftPct}%`, width: `${table.total.bar.overPct}%` }"
								/>
								<span
									v-if="table.total.bar.hasMarker"
									class="bva-marker"
									:style="{ left: `${table.total.bar.markerPct}%` }"
								/>
							</span>
							<span class="bva-bar-caption">
								<span>
									Budget
									<span :class="{ 'lvt-zero': table.total.budgetPerPc == null }">
										{{ table.total.budgetPerPc == null ? "—" : formatAmount(table.total.budgetPerPc) }}
									</span>
								</span>
								<span>
									Actual
									<b
										:class="{
											'lvt-zero': table.total.actualPerPc == null,
											'lvt-negative': table.total.actualPerPc != null && table.total.actualPerPc < -0.005,
										}"
									>
										{{ table.total.actualPerPc == null ? "—" : formatAmount(table.total.actualPerPc) }}
									</b>
								</span>
							</span>
						</span>

						<span class="bva-nums">
							<span v-if="hasBudget" class="bva-diff bva-diff--right" :class="`bva-diff--${table.total.diffDisplay.tone}`">
								<span class="lvt-mono">{{ table.total.diffDisplay.text }}</span>
								<span v-if="table.total.diffDisplay.pct" class="bva-diff__pct lvt-mono">{{ table.total.diffDisplay.pct }}</span>
								<span v-if="table.total.diffDisplay.word" class="bva-word" :class="`bva-word--${table.total.diffDisplay.tone}`">
									{{ table.total.diffDisplay.word }}
								</span>
							</span>
							<span
								v-else
								class="bva-diff bva-diff--right lvt-mono"
								:class="{
									'lvt-zero': table.total.actualPerPc == null,
									'lvt-negative': table.total.actualPerPc != null && table.total.actualPerPc < -0.005,
								}"
							>
								{{ table.total.actualPerPc == null ? "—" : formatAmount(table.total.actualPerPc) }}
							</span>
							<span class="bva-total-col" :class="{ 'lvt-negative': table.total.actualTotal < -0.005 }">
								{{ formatAmount(table.total.actualTotal) }}
							</span>
						</span>
					</div>
				</div>
			</div>

			<p v-if="table.notAssignedNote" class="bva-unassigned-note">{{ table.notAssignedNote }}</p>
			<p class="lvt-note bva-foot">
				Actual lines sum to <b class="lvt-mono">{{ formatAmount(table.total.actualTotal) }}</b>, matching the stock ledger value of the
				{{ table.stage }} receipts. Select any row to inspect what the actual contains.
			</p>
		</template>
	</section>
</template>

<script setup>
import Message from "primevue/message"
import { computed, ref } from "vue"

import DocumentLink from "../../../../components/common/DocumentLink.vue"
import { formatMoney, formatQty, isZero } from "./lotValuation.js"
import { budgetSheetMeta, budgetTableData, hasBudgetActuals } from "./valuationBudget.js"

const props = defineProps({
	result: { type: Object, required: true },
	budget: { type: Object, default: null },
})

const openKeys = ref({})

const hasActuals = computed(() => hasBudgetActuals(props.result))
const meta = computed(() => budgetSheetMeta(props.budget))
const table = computed(() => (hasActuals.value ? budgetTableData(props.result.budget_actuals, props.budget) : null))
const hasBudget = computed(() => table.value?.total?.budgetPerPc != null)
const verdictKpiTone = computed(() => {
	const tone = table.value?.total?.diffDisplay?.tone
	if (tone === "over" || tone === "saved" || tone === "left") return `bva-kpi--${tone}`
	return ""
})
const actualScopeText = computed(() => {
	if (!table.value) return ""
	if (table.value.isPacking) return `Actual over ${formatQty(table.value.qty)} packed pcs`
	if (table.value.pieceBasis) return `Actual over ${table.value.pieceBasis}`
	return "Lot totals only (finished piece count not available)"
})

function formatAmount(value) {
	const num = Number(value) || 0
	return num < -0.005 ? `−${formatMoney(Math.abs(num))}` : formatMoney(num)
}

function isOpen(key) {
	return Boolean(openKeys.value[key])
}

function toggle(key) {
	openKeys.value = { ...openKeys.value, [key]: !openKeys.value[key] }
}
</script>
