<template>
	<Dialog :visible="visible" modal :closable="!busy" :dismissable-mask="false" header="Confirm yarn" class="erp-dialog--md" @update:visible="emit('update:visible', $event)">
		<template v-if="lot">
			<div class="pmr-dialog-heading"><strong>Confirm yarn for {{ lot.lot }}</strong><span class="pmr-muted">({{ index + 1 }} of {{ lots.length }})</span><div class="pmr-steps" aria-label="Lot confirmation progress"><span v-for="(row, step) in lots" :key="row.lot" :class="{ 'pmr-step--active': step <= index }" /></div></div>
			<p class="pmr-muted">{{ lot.item }}</p>
			<PoMaterialRequestYarnTable :rows="yarns.filter((item) => item.lot === lot.lot)" :label="`Yarn for ${lot.lot}`" />
			<h3>Add Weight written to this Lot’s Cloth Program</h3>
			<ul v-if="additions.length"><li v-for="row in additions" :key="`${row.cloth_item}-${row.fabric_type}-${row.colour}`">{{ row.cloth_item }} · {{ row.fabric_type }} · {{ row.colour || 'No Colour' }}: <strong>{{ formatSignedKg(row.additional_weight) }} Kg</strong></li></ul><span v-else class="pmr-muted">No Add Weight.</span>
		</template>
		<template #footer><Button label="Cancel" severity="secondary" text :disabled="busy" @click="emit('update:visible', false)" /><Button :label="index + 1 === lots.length ? 'Confirm & Submit' : 'Confirm & Next'" icon="pi pi-check" :loading="busy" @click="emit('confirm')" /></template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import { computed } from "vue"
import PoMaterialRequestYarnTable from "./PoMaterialRequestYarnTable.vue"
import { additionRows, formatSignedKg } from "./poMaterialRequestViews.js"

const props = defineProps({ visible: Boolean, busy: Boolean, lots: { type: Array, default: () => [] }, index: { type: Number, default: 0 }, values: { type: Object, default: () => ({}) }, yarns: { type: Array, default: () => [] } })
const emit = defineEmits(["update:visible", "confirm"])
const lot = computed(() => props.lots[props.index])
const additions = computed(() => lot.value ? additionRows(props.values, lot.value.lot) : [])
</script>

<style scoped>
.pmr-dialog-heading { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.pmr-muted { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
.pmr-steps { display: flex; gap: 6px; margin-left: auto; }
.pmr-steps span { width: 8px; height: 8px; border-radius: 50%; background: var(--erp-border-strong); }
.pmr-steps .pmr-step--active { background: var(--erp-accent); }
h3 { margin: var(--erp-space-4) 0 6px; font-size: var(--erp-font-size-table); }
</style>
