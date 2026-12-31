<template>
	<div class="erp-table-wrap" role="region" tabindex="0" :aria-label="label">
		<table class="erp-data-table pmr-yarn-table">
			<thead><tr><th>Lot</th><th>Yarn Item</th><th>Yarn Colour</th><th class="erp-number">Qty (Kg)</th></tr></thead>
			<tbody>
				<tr v-for="row in rows" :key="`${row.lot}-${row.yarn_item}-${row.yarn_colour}`">
					<td><DocumentLink doctype="SD YRP Lot" :name="row.lot" new-tab /></td>
					<td><DocumentLink doctype="Item" :name="row.yarn_item" new-tab /></td>
					<td>{{ row.yarn_colour }} <span class="pmr-yarn-table__hint">{{ yarnKind(row.yarn_colour) }}</span></td>
					<td class="erp-number">{{ formatKg3(row.qty) }}</td>
				</tr>
				<tr v-if="!rows.length"><td colspan="4" class="pmr-yarn-table__empty">No yarn rows.</td></tr>
			</tbody>
			<tfoot><tr><th colspan="3">Total</th><th class="erp-number">{{ formatKg3(total) }}</th></tr></tfoot>
		</table>
	</div>
</template>

<script setup>
import DocumentLink from "../../../components/common/DocumentLink.vue"
import { computed } from "vue"
import { formatKg3, yarnKind } from "./poMaterialRequestViews.js"

const props = defineProps({ rows: { type: Array, default: () => [] }, label: { type: String, default: "Yarn Required" } })
const total = computed(() => props.rows.reduce((sum, row) => sum + (Number(row.qty) || 0), 0))
</script>

<style scoped>
.pmr-yarn-table__hint { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); }
.pmr-yarn-table__empty { color: var(--erp-text-muted); text-align: center; }
</style>
