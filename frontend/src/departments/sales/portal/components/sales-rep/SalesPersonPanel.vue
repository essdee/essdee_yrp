<script setup>
import { ref, watch } from "vue"
import { RouterLink } from "vue-router"
import { getSalesPerson, removeSalesPersonContact, saveSalesPersonContact } from "@/api/sales-rep"
import IconButton from "@/components/common/IconButton.vue"
import ContactList from "@/components/masters/ContactList.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useToastStore } from "@/stores/toast"

/** Sales Person master for a Retail Manager: HRMS ID, status, partner, customers and contacts, with Edit. */
const props = defineProps({ name: { type: String, required: true } })
const toast = useToastStore()
const person = ref(null)
const isBusy = ref(false)

watch(
	() => props.name,
	async (name) => {
		person.value = null
		person.value = await getSalesPerson(name).catch(() => null) // the call has shown its toast
	},
	{ immediate: true },
)

async function run(action, message) {
	isBusy.value = true
	try {
		person.value = await action()
		toast.show({ title: message, tone: "success" })
		return true
	} catch {
		return false // the call has shown its toast
	} finally {
		isBusy.value = false
	}
}

const saveContact = (values, record) => run(() => saveSalesPersonContact(props.name, values, record?.name, record?.modified), "Contact saved")
const removeContact = (record) => run(() => removeSalesPersonContact(props.name, record.name), "Contact removed")
</script>

<template>
	<section v-if="person?.permissions.can_manage" class="flex flex-col gap-3 rounded-xl border border-outline-gray-2 bg-surface-cards p-4" data-sales-person-panel>
		<div class="flex items-center justify-between gap-2">
			<div class="flex items-center gap-2">
				<h3 class="font-semibold">Sales Person</h3>
				<IndicatorPill :label="person.enabled ? 'Enabled' : 'Disabled'" :color="person.enabled ? 'green' : 'gray'" />
			</div>
			<IconButton :as="RouterLink" :to="{ name: 'sales-person-edit', params: { name } }" icon="pencil" label="Edit Sales Person" variant="ghost" />
		</div>
		<dl class="grid gap-2 text-sm sm:grid-cols-3">
			<div><dt class="text-ink-gray-5">HRMS ID</dt><dd class="text-ink-gray-9">{{ person.hrms_id || "-" }}</dd></div>
			<div><dt class="text-ink-gray-5">Sales Partner</dt><dd class="text-ink-gray-9">{{ person.yrp_sales_partner || "-" }}</dd></div>
			<div><dt class="text-ink-gray-5">Assigned Customers</dt><dd class="text-ink-gray-9">{{ person.yrp_customers.length }}</dd></div>
		</dl>
		<ContactList :contacts="person.contacts" :can-edit="true" :is-busy="isBusy" :save="saveContact" :remove="removeContact" />
	</section>
</template>
