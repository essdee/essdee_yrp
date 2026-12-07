<template>
	<div class="pmr-summary">
		<div class="pmr-summary__stats">
			<div class="pmr-summary__stat"><span>Lots</span><strong>{{ lots.length }}</strong></div>
			<div class="pmr-summary__stat"><span>Yarn lines</span><strong>{{ rows.length }}</strong></div>
			<div class="pmr-summary__stat pmr-summary__stat--accent"><span>Total Kg</span><strong>{{ formatKg3(totals.total) }}</strong></div>
		</div>
		<p class="pmr-summary__note">Live from the Add Weight on every Lot tab · ticked colours only{{ dirty ? " · stored on Save" : "" }}.</p>
		<div class="erp-table-wrap" role="region" tabindex="0" aria-label="All Lots yarn summary">
			<table class="erp-data-table">
				<thead>
					<tr>
						<th>Yarn</th>
						<th>Colour</th>
						<th class="erp-number">Total Kg</th>
						<th v-for="lot in lots" :key="lot.lot" class="erp-number">{{ lot.lot }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in rows" :key="`${row.yarn_item}-${row.yarn_colour}`">
						<td>{{ row.yarn_item }}</td>
						<td>{{ row.yarn_colour }} <span class="pmr-summary__hint">{{ yarnKind(row.yarn_colour) }}</span></td>
						<td class="erp-number"><strong>{{ formatKg3(row.total) }}</strong></td>
						<td v-for="lot in lots" :key="lot.lot" class="erp-number">{{ row.lots[lot.lot] ? formatKg3(row.lots[lot.lot]) : "—" }}</td>
					</tr>
				</tbody>
				<tfoot>
					<tr>
						<th colspan="2">Grand Total</th>
						<th class="erp-number">{{ formatKg3(totals.total) }}</th>
						<th v-for="lot in lots" :key="lot.lot" class="erp-number">{{ formatKg3(totals.byLot[lot.lot]) }}</th>
					</tr>
				</tfoot>
			</table>
		</div>
	</div>
</template>

<script setup>
import { computed } from "vue"
import { formatKg3, summaryRows, yarnKind, yarnTotals } from "./poMaterialRequestViews.js"

const props = defineProps({ lots: { type: Array, default: () => [] }, yarns: { type: Array, default: () => [] }, dirty: Boolean })
const rows = computed(() => summaryRows(props.yarns))
const totals = computed(() => yarnTotals(props.yarns, props.lots))
</script>

<style scoped>
.pmr-summary__stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 6px 0 var(--erp-space-3); }
.pmr-summary__stat { display: grid; gap: 2px; padding: 10px 14px; border: 1px solid var(--erp-border); border-radius: var(--erp-panel-radius); background: var(--erp-surface-soft); }
.pmr-summary__stat span { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
.pmr-summary__stat strong { font-size: var(--erp-font-size-hero); font-variant-numeric: tabular-nums; }
.pmr-summary__stat--accent { border-color: transparent; background: var(--erp-success-soft); }
.pmr-summary__stat--accent strong { color: var(--erp-success); }
.pmr-summary__note { margin: 0 0 var(--erp-space-2); color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
.pmr-summary__hint { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); }
@media (max-width: 640px) {
	.pmr-summary__stats { gap: 6px; }
	.pmr-summary__stat { padding: var(--erp-space-2); }
	.pmr-summary__stat strong { font-size: var(--erp-font-size-md); overflow-wrap: anywhere; }
}
</style>
