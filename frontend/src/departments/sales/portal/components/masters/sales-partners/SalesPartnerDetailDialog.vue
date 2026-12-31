<script setup>
import { computed, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { getSalesPartner, removeSalesPartnerContact, saveSalesPartnerContact } from "@/api/masters"
import FieldGrid from "@/components/detail/FieldGrid.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { useToastStore } from "@/stores/toast"
import ContactList from "../ContactList.vue"
import { getDiscountText, getPartnerFields } from "./sales-partner"

/** Masters > Sales Partners detail: overview, default discounts and contacts; a contact mobile is a portal login. */
const emit = defineEmits(["changed"])
const router = useRouter()
const toast = useToastStore()
const { name, isOpen, close } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getSalesPartner, "Something went wrong")
const isBusy = ref(false)
const canEdit = computed(() => Boolean(data.value?.permissions.can_edit))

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

const saveContact = (values, record) => run(() => saveSalesPartnerContact(name.value, values, record?.name, record?.modified), "Contact saved")
const removeContact = (record) => run(() => removeSalesPartnerContact(name.value, record.name), "Contact removed")
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data?.partner_name || name" icon="users" size="lg">
		<div v-if="isLoading" class="h-[120px] animate-pulse rounded-lg bg-surface-gray-2" aria-busy="true" />
		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<div v-else-if="data" class="flex flex-col gap-4" data-sales-partner-detail>
			<FieldGrid :fields="getPartnerFields(data)" />
			<section class="flex flex-col gap-2" data-section="discounts">
				<h3 class="text-base font-semibold text-ink-gray-9">Default Discounts</h3>
				<p v-if="!data.customer_default_discounts.length" class="text-sm text-ink-gray-5">No default discounts</p>
				<p v-for="(row, index) in data.customer_default_discounts" :key="index" class="text-sm text-ink-gray-7">{{ row.discount_name || row.discount_type }}: {{ getDiscountText(row) }}</p>
			</section>
			<ContactList :contacts="data.contacts" :can-edit="canEdit" :is-busy="isBusy" :save="saveContact" :remove="removeContact" />
		</div>
		<template #footer>
			<Button variant="outline" @click="close">Close</Button>
			<Button v-if="canEdit" variant="solid" @click="router.push({ name: 'sales-partner-edit', params: { name } })"><Icon name="pencil" :size="14" />Edit</Button>
		</template>
	</Dialog>
</template>
