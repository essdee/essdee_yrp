<script setup>
import { computed, reactive, ref, watch } from "vue"
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router"
import { createCustomer, getCustomer, updateCustomer } from "@/api/masters"
import {
	CUSTOMER_TYPES,
	GST_CATEGORIES,
	fromCustomer,
	getChanges,
	getNewValues,
	newCustomerForm,
	validateCustomer,
} from "@/components/masters/customers/customer"
import PageHeader from "@/components/layout/PageHeader.vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { useToastStore } from "@/stores/toast"

/** New customer, or edit of the fields the server lets this user change. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const form = reactive(newCustomerForm())
const baseline = ref(fromCustomer(form))
const errors = ref({})
const loaded = ref(null)
const isLoading = ref(false)
const isSaving = ref(false)

const isNew = computed(() => fromSalesRouteName(route.name) === "customer-new")
const title = computed(() => (isNew.value ? "New Customer" : loaded.value?.customer_name || route.params.name))
const changes = computed(() => getChanges(form, baseline.value))
const isDirty = computed(() => Object.keys(changes.value).length > 0)
const canEditSalesPartner = computed(() => isNew.value || Boolean(loaded.value?.permissions.can_edit_sales_partner))
const card = "rounded-lg border border-outline-gray-2 bg-surface-cards p-4"

async function load() {
	if (isNew.value) return
	isLoading.value = true
	try {
		loaded.value = await getCustomer(route.params.name)
		Object.assign(form, fromCustomer(loaded.value))
		baseline.value = fromCustomer(loaded.value)
	} catch {
		router.replace({ name: "masters" }) // the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

watch(() => route.params.name, load, { immediate: true })

function openDetail(name) {
	return router.push({ name: "customers-detail", params: { name } })
}

async function save() {
	errors.value = validateCustomer(form)
	if (Object.keys(errors.value).length) return toast.show({ title: Object.values(errors.value)[0], tone: "warning" })
	isSaving.value = true
	try {
		const saved = isNew.value
			? await createCustomer(getNewValues(form))
			: await updateCustomer(loaded.value.name, changes.value, loaded.value.modified)
		baseline.value = fromCustomer(form)
		toast.show({ title: isNew.value ? "Customer created" : "Customer saved", tone: "success" })
		await openDetail(saved.name)
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}

onBeforeRouteLeave(() => !isDirty.value || window.confirm("You have unsaved changes. Leave without saving?"))
</script>

<template>
	<section class="flex min-h-full flex-col" data-customer-form>
		<PageHeader :title="title" back-label="Back to customers" @back="router.push({ name: 'masters' })">
			<template #subtitle><p class="truncate text-xs text-ink-gray-5">Masters · Customers</p></template>
			<template #actions>
				<Button variant="solid" :loading="isSaving" :disabled="isLoading || !isDirty" @click="save"><Icon name="save" :size="14" />Save</Button>
			</template>
		</PageHeader>

		<div v-if="isLoading" class="grid flex-1 place-items-center py-16"><Spinner :size="24" class="text-accent" /></div>
		<div v-else class="flex-1 bg-surface-gray-1 p-3">
			<fieldset class="mx-auto grid w-full max-w-5xl min-w-0 gap-3" :disabled="isSaving">
				<section :class="card" data-section="overview">
					<h2 class="mb-3 text-base font-semibold text-ink-gray-9">Overview</h2>
					<div class="grid gap-3 md:grid-cols-2">
						<Input v-model="form.customer_name" label="Customer Name" required :error="errors.customer_name" />
						<Select v-model="form.customer_type" label="Customer Type" :options="CUSTOMER_TYPES" required />
						<LinkInput v-model="form.customer_group" doctype="Customer Group" label="Customer Group" query-key="leaf" />
						<LinkInput v-model="form.territory" doctype="Territory" label="Territory" query-key="leaf" />
						<LinkInput v-model="form.default_sales_partner" doctype="Sales Partner" label="Sales Partner" :disabled="!canEditSalesPartner" />
						<Input v-model="form.city" label="City" />
						<Input v-model="form.transport" label="Transport" />
						<Input v-model="form.goods_destination" label="Goods Destination" />
					</div>
				</section>
				<section :class="card" data-section="tax">
					<h2 class="mb-3 text-base font-semibold text-ink-gray-9">Tax</h2>
					<div class="grid gap-3 md:grid-cols-2">
						<Select v-model="form.gst_category" label="GST Category" :options="GST_CATEGORIES" required />
						<Input v-model="form.gstin" label="GSTIN" />
						<Input v-model="form.pan" label="PAN" />
						<LinkInput v-model="form.tax_category" doctype="Tax Category" label="Tax Category" />
						<label class="flex items-center gap-2 text-sm text-ink-gray-8">
							<input v-model="form.exempt_from_sales_tax" type="checkbox" :true-value="1" :false-value="0" class="checkbox" />
							Exempt from Sales Tax
						</label>
					</div>
				</section>
				<section :class="card" data-section="selling">
					<h2 class="mb-3 text-base font-semibold text-ink-gray-9">Selling</h2>
					<div class="grid gap-3 md:grid-cols-2">
						<LinkInput v-model="form.default_price_list" doctype="Price List" label="Price List" query-key="selling" />
						<LinkInput v-model="form.payment_terms" doctype="Payment Terms Template" label="Payment Terms" />
						<LinkInput v-model="form.terms_and_condition" doctype="YRP Terms and Condition" label="Terms and Condition" />
						<Input v-model.number="form.cd_days" label="CD Days" type="number" min="0" />
						<Textarea v-model="form.standing_instruction" label="Standing Instruction" class="md:col-span-2" />
					</div>
				</section>
				<p class="text-xs text-ink-gray-5">Credit limits are changed in the desk by accounts.</p>
			</fieldset>
		</div>
	</section>
</template>
