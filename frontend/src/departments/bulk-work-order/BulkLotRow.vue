<template>
	<article class="bulk-lot" :class="{ 'bulk-lot--flagged': flagged }" :aria-label="`Lot ${row.lot}`">
		<div class="bulk-lot__id">
			<strong><DocumentLink doctype="SD YRP Lot" :name="row.lot" /></strong>
			<span>{{ row.item_name || row.item || "Item set on save" }}</span>
			<small v-if="row.production_detail">IPD <DocumentLink doctype="YRP Item Production Detail" :name="row.production_detail" /></small>
		</div>

		<div class="bulk-lot__calc">
			<Button v-if="!locked" :label="calculated ? 'Recalculate' : 'Calculate'" icon="pi pi-calculator" severity="secondary" outlined size="small" :disabled="busy" @click="emit('calculate')" />
			<HoverCard v-if="calculated" :title="row.calc_kind === 'Fabric' ? 'Fabric calculation' : 'Garment calculation'">
				<span class="bulk-lot__summary"><strong>{{ formatQuantity(row.planned_quantity, unit) }}</strong><span>{{ row.calc_summary || "Calculated" }}</span></span>
				<template #card><dl><dt>Planned qty</dt><dd>{{ formatQuantity(row.planned_quantity, unit) }}</dd><dt>Calculated</dt><dd>{{ row.calc_summary || "—" }}</dd><dt>Item</dt><dd>{{ row.item || "—" }}</dd></dl></template>
			</HoverCard>
			<span v-else class="bulk-lot__summary bulk-lot__summary--empty"><strong>Not calculated</strong><span>Planned qty appears after Calculate</span></span>
			<Button v-if="calculated || row.work_order" label="View Details" icon="pi pi-eye" text size="small" :disabled="busy" @click="emit('details')" />
			<template v-if="printActions.length">
				<HoverCard title="Print this lot" :focusable="false">
					<Button label="Print" icon="pi pi-print" text size="small" aria-haspopup="true" :aria-controls="`bulk-lot-print-${row.name || row.lot}`" :disabled="busy" @click="printMenu.toggle($event)" />
					<template #card>{{ printNote }}</template>
				</HoverCard>
				<Menu :id="`bulk-lot-print-${row.name || row.lot}`" ref="printMenu" :model="printItems" popup />
			</template>
		</div>

		<div class="bulk-lot__cost">
			<HoverCard v-if="cost === 'approved'" :title="`Process Cost ${row.process_cost}`">
				<span class="bulk-chip bulk-chip--ok"><i class="pi pi-check" aria-hidden="true" />Approved · <DocumentLink doctype="YRP Process Cost" :name="row.process_cost" /></span>
				<template #card><dl><dt>Price</dt><dd>{{ priceText }}</dd><dt>Approved by</dt><dd>{{ detail.approved_by || "—" }}</dd><dt>Valid</dt><dd>{{ validText }}</dd></dl></template>
			</HoverCard>
			<HoverCard v-else-if="cost === 'pending' || cost === 'draft'" :title="cost === 'draft' ? 'Draft: not sent for approval' : 'Waiting for approval'">
				<span class="bulk-chip" :class="cost === 'draft' ? 'bulk-chip--draft' : 'bulk-chip--pending'">{{ cost === "draft" ? "Draft" : "Pending approval" }} · <DocumentLink doctype="YRP Process Cost" :name="row.process_cost" /></span>
				<template #card><dl><dt>State</dt><dd>{{ detail.workflow_state || "—" }}</dd><dt>Price</dt><dd>{{ priceText }}</dd><dt>Valid</dt><dd>{{ validText }}</dd></dl><span v-if="!locked && !canSend && !canApproveCost">You cannot send or approve this Process Cost.</span></template>
			</HoverCard>
			<span v-else class="bulk-chip bulk-chip--missing"><i class="pi pi-exclamation-triangle" aria-hidden="true" />Cost missing</span>
			<template v-if="!locked">
				<Button v-if="cost === 'missing'" label="Create Process Cost" icon="pi pi-plus" severity="secondary" outlined size="small" :disabled="busy" @click="emit('create-cost')" />
				<Button v-if="canSend" label="Send for Approval" icon="pi pi-send" severity="secondary" outlined size="small" :disabled="busy" @click="emit('send')" />
				<HoverCard v-if="canApproveCost" align="right" :focusable="false">
					<Button label="Approve" icon="pi pi-check" severity="secondary" outlined size="small" :disabled="busy" @click="emit('approve')" />
					<template #card>You can approve this Process Cost.</template>
				</HoverCard>
			</template>
		</div>

		<div class="bulk-lot__actions">
			<span v-if="calculated" class="bulk-lot__planned"><small>Planned qty</small><b>{{ formatQuantity(row.planned_quantity, unit) }}</b></span>
			<Button v-if="!locked" icon="pi pi-trash" text severity="secondary" :aria-label="`Remove lot ${row.lot}`" :disabled="busy" @click="emit('remove')" />
		</div>

		<div v-if="row.work_order" class="bulk-lot__result">
			<span><em>Work Order</em><DocumentLink doctype="YRP Work Order" :name="row.work_order" /></span>
			<span v-if="row.delivery_challan"><em>DC</em><DocumentLink doctype="YRP Delivery Challan" :name="row.delivery_challan" /><DocumentStatusBadge :label="row.delivery_challan_status || 'Draft'" /></span>
			<HoverCard v-else-if="row.row_status" title="Bundles move in a Cut Panel Movement">
				<span class="bulk-chip bulk-chip--draft"><i class="pi pi-truck" aria-hidden="true" />{{ row.row_status }}</span>
				<template #card>Issue this lot from a Cut Panel Movement; its Delivery Challan is created there.</template>
			</HoverCard>
		</div>
	</article>
</template>

<script setup>
import Button from "primevue/button"
import Menu from "primevue/menu"
import { computed, ref } from "vue"

import DocumentLink from "../../components/common/DocumentLink.vue"
import DocumentStatusBadge from "../../components/documents/DocumentStatusBadge.vue"
import { formatDisplayDate } from "../../utils/dateFormat.js"
import HoverCard from "./HoverCard.vue"
import { canApprove, canSendForApproval, formatQuantity, lotPrintActions, lotPrintNote, plannedUnit, processCostState } from "./bulkWorkOrder.js"

const props = defineProps({
	row: { type: Object, required: true },
	locked: { type: Boolean, default: false },
	flagged: { type: Boolean, default: false },
	busy: { type: Boolean, default: false },
	dirty: { type: Boolean, default: false },
	printable: { type: Boolean, default: true },
})
const emit = defineEmits(["calculate", "details", "print", "create-cost", "send", "approve", "remove"])
const printMenu = ref(null)
const printActions = computed(() => props.printable ? lotPrintActions(props.row, { dirty: props.dirty }) : [])
const printItems = computed(() => printActions.value.map((action) => ({ label: action.label, icon: "pi pi-print", disabled: action.disabled, command: () => emit("print", action.kind) })))
const printNote = computed(() => lotPrintNote(props.row, { dirty: props.dirty }))
const calculated = computed(() => Boolean(props.row.calc_input))
const unit = computed(() => plannedUnit(props.row))
const cost = computed(() => processCostState(props.row))
const detail = computed(() => props.row.process_cost_detail || {})
const canApproveCost = computed(() => canApprove(props.row))
const canSend = computed(() => !canApproveCost.value && canSendForApproval(props.row))
const priceText = computed(() => {
	const { min_price: low, max_price: high } = detail.value
	if (!high) return "—"
	const rupees = (value) => `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
	return low === high ? rupees(high) : `${rupees(low)} – ${rupees(high)}`
})
const validText = computed(() => `${formatDisplayDate(detail.value.from_date)} → ${detail.value.to_date ? formatDisplayDate(detail.value.to_date) : "open"}`)
</script>

<style scoped>
.bulk-lot {
	display: grid;
	grid-template-columns: minmax(180px, 1.2fr) minmax(250px, 1.6fr) minmax(200px, 1.2fr) auto;
	align-items: center;
	gap: 10px 18px;
	padding: 14px 16px;
	border: 1px solid var(--erp-border);
	border-left: 3px solid color-mix(in srgb, var(--erp-accent) 55%, var(--erp-surface));
	border-radius: var(--erp-control-radius);
	background: color-mix(in srgb, var(--erp-surface-soft) 60%, var(--erp-surface));
}
.bulk-lot--flagged { border-color: var(--erp-danger); border-left-color: var(--erp-danger); background: color-mix(in srgb, var(--erp-danger-soft) 45%, var(--erp-surface)); }
.bulk-lot__id { display: grid; min-width: 0; gap: 2px; }
.bulk-lot__id strong { font-size: var(--erp-font-size-body); }
.bulk-lot__id > span { overflow: hidden; color: var(--erp-text); font-size: var(--erp-font-size-caption); text-overflow: ellipsis; white-space: nowrap; }
.bulk-lot__id small { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); }
.bulk-lot__calc, .bulk-lot__cost { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.bulk-lot__summary { display: grid; gap: 1px; line-height: 1.3; }
.bulk-lot__summary strong { color: var(--erp-accent-dark); font-size: var(--erp-font-size-section); font-variant-numeric: tabular-nums; }
.bulk-lot__summary span { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); }
.bulk-lot__summary--empty strong { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); font-style: italic; font-weight: var(--erp-font-weight-medium); }
.bulk-lot__actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.bulk-lot__planned { display: grid; gap: 1px; padding: 4px 10px; border: 1px solid var(--erp-border); border-radius: var(--erp-control-radius); background: var(--erp-surface); }
.bulk-lot__planned small { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); }
.bulk-lot__planned b { font-variant-numeric: tabular-nums; }
.bulk-lot__result { display: flex; flex-wrap: wrap; grid-column: 1 / -1; gap: 8px 22px; padding-top: 10px; border-top: 1px dashed var(--erp-border); font-size: var(--erp-font-size-caption); }
.bulk-lot__result > span { display: inline-flex; align-items: center; gap: 8px; }
.bulk-lot__result em { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); font-style: normal; font-weight: var(--erp-font-weight-semibold); letter-spacing: .04em; text-transform: uppercase; }
.bulk-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; font-size: var(--erp-font-size-caption); font-weight: var(--erp-font-weight-semibold); white-space: nowrap; border: 1px solid transparent; border-radius: var(--erp-pill-radius); }
.bulk-chip i { font-size: .8em; }
.bulk-chip--ok { color: var(--erp-success-text); background: var(--erp-success-soft); }
.bulk-chip--pending { color: var(--erp-attention-text); border-color: var(--erp-attention-border); background: var(--erp-attention-soft); }
.bulk-chip--draft { color: var(--erp-text-secondary); border-color: var(--erp-border); background: var(--erp-surface); }
.bulk-chip--missing { color: var(--erp-danger); background: var(--erp-danger-soft); }
@media (max-width: 1100px) { .bulk-lot { grid-template-columns: minmax(0, 1fr) auto; } .bulk-lot__calc, .bulk-lot__cost { grid-column: 1 / -1; } .bulk-lot__actions { grid-row: 1; grid-column: 2; } }
@media (max-width: 1024px), (pointer: coarse) { .bulk-lot :deep(.p-button) { min-height: 40px; } }
</style>
