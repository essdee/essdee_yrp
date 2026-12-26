<script setup>
import { computed, reactive, ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import { createCommissionStatement } from "@/api/agent"
import Button from "@/components/ui/Button.vue"
import DateInput from "@/components/ui/DateInput.vue"
import Dialog from "@/components/ui/Dialog.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import { getPeriodError, getToday } from "./commission-statement"

/** Agent > Commission > Calculate: one or more Sales Partners and a date range make one draft statement, which then opens. */
const emit = defineEmits(["changed"])
const route = useRoute()
const router = useRouter()
const salesPartners = ref([])
const period = reactive({ from_date: "", to_date: "" })
const isSaving = ref(false)
const open = computed({ get: () => true, set: (value) => !value && close() })
const today = getToday()
const periodError = computed(() => (period.from_date && period.to_date ? getPeriodError(period, today) : ""))
const canCalculate = computed(() => salesPartners.value.length > 0 && !getPeriodError(period, today))

function close() {
	router.replace({ name: "agent", query: route.query })
}

async function calculate() {
	isSaving.value = true
	try {
		const statement = await createCommissionStatement(salesPartners.value, period)
		emit("changed")
		await router.replace({ name: "commission-statement", params: { name: statement.name } })
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="Calculate Commission" icon="percent" size="form" :persistent="isSaving">
		<fieldset class="grid gap-3" :disabled="isSaving" data-commission-calculate>
			<MultiLinkInput v-model="salesPartners" doctype="Sales Partner" label="Sales Partners" placeholder="Select one or more" />
			<div class="grid grid-cols-2 gap-3">
				<DateInput v-model="period.from_date" label="From Date" :max="period.to_date || today" required />
				<DateInput v-model="period.to_date" label="To Date" :min="period.from_date" :max="today" required />
			</div>
			<p v-if="periodError" class="text-xs text-ink-red-4" role="alert">{{ periodError }}</p>
			<p class="text-xs text-ink-gray-5">Sales Invoices and journal entries of the customers of all the selected Sales Partners posted in these dates are counted; the period cannot go past today. The statement is calculated in the background and stays a draft until it is approved.</p>
		</fieldset>
		<template #footer>
			<Button variant="outline" :disabled="isSaving" @click="close">Cancel</Button>
			<Button variant="solid" :loading="isSaving" :disabled="!canCalculate" @click="calculate">Calculate</Button>
		</template>
	</Dialog>
</template>
