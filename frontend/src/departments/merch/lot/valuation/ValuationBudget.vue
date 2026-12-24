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

			<div class="lvt-table-frame bva-table-wrap">
				<table class="bva-table">
					<thead>
						<tr>
							<th aria-label="Expand row" />
							<th>Cost</th>
							<th class="lvt-num">Budget</th>
							<th class="lvt-num">Actual</th>
							<th class="lvt-num">Difference</th>
							<th class="lvt-num">Actual total</th>
						</tr>
					</thead>
					<tbody>
						<template v-for="row in table.rows" :key="row.key">
							<tr
								class="bva-row"
								:class="{ 'bva-row--unassigned': row.isNotAssigned, 'bva-row--open': isOpen(row.key) }"
								@click="toggle(row.key)"
							>
								<td>
									<button
										type="button"
										class="lvt-toggle"
										:aria-expanded="isOpen(row.key)"
										:aria-label="`${isOpen(row.key) ? 'Hide' : 'Show'} ${row.label} breakdown`"
										@click.stop="toggle(row.key)"
									>
										{{ isOpen(row.key) ? "▾" : "▸" }}
									</button>
								</td>
								<td class="bva-line-cell">
									<strong>{{ row.label }}</strong>
									<small v-if="row.subnote" class="bva-subnote">{{ row.subnote }}</small>
								</td>
								<td class="lvt-num" :class="{ 'lvt-zero': row.budgetPerPc == null }">
									{{ row.budgetPerPc == null ? "—" : formatMoney(row.budgetPerPc) }}
								</td>
								<td class="lvt-num bva-actual-pc" :class="{ 'lvt-zero': row.actualPerPc == null }">
									{{ row.actualPerPc == null ? "—" : formatMoney(row.actualPerPc) }}
								</td>
								<td class="lvt-num">
									<span class="bva-diff" :class="`bva-diff--${row.diffDisplay.tone}`">
										<span class="lvt-mono">{{ row.diffDisplay.text }}</span>
										<span v-if="row.diffDisplay.pct" class="bva-diff__pct lvt-mono">{{ row.diffDisplay.pct }}</span>
										<span v-if="row.diffDisplay.word" class="bva-word" :class="`bva-word--${row.diffDisplay.tone}`">
											{{ row.diffDisplay.word }}
										</span>
									</span>
								</td>
								<td class="lvt-num">{{ formatMoney(row.actualTotal) }}</td>
							</tr>
							<tr v-if="isOpen(row.key)" class="bva-detail-row">
								<td colspan="6">
									<div class="bva-detail">
										<p class="bva-basis">{{ row.budgetBasis }}</p>
										<div v-if="row.items.length" class="lvt-table-frame">
											<table class="bva-subtable">
												<thead>
													<tr>
														<th>What actual contains</th>
														<th class="lvt-num">Per piece</th>
														<th class="lvt-num">Actual total</th>
													</tr>
												</thead>
												<tbody>
													<tr v-for="(item, idx) in row.items" :key="`${row.key}-${idx}`">
														<td>
															<span>{{ item.name }}</span>
															<span v-if="item.note" class="bva-item-note"> · {{ item.note }}</span>
														</td>
														<td class="lvt-num" :class="{ 'lvt-negative': item.perPc != null && item.perPc < 0, 'lvt-zero': item.perPc == null }">
															{{ item.perPc == null ? "—" : formatMoney(item.perPc) }}
														</td>
														<td class="lvt-num" :class="{ 'lvt-negative': item.total < 0 }">
															{{ formatMoney(item.total) }}
														</td>
													</tr>
												</tbody>
												<tfoot>
													<tr>
														<td>{{ row.label }} actual</td>
														<td class="lvt-num" :class="{ 'lvt-zero': row.actualPerPc == null }">
															{{ row.actualPerPc == null ? "—" : formatMoney(row.actualPerPc) }}
														</td>
														<td class="lvt-num">{{ formatMoney(row.actualTotal) }}</td>
													</tr>
												</tfoot>
											</table>
										</div>
										<p v-else class="lvt-muted bva-empty">No actual costs recorded under this line.</p>
									</div>
								</td>
							</tr>
						</template>
					</tbody>
					<tfoot>
						<tr class="bva-total-row">
							<td />
							<td>{{ table.total.label }}</td>
							<td class="lvt-num" :class="{ 'lvt-zero': table.total.budgetPerPc == null }">
								{{ table.total.budgetPerPc == null ? "—" : formatMoney(table.total.budgetPerPc) }}
							</td>
							<td class="lvt-num" :class="{ 'lvt-zero': table.total.actualPerPc == null }">
								{{ table.total.actualPerPc == null ? "—" : formatMoney(table.total.actualPerPc) }}
							</td>
							<td class="lvt-num">
								<span class="bva-diff" :class="`bva-diff--${table.total.diffDisplay.tone}`">
									<span class="lvt-mono">{{ table.total.diffDisplay.text }}</span>
									<span v-if="table.total.diffDisplay.pct" class="bva-diff__pct lvt-mono">{{ table.total.diffDisplay.pct }}</span>
									<span v-if="table.total.diffDisplay.word" class="bva-word" :class="`bva-word--${table.total.diffDisplay.tone}`">
										{{ table.total.diffDisplay.word }}
									</span>
								</span>
							</td>
							<td class="lvt-num">{{ formatMoney(table.total.actualTotal) }}</td>
						</tr>
					</tfoot>
				</table>
			</div>

			<div class="bva-cards">
				<article
					v-for="row in table.rows"
					:key="`card-${row.key}`"
					class="bva-card"
					:class="{ 'bva-card--unassigned': row.isNotAssigned }"
				>
					<button
						type="button"
						class="bva-card__top"
						:aria-expanded="isOpen(row.key)"
						@click="toggle(row.key)"
					>
						<div class="bva-card__head">
							<span class="bva-card__title">
								<span class="bva-card__chev" aria-hidden="true">{{ isOpen(row.key) ? "▾" : "▸" }}</span>
								<strong>{{ row.label }}</strong>
							</span>
							<span class="bva-diff" :class="`bva-diff--${row.diffDisplay.tone}`">
								<span class="lvt-mono">{{ row.diffDisplay.text }}</span>
								<span v-if="row.diffDisplay.pct" class="bva-diff__pct lvt-mono">{{ row.diffDisplay.pct }}</span>
								<span v-if="row.diffDisplay.word" class="bva-word" :class="`bva-word--${row.diffDisplay.tone}`">
									{{ row.diffDisplay.word }}
								</span>
							</span>
						</div>
						<small v-if="row.subnote" class="bva-subnote">{{ row.subnote }}</small>
						<dl class="bva-card__nums">
							<div>
								<dt>Budget</dt>
								<dd class="lvt-mono" :class="{ 'lvt-zero': row.budgetPerPc == null }">
									{{ row.budgetPerPc == null ? "—" : formatMoney(row.budgetPerPc) }}
								</dd>
							</div>
							<div>
								<dt>Actual</dt>
								<dd class="lvt-mono" :class="{ 'lvt-zero': row.actualPerPc == null }">
									<strong>{{ row.actualPerPc == null ? "—" : formatMoney(row.actualPerPc) }}</strong>
								</dd>
							</div>
							<div>
								<dt>Total</dt>
								<dd class="lvt-mono">{{ formatMoney(row.actualTotal) }}</dd>
							</div>
						</dl>
					</button>
					<div v-if="isOpen(row.key)" class="bva-card__detail">
						<p class="bva-basis">{{ row.budgetBasis }}</p>
						<ul v-if="row.items.length" class="bva-card__items">
							<li v-for="(item, idx) in row.items" :key="`card-${row.key}-${idx}`">
								<div class="bva-card__item-name">
									<span>{{ item.name }}</span>
									<small v-if="item.note">{{ item.note }}</small>
								</div>
								<div class="bva-card__item-vals lvt-mono">
									<strong :class="{ 'lvt-negative': item.perPc != null && item.perPc < 0, 'lvt-zero': item.perPc == null }">
										{{ item.perPc == null ? "—" : formatMoney(item.perPc) }}
									</strong>
									<small :class="{ 'lvt-negative': item.total < 0 }">{{ formatMoney(item.total) }}</small>
								</div>
							</li>
						</ul>
						<p v-else class="lvt-muted bva-empty">No actual costs recorded under this line.</p>
					</div>
				</article>

				<article class="bva-card bva-card--total">
					<div class="bva-card__top bva-card__top--static">
						<div class="bva-card__head">
							<strong>{{ table.total.label }}</strong>
							<span class="bva-diff" :class="`bva-diff--${table.total.diffDisplay.tone}`">
								<span class="lvt-mono">{{ table.total.diffDisplay.text }}</span>
								<span v-if="table.total.diffDisplay.pct" class="bva-diff__pct lvt-mono">{{ table.total.diffDisplay.pct }}</span>
								<span v-if="table.total.diffDisplay.word" class="bva-word" :class="`bva-word--${table.total.diffDisplay.tone}`">
									{{ table.total.diffDisplay.word }}
								</span>
							</span>
						</div>
						<dl class="bva-card__nums">
							<div>
								<dt>Budget</dt>
								<dd class="lvt-mono" :class="{ 'lvt-zero': table.total.budgetPerPc == null }">
									{{ table.total.budgetPerPc == null ? "—" : formatMoney(table.total.budgetPerPc) }}
								</dd>
							</div>
							<div>
								<dt>Actual</dt>
								<dd class="lvt-mono" :class="{ 'lvt-zero': table.total.actualPerPc == null }">
									<strong>{{ table.total.actualPerPc == null ? "—" : formatMoney(table.total.actualPerPc) }}</strong>
								</dd>
							</div>
							<div>
								<dt>Total</dt>
								<dd class="lvt-mono">{{ formatMoney(table.total.actualTotal) }}</dd>
							</div>
						</dl>
					</div>
				</article>
			</div>

			<p v-if="table.notAssignedNote" class="bva-unassigned-note">{{ table.notAssignedNote }}</p>
			<p class="lvt-note bva-foot">
				Actual lines sum to <b class="lvt-mono">{{ formatMoney(table.total.actualTotal) }}</b>, matching the stock ledger value of the
				{{ table.stage }} receipts. Click any row to inspect what the actual contains.
			</p>
		</template>
	</section>
</template>

<script setup>
import Message from "primevue/message"
import { computed, ref } from "vue"

import DocumentLink from "../../../../components/common/DocumentLink.vue"
import { formatMoney, formatQty } from "./lotValuation.js"
import { budgetSheetMeta, budgetTableData, hasBudgetActuals } from "./valuationBudget.js"

const props = defineProps({
	result: { type: Object, required: true },
	budget: { type: Object, default: null },
})

const openKeys = ref({})

const hasActuals = computed(() => hasBudgetActuals(props.result))
const meta = computed(() => budgetSheetMeta(props.budget))
const table = computed(() => (hasActuals.value ? budgetTableData(props.result.budget_actuals, props.budget) : null))
const actualScopeText = computed(() => {
	if (!table.value) return ""
	if (table.value.isPacking) return `Actual over ${formatQty(table.value.qty)} packed pcs`
	if (table.value.pieceBasis) return `Actual over ${table.value.pieceBasis}`
	return "Lot totals only (finished piece count not available)"
})

function isOpen(key) {
	return Boolean(openKeys.value[key])
}

function toggle(key) {
	openKeys.value = { ...openKeys.value, [key]: !openKeys.value[key] }
}
</script>
