<script setup>
import { computed, ref } from "vue"
import { getCommissionVouchers, getCommissionVouchersCount } from "@/api/agent"
import Button from "@/components/ui/Button.vue"
import Spinner from "@/components/ui/Spinner.vue"
import StatementTable from "./StatementTable.vue"

/** One voucher type counted in a statement, a page at a time; each voucher opens its Desk form. */
const props = defineProps({
	statement: { type: Object, required: true },
	/** An entry of `VOUCHER_LISTS`. */
	list: { type: Object, required: true },
})
const rows = ref([])
const count = ref(0)
const isLoading = ref(false)
const customerNames = computed(() => Object.fromEntries(props.statement.customers.map((row) => [row.customer, row.customer_name])))
const shown = computed(() => rows.value.map((row) => ({ ...row, customer_name: customerNames.value[row.customer] || row.customer })))

async function load() {
	isLoading.value = true
	try {
		// The count is fetched once: a statement's vouchers change only by recalculating, which remounts the list.
		const [page, total] = await Promise.all([getCommissionVouchers(props.statement.name, props.list.voucherType, rows.value.length), rows.value.length ? count.value : getCommissionVouchersCount(props.statement.name, props.list.voucherType)])
		rows.value = [...rows.value, ...page]
		count.value = total
	} catch {
		// the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

load()
</script>

<template>
	<section class="grid min-w-0 content-start gap-2" :data-voucher-list="list.key">
		<h3 class="text-xs font-semibold text-ink-gray-8">{{ list.title }}<template v-if="count"> ({{ count }})</template></h3>
		<div v-if="isLoading && !rows.length" class="grid place-items-center py-10"><Spinner :size="20" class="text-accent" /></div>
		<template v-else>
			<StatementTable :columns="list.columns" :groups="[{ key: list.key, rows: shown }]" :empty-text="list.emptyText" />
			<div v-if="rows.length < count">
				<Button variant="outline" :loading="isLoading" @click="load">Show more ({{ rows.length }} of {{ count }})</Button>
			</div>
		</template>
	</section>
</template>
