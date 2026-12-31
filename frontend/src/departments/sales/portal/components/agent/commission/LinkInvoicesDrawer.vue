<script setup>
import { computed, reactive, ref, watch } from "vue"
import { getCommissionLinkableInvoices } from "@/api/agent"
import { formatCurrency, formatDate } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import DateInput from "@/components/ui/DateInput.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import { getSelectionError, searchAgents } from "./commission-statement"

/** Side drawer of a statement: find its sales agents' unlinked Purchase Invoices and link the chosen ones.
 * Nothing is listed until the filters are applied. */
const props = defineProps({
	statement: { type: Object, required: true },
	linking: Boolean,
})
const emit = defineEmits(["link"])
const open = defineModel("open", { type: Boolean, default: false })

const filters = reactive({ supplier: "", from_date: "", to_date: "", search: "" })
const invoices = ref([])
const selected = ref([])
const isLoading = ref(false)
const hasSearched = ref(false)
const error = computed(() => getSelectionError(props.statement, invoices.value, selected.value))

async function search() {
	isLoading.value = true
	try {
		invoices.value = await getCommissionLinkableInvoices(props.statement.name, filters)
		selected.value = selected.value.filter((name) => invoices.value.some((row) => row.name === name))
		hasSearched.value = true
	} catch {
		// the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

function clear() {
	Object.assign(filters, { supplier: "", from_date: "", to_date: "", search: "" })
	invoices.value = []
	selected.value = []
	hasSearched.value = false
}

watch(open, (value) => value && clear())
</script>

<template>
	<Dialog v-model:open="open" title="Link Purchase Invoices" size="drawer" description="Submitted invoices of this statement's sales agents" :persistent="linking">
		<form class="flex flex-col gap-3 [--control-height:42px]" novalidate data-commission-link @submit.prevent="search">
			<LinkInput v-model="filters.supplier" doctype="Supplier" label="Sales Agent" placeholder="All sales agents" :search="(text) => searchAgents(statement, text)" />
			<div class="grid grid-cols-2 gap-3">
				<DateInput v-model="filters.from_date" label="From Date" :max="filters.to_date" />
				<DateInput v-model="filters.to_date" label="To Date" :min="filters.from_date" />
			</div>
			<Input v-model="filters.search" label="Invoice or Bill No" icon="search" />
			<div class="flex gap-2">
				<Button variant="outline" class="flex-1" @click="clear">Clear</Button>
				<Button variant="solid" type="submit" class="flex-[1.4]" :loading="isLoading">Apply Filters</Button>
			</div>
		</form>

		<p v-if="!hasSearched" class="py-8 text-center text-sm text-ink-gray-5" data-link-hint>Press Apply Filters to list the Purchase Invoices</p>
		<p v-else-if="!invoices.length" class="py-8 text-center text-sm text-ink-gray-5">No Purchase Invoice to link</p>
		<ul v-else class="mt-4 flex flex-col divide-y divide-outline-gray-1 rounded-lg border border-outline-gray-2">
			<li v-for="invoice in invoices" :key="invoice.name">
				<label class="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-surface-gray-1">
					<input v-model="selected" type="checkbox" :value="invoice.name" class="mt-1 size-4 accent-accent" :disabled="linking" />
					<span class="min-w-0 flex-1">
						<span class="block truncate text-sm font-medium text-ink-gray-9">{{ invoice.name }}</span>
						<span class="block truncate text-xs text-ink-gray-5">{{ invoice.supplier_name || invoice.supplier }} · {{ formatDate(invoice.posting_date) }}<template v-if="invoice.bill_no"> · {{ invoice.bill_no }}</template></span>
					</span>
					<span class="shrink-0 text-right">
						<span class="block text-sm text-ink-gray-9 tabular-nums">{{ formatCurrency(invoice.base_net_total) }}</span>
						<span class="block text-xs text-ink-gray-5">before tax</span>
					</span>
				</label>
			</li>
		</ul>
		<p v-if="error" class="mt-2 text-xs text-ink-red-4" role="alert">{{ error }}</p>

		<template #actions>
			<Button variant="outline" class="flex-1" :disabled="linking" @click="open = false">Cancel</Button>
			<Button variant="solid" class="flex-[1.4]" :loading="linking" :disabled="!selected.length || Boolean(error)" @click="emit('link', selected)">Link {{ selected.length || "" }} Invoice{{ selected.length === 1 ? "" : "s" }}</Button>
		</template>
	</Dialog>
</template>
