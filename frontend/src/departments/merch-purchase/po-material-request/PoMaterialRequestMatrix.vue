<template>
	<div class="pmr-matrix">
		<div class="pmr-matrix__head"><strong>{{ table.cloth_item }}</strong><span>Knitting Program Kg</span></div>
		<div class="erp-table-wrap lot-table-wrap" role="region" tabindex="0" :aria-label="`${table.cloth_item} Knitting Program Kg`">
			<table class="erp-data-table lot-table lot-table--compact">
				<thead>
					<tr>
						<th>Fabric Type</th>
						<th>Dia</th>
						<th v-for="colour in table.colours" :key="colour" class="erp-number" :class="{ 'pmr-matrix__col--on': selected(colour) }">
							<label class="pmr-matrix__pick"><Checkbox :model-value="selected(colour)" binary :disabled="!editable" :aria-label="`Select ${colour}`" @update:model-value="emit('selection', table.cloth_item, rowColour(colour), $event)" />{{ colour }}</label>
						</th>
						<th class="erp-number">Total</th>
					</tr>
				</thead>
				<tbody v-for="group in table.fabric_groups" :key="group.fabric_type">
					<tr v-for="route in group.routes" :key="route.dia">
						<td>{{ group.fabric_type }}</td>
						<td>{{ route.dia }}</td>
						<td v-for="colour in table.colours" :key="colour" class="erp-number" :class="offClass(colour)">{{ route.weights[colour] ? formatKg(route.weights[colour]) : "—" }}</td>
						<td class="erp-number lot-total">{{ formatKg(route.total) }}</td>
					</tr>
					<tr class="pmr-matrix__subtotal">
						<th colspan="2">Total {{ group.fabric_type }}</th>
						<th v-for="colour in table.colours" :key="colour" class="erp-number" :class="offClass(colour)">{{ formatKg(group.colour_totals[colour]) }}</th>
						<th class="erp-number">{{ formatKg(group.total) }}</th>
					</tr>
					<tr class="pmr-matrix__add">
						<th>Add Weight</th>
						<td class="pmr-matrix__hint">Kg, negative reduces</td>
						<td v-for="colour in table.colours" :key="colour" class="erp-number" :class="offClass(colour)">
							<InputNumber
								v-if="editable"
								:model-value="addition(group.fabric_type, colour) || null"
								:use-grouping="false"
								:max-fraction-digits="0"
								placeholder="0"
								:aria-label="`Add Weight ${group.fabric_type} ${colour}`"
								input-class="pmr-matrix__input"
								@input="change(group.fabric_type, colour, $event.value)"
							/>
							<template v-else>{{ formatSignedKg(addition(group.fabric_type, colour)) }}</template>
						</td>
						<th class="erp-number">{{ formatSignedKg(groupAddition(group)) }}</th>
					</tr>
				</tbody>
				<tfoot>
					<tr>
						<th colspan="2">Total</th>
						<th v-for="colour in table.colours" :key="colour" class="erp-number" :class="offClass(colour)">{{ formatKg(table.colour_totals[colour]) }}</th>
						<th class="erp-number">{{ formatKg(table.total) }}</th>
					</tr>
				</tfoot>
			</table>
		</div>
	</div>
</template>

<script setup>
import Checkbox from "primevue/checkbox"
import InputNumber from "primevue/inputnumber"
import { formatKg, formatSignedKg, isColourSelected, rowColour } from "./poMaterialRequestViews.js"

const props = defineProps({
	table: { type: Object, required: true },
	lot: { type: String, required: true },
	clothPrograms: { type: Array, default: () => [] },
	editable: Boolean,
})
const emit = defineEmits(["addition", "selection"])

const selected = (colour) => isColourSelected(props.clothPrograms, props.lot, props.table.cloth_item, colour)
const offClass = (colour) => (selected(colour) ? "" : "pmr-matrix__col--off")

function addition(fabricType, colour) {
	const row = props.clothPrograms.find((program) => program.lot === props.lot && program.cloth_item === props.table.cloth_item
		&& program.fabric_type === fabricType && (program.colour || "") === rowColour(colour))
	return Number(row?.additional_weight) || 0
}
const groupAddition = (group) => props.table.colours.reduce((sum, colour) => sum + addition(group.fabric_type, colour), 0)
const change = (fabricType, colour, value) => emit("addition", props.table.cloth_item, fabricType, rowColour(colour), Math.trunc(Number(value) || 0))
</script>

<style scoped>
.pmr-matrix__head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--erp-space-3); margin: var(--erp-space-4) 0 6px; }
.pmr-matrix__head span, .pmr-matrix__hint { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); font-weight: 400; }
.pmr-matrix__subtotal th { background: var(--erp-surface-muted); }
.pmr-matrix__add :is(th, td) { background: var(--erp-accent-soft); color: var(--erp-accent-ink); }
.pmr-matrix__pick { display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; cursor: pointer; }
.pmr-matrix thead .pmr-matrix__col--on { background: var(--erp-success-soft); color: var(--erp-success); }
.pmr-matrix .pmr-matrix__col--off { opacity: .38; }
.pmr-matrix__add :deep(.pmr-matrix__input) { width: 76px; padding: 4px 6px; text-align: right; }
</style>
