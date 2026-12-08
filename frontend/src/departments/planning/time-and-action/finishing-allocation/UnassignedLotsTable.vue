<template>
	<section class="fa-unit fa-unassigned" aria-label="Unassigned lots">
		<header class="fa-unit__head">
			<button type="button" class="fa-unit__toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
				<i class="pi" :class="collapsed ? 'pi-chevron-right' : 'pi-chevron-down'" aria-hidden="true" />
				<span class="fa-unit__name">Unassigned</span>
			</button>
			<div class="fa-unit__facts">
				<span><strong>{{ lots.length }}</strong> open</span>
				<span><strong>{{ formatQty(pieces) }}</strong> pcs</span>
			</div>
		</header>
		<p v-if="error" class="fa-unit__error" role="alert"><i class="pi pi-exclamation-triangle" aria-hidden="true" />{{ error }}</p>
		<div v-if="!collapsed" class="fa-unit__scroll" role="region" tabindex="0" aria-label="Rows of Unassigned">
			<table class="fa-table">
				<thead>
					<tr><th scope="col">Lot</th><th scope="col">Style</th><th scope="col" class="is-number">Pending Qty</th><th scope="col">Status</th><th scope="col">Unit</th></tr>
				</thead>
				<tbody>
					<tr v-for="lot in lots" :key="lot.lot || lot.time_and_action">
						<td><DocumentLink v-if="lot.lot" doctype="SD YRP Lot" :name="lot.lot" /><DocumentLink v-else doctype="YRP Production Order" :name="lot.ppo" /></td>
						<td class="fa-ellipsis">{{ lot.style }}</td>
						<td class="is-number">{{ formatQty(lot.pending_qty) }}</td>
						<td>{{ lot.fp_status || (lot.time_and_action ? "T&A In Progress" : "") }}</td>
						<td class="fa-unassigned__unit">
							<Select v-if="canWrite && lot.lot" :model-value="null" :options="units" option-label="label" option-value="value" placeholder="Select unit" size="small" :loading="busy === lot.lot" :disabled="Boolean(busy)" :aria-label="`Unit of ${lot.lot}`" fluid @update:model-value="emit('assign', lot.lot, $event)" />
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>
</template>

<script setup>
import Select from "primevue/select"
import { computed, ref } from "vue"

import DocumentLink from "../../../../components/common/DocumentLink.vue"
import { formatQty } from "./finishingAllocation.js"

/** Open Lots on no unit (no planned finishing supplier or packing Work Order unit) and Production Order T&As with no Lot yet; picking a unit appends the Lot there. */
const props = defineProps({
	lots: { type: Array, required: true },
	units: { type: Array, required: true },
	canWrite: { type: Boolean, default: false },
	busy: { type: String, default: "" },
	error: { type: String, default: "" },
})
const emit = defineEmits(["assign"])
const collapsed = ref(false)
const pieces = computed(() => props.lots.reduce((total, lot) => total + (Number(lot.pending_qty) || 0), 0))
</script>

<style scoped>
.fa-unit { display: grid; gap: var(--erp-space-2); padding: var(--erp-space-3); border: 1px solid var(--erp-attention-border, var(--erp-border)); border-radius: var(--erp-radius-md); background: var(--erp-surface); }
.fa-unit__head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--erp-space-3) var(--erp-space-4); }
.fa-unit__toggle { display: flex; align-items: baseline; gap: var(--erp-space-2); padding: 0; border: 0; background: none; color: var(--erp-text); cursor: pointer; font: inherit; }
.fa-unit__name { font-size: var(--erp-font-size-body); font-weight: 600; }
.fa-unit__facts { display: flex; flex-wrap: wrap; gap: var(--erp-space-3); color: var(--erp-text-muted); font-size: calc(var(--erp-font-size-table) * 1.1); font-variant-numeric: tabular-nums; margin-right: auto; }
.fa-unit__facts strong { color: var(--erp-text); }
.fa-unit__error { display: flex; align-items: center; gap: var(--erp-space-2); margin: 0; padding: 6px 10px; border-radius: var(--erp-radius-sm); background: var(--erp-danger-soft); color: var(--erp-danger); font-size: var(--erp-font-size-table); }
.fa-unit__scroll { max-height: 50vh; overflow: auto; border: 1px solid var(--erp-border-subtle); border-radius: var(--erp-radius-sm); }
.fa-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--erp-font-size-table); color: var(--erp-text); }
th, td { padding: 5px 8px; border-bottom: 1px solid var(--erp-border-subtle); white-space: nowrap; text-align: left; background: var(--erp-surface); }
thead th { position: sticky; top: 0; z-index: 1; background: var(--erp-surface-muted); color: var(--erp-text-secondary); font-weight: 600; }
.is-number { text-align: right; font-variant-numeric: tabular-nums; }
.fa-ellipsis { max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
.fa-unassigned__unit { width: 240px; padding: 2px 8px; }
</style>
