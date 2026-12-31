<template>
	<section class="rework-entry" :aria-label="title">
		<header class="rework-entry__header">
			<div><strong>{{ title }}</strong><span v-if="subtitle">{{ subtitle }}</span></div>
			<span class="rework-entry__type">{{ receivedType }}</span>
		</header>
		<div class="finishing-scroll" role="region" tabindex="0" :aria-label="`${title} sizes`">
			<table v-entry-table="{ fixed: false }" class="finishing-table report-table">
				<thead>
					<tr><th class="report-cell--text">Size</th><th v-for="item in items" :key="item.row_name" class="erp-number report-cell--num">{{ item[sizeField] }}</th><th class="erp-number report-cell--num">Total</th></tr>
				</thead>
				<tbody>
					<tr><td class="report-cell--text">Total {{ receivedType }}</td><td v-for="item in items" :key="item.row_name" class="erp-number report-cell--num"><strong>{{ formatQuantity(item.rework_qty) }}</strong></td><td class="erp-number report-cell--num finishing-table__row-total report-cell--last-column">{{ formatQuantity(totals.rework_qty) }}</td></tr>
					<tr v-if="editable">
						<td class="report-cell--text">Rejection</td>
						<td v-for="item in items" :key="item.row_name"><input v-model="item.rejected" type="number" min="0" :max="item.rework_qty" class="finishing-entry-input" :aria-label="`${title} ${item[sizeField]} rejection`" :disabled="busy" @input="emit('changed')" /></td>
						<td class="erp-number report-cell--num finishing-table__row-total report-cell--last-column">{{ formatQuantity(totals.rejected) }}</td>
					</tr>
					<tr v-if="editable">
						<td class="report-cell--text">Reworked</td>
						<td v-for="item in items" :key="item.row_name"><input v-model="item.rework" type="number" min="0" :max="reworkMax(item)" class="finishing-entry-input" :aria-label="`${title} ${item[sizeField]} reworked`" :disabled="busy" @input="emit('changed')" /></td>
						<td class="erp-number report-cell--num finishing-table__row-total report-cell--last-column">{{ formatQuantity(totals.rework) }}</td>
					</tr>
				</tbody>
			</table>
		</div>
		<Message v-for="(message, index) in editable ? overPendingErrors : []" :key="index" severity="warn" :closable="false" size="small" class="erp-attention-note" role="alert">{{ message }}</Message>
		<div v-if="editable" class="rework-entry__actions" role="group" :aria-label="`${title} actions`">
			<Button label="Update Rejection Qty" severity="secondary" outlined size="small" :disabled="busy" @click="emit('update-rejection')" />
			<Button label="Complete Rework" icon="pi pi-check" severity="danger" outlined size="small" :disabled="busy" @click="emit('complete')" />
			<Button label="Update Reworked Piece" icon="pi pi-replay" size="small" :disabled="busy || overPendingErrors.length > 0" @click="emit('update-reworked')" />
		</div>
	</section>
</template>

<script setup>
import Button from "primevue/button"
import Message from "primevue/message"

import { computed } from "vue"

import { reworkTotals } from "../finishingEntryTotals.js"
import { formatQuantity } from "../finishingViews.js"
import { reworkMax, reworkOverPendingError } from "../reports/reworkRules.js"
import { vEntryTable } from "../../../components/common/childGrid/entryTable.js"

const props = defineProps({
	title: { type: String, required: true },
	subtitle: { type: String, default: "" },
	receivedType: { type: String, default: "" },
	sizeField: { type: String, required: true },
	items: { type: Array, required: true },
	editable: { type: Boolean, default: false },
	busy: { type: Boolean, default: false },
})
const emit = defineEmits(["changed", "update-rejection", "update-reworked", "complete"])
const totals = computed(() => reworkTotals(props.items))
const overPendingErrors = computed(() => props.items.map((item) => reworkOverPendingError(item, props.sizeField)).filter(Boolean))
</script>

<style scoped>
.rework-entry { display: grid; gap: var(--erp-space-2); min-width: 0; padding: 10px; background: var(--erp-surface); border: 1px solid var(--erp-border); border-radius: var(--erp-control-radius); }
.rework-entry__header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; }
.rework-entry__header div { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.rework-entry__header strong { color: var(--erp-text); font-size: var(--erp-font-size-table); }
.rework-entry__header span { color: var(--erp-text-secondary); font-size: var(--erp-font-size-caption); }
.rework-entry__type { padding: 2px 8px; color: var(--erp-attention-text, #92400e) !important; background: var(--erp-attention-soft, #fef3c7); border-radius: var(--erp-pill-radius); font-weight: 700; }
.rework-entry__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--erp-space-2); }
</style>
