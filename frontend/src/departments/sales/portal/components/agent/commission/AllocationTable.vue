<script setup>
import { computed, reactive, watch } from "vue"
import { formatCurrency } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import { fromAgents, getAgentBalance, getAllocationChanges, getAllocationError, getUnallocated } from "./commission-statement"

/** A statement's sales agents: the commission calculated for each and the amount allocated, which can be
 * moved among them while the statement is editable, never below what is settled. The total commission
 * never changes. */
const props = defineProps({
	statement: { type: Object, required: true },
	editable: Boolean,
	saving: Boolean,
})
const emit = defineEmits(["save", "dirty"])

const form = reactive({})
const changes = computed(() => getAllocationChanges(props.statement, form))
const isDirty = computed(() => Object.keys(changes.value).length > 0)
const error = computed(() => getAllocationError(props.statement, form))
const unallocated = computed(() => getUnallocated(props.statement, form))
const head = "h-8 border-b border-outline-gray-2 bg-surface-gray-2 px-3 font-normal whitespace-nowrap text-ink-gray-5"
const cell = "border-b border-outline-gray-1 px-3 py-1.5 whitespace-nowrap text-ink-gray-8"
const amount = "text-right tabular-nums"
const foot = "bg-surface-gray-1 px-3 py-2 whitespace-nowrap text-ink-gray-8"

function reset() {
	for (const key of Object.keys(form)) delete form[key]
	Object.assign(form, fromAgents(props.statement))
}

watch(() => props.statement, reset, { immediate: true })
watch(isDirty, (value) => emit("dirty", value), { immediate: true })
</script>

<template>
	<p v-if="!statement.agents.length" class="py-10 text-center text-sm text-ink-gray-5">No sales agent is linked to this Sales Partner</p>
	<div v-else class="flex flex-col gap-2" data-commission-allocation>
		<div class="overflow-x-auto rounded-lg border border-outline-gray-2">
			<table class="w-full border-separate border-spacing-0 text-sm">
				<thead>
					<tr>
						<th scope="col" :class="head" class="text-left">Sales Agent</th>
						<th scope="col" :class="[head, amount]">Calculated</th>
						<th scope="col" :class="[head, amount]">Allocated</th>
						<th scope="col" :class="[head, amount]">Settled</th>
						<th scope="col" :class="[head, amount]">Balance</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in statement.agents" :key="row.supplier" :data-agent-row="row.supplier">
						<td :class="cell">{{ row.supplier_name || row.supplier }}</td>
						<td :class="[cell, amount]" class="text-ink-gray-5">{{ formatCurrency(row.calculated_amount) }}</td>
						<td :class="[cell, amount]">
							<input
								v-if="editable"
								v-model.number="form[row.supplier]"
								type="number"
								:min="row.settled_amount || 0"
								step="any"
								:aria-label="`Allocated to ${row.supplier_name || row.supplier}`"
								:disabled="saving"
								class="h-8 w-32 rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-right text-sm tabular-nums focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1"
							/>
							<template v-else>{{ formatCurrency(row.allocated_amount) }}</template>
						</td>
						<td :class="[cell, amount]">{{ formatCurrency(row.settled_amount) }}</td>
						<td :class="[cell, amount]">{{ formatCurrency(getAgentBalance(row, form)) }}</td>
					</tr>
				</tbody>
				<tfoot>
					<tr v-if="unallocated" data-unallocated>
						<td :class="foot" colspan="2">Unallocated</td>
						<td :class="[foot, amount, unallocated < 0 && 'text-ink-red-4']">{{ formatCurrency(unallocated) }}</td>
						<td :class="foot" colspan="2" />
					</tr>
					<tr data-total>
						<td :class="foot" class="font-semibold" colspan="2">Total Commission</td>
						<td :class="[foot, amount]" class="font-semibold">{{ formatCurrency(statement.total_commission) }}</td>
						<td :class="[foot, amount]" class="font-semibold">{{ formatCurrency(statement.settled_amount) }}</td>
						<td :class="[foot, amount]" class="font-semibold">{{ formatCurrency(statement.total_commission - statement.settled_amount) }}</td>
					</tr>
				</tfoot>
			</table>
		</div>
		<p v-if="editable && isDirty && error" class="text-xs text-ink-red-4" role="alert">{{ error }}</p>
		<div v-if="editable && isDirty" class="flex justify-end gap-2">
			<Button variant="outline" :disabled="saving" @click="reset">Reset</Button>
			<Button variant="solid" :loading="saving" :disabled="Boolean(error)" @click="emit('save', changes)">Save Allocation</Button>
		</div>
	</div>
</template>
