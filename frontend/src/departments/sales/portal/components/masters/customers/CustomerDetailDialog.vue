<script setup>
import { computed, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { getCustomer, removeCustomerLink, saveCustomerAddress, saveCustomerContact, setCustomerDisabled } from "@/api/masters"
import CustomerSummaryCard from "@/components/customer/CustomerSummaryCard.vue"
import FieldGrid from "@/components/detail/FieldGrid.vue"
import { formatCurrency } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { useToastStore } from "@/stores/toast"
import LinkedRecordDialog from "./LinkedRecordDialog.vue"
import { getAddressText, getCustomerSections } from "./customer"

/** Masters > Customers detail: overview, tax, selling, credit, addresses and contacts. */
const emit = defineEmits(["changed"])
const router = useRouter()
const toast = useToastStore()
const { name, isOpen, close } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getCustomer, "Something went wrong")
const editing = ref(null)
const isBusy = ref(false)
const canEdit = computed(() => Boolean(data.value?.permissions.can_edit))
const sections = computed(() => (data.value ? getCustomerSections(data.value) : []))

watch(name, (value) => value && load(value), { immediate: true })

async function run(action, message) {
	isBusy.value = true
	try {
		data.value = await action()
		toast.show({ title: message, tone: "success" })
		emit("changed")
		return true
	} catch {
		return false // the call has shown its toast
	} finally {
		isBusy.value = false
	}
}

function toggleDisabled() {
	const disabled = !data.value.disabled
	run(() => setCustomerDisabled(name.value, disabled, data.value.modified), disabled ? "Customer disabled" : "Customer enabled")
}

async function saveLinked(values) {
	const { doctype, record } = editing.value
	const save = doctype === "Address" ? saveCustomerAddress : saveCustomerContact
	if (await run(() => save(name.value, values, record?.name, record?.modified), `${doctype} saved`)) editing.value = null
}

/** Removing unlinks the record from this customer only; a contact with a portal user loses access. */
const removing = ref(null)
const removeMessage = computed(() => {
	const record = removing.value?.record
	if (!record) return ""
	const label = record.address_title || record.full_name || record.name
	return `Remove ${label} from this customer?${record.user ? " This person can log in to the portal for this customer." : ""}`
})

async function confirmRemove() {
	const { doctype, record } = removing.value
	if (await run(() => removeCustomerLink(name.value, doctype, record.name), `${doctype} removed`)) removing.value = null
}
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data?.customer_name || name" icon="users" size="lg">
		<template #header-extra>
			<IndicatorPill v-if="data" :label="data.disabled ? 'Disabled' : 'Enabled'" :color="data.disabled ? 'gray' : 'green'" />
			<IndicatorPill v-if="data" :label="canEdit ? 'Editable' : 'View only'" :color="canEdit ? 'green' : 'gray'" />
		</template>
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[96px] rounded-lg bg-surface-gray-2" />
			<div class="h-[120px] rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-customer-detail>
			<section v-for="section in sections" :key="section.key" class="flex flex-col gap-2" :data-section="section.key">
				<h3 class="text-base font-semibold text-ink-gray-9">{{ section.title }}</h3>
				<FieldGrid :fields="section.fields" />
			</section>

			<section class="flex flex-col gap-2" data-section="credit">
				<h3 class="text-base font-semibold text-ink-gray-9">Credit</h3>
				<CustomerSummaryCard :customer="data.name" />
				<p v-for="limit in data.credit_limits" :key="limit.company" class="text-sm text-ink-gray-6">
					{{ limit.company }}: {{ formatCurrency(limit.credit_limit) }}<span v-if="limit.bypass"> · bypass at sales order</span>
				</p>
			</section>

			<section v-for="kind in ['Address', 'Contact']" :key="kind" class="flex flex-col gap-2" :data-section="kind.toLowerCase()">
				<div class="flex items-center justify-between">
					<h3 class="text-base font-semibold text-ink-gray-9">{{ kind === "Address" ? "Addresses" : "Contacts" }}</h3>
					<Button v-if="canEdit" variant="outline" :disabled="isBusy" @click="editing = { doctype: kind, record: null }">
						<Icon name="plus" :size="14" />Add {{ kind }}
					</Button>
				</div>
				<p v-if="!(kind === 'Address' ? data.addresses : data.contacts).length" class="text-sm text-ink-gray-5">No {{ kind === "Address" ? "addresses" : "contacts" }}</p>
				<ul class="grid gap-2 sm:grid-cols-2">
					<li
						v-for="record in kind === 'Address' ? data.addresses : data.contacts"
						:key="record.name"
						class="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-outline-gray-2 bg-surface-white p-3"
					>
						<div class="min-w-0">
							<p class="truncate font-medium text-ink-gray-9">
								{{ kind === "Address" ? record.address_title || record.name : record.full_name || record.name }}
								<IndicatorPill v-if="record.is_primary_address || record.is_primary_contact" label="Primary" color="blue" class="ml-1" />
							</p>
							<p v-if="kind === 'Address'" class="text-sm text-ink-gray-6">{{ getAddressText(record) || "-" }}</p>
							<p v-else class="text-sm text-ink-gray-6">{{ [record.designation, record.mobile_no, record.email_id].filter(Boolean).join(" · ") || "-" }}</p>
							<p v-if="record.user" class="text-xs text-ink-orange-3">Can log in to the portal</p>
						</div>
						<div v-if="canEdit" class="flex shrink-0 gap-1">
							<Button variant="ghost" :aria-label="`Edit ${kind}`" :disabled="isBusy" @click="editing = { doctype: kind, record }"><Icon name="pencil" :size="14" /></Button>
							<Button variant="ghost" :aria-label="`Remove ${kind}`" :disabled="isBusy" @click="removing = { doctype: kind, record }"><Icon name="trash" :size="14" /></Button>
						</div>
					</li>
				</ul>
			</section>
		</div>
		<template #footer>
			<Button variant="outline" @click="close">Close</Button>
			<template v-if="data && canEdit">
				<Button variant="outline" :loading="isBusy" @click="toggleDisabled">{{ data.disabled ? "Enable" : "Disable" }}</Button>
				<Button variant="solid" @click="router.push({ name: 'customer-edit', params: { name } })"><Icon name="pencil" :size="14" />Edit</Button>
			</template>
		</template>
	</Dialog>
	<Dialog :open="Boolean(removing)" :title="`Remove ${removing?.doctype ?? ''}`" @update:open="(open) => !open && (removing = null)">
		<p class="text-sm text-ink-gray-7">{{ removeMessage }}</p>
		<template #actions>
			<Button variant="outline" @click="removing = null">Cancel</Button>
			<Button variant="danger" :loading="isBusy" @click="confirmRemove">Remove</Button>
		</template>
	</Dialog>
	<LinkedRecordDialog
		v-if="editing"
		:doctype="editing.doctype"
		:record="editing.record"
		:is-saving="isBusy"
		@save="saveLinked"
		@close="editing = null"
	/>
</template>
