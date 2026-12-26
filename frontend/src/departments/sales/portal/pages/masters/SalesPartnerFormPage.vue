<script setup>
import { computed, reactive, ref, watch } from "vue"
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router"
import { createSalesPartner, getSalesPartner, updateSalesPartner } from "@/api/masters"
import { DISCOUNTS, DISCOUNT_TYPES, fromPartner, getChanges, newDiscount, validatePartner } from "@/components/masters/sales-partners/sales-partner"
import PageHeader from "@/components/layout/PageHeader.vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { useToastStore } from "@/stores/toast"

/** New Sales Partner, or edit of its fields and default discounts. Contacts are edited on the detail dialog. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const form = reactive(fromPartner())
const baseline = ref(fromPartner())
const errors = ref({})
const loaded = ref(null)
const isLoading = ref(false)
const isSaving = ref(false)

const isNew = computed(() => fromSalesRouteName(route.name) === "sales-partner-new")
const title = computed(() => (isNew.value ? "New Sales Partner" : loaded.value?.partner_name || route.params.name))
const changes = computed(() => getChanges(form, baseline.value))
const isDirty = computed(() => Object.keys(changes.value).length > 0)
const card = "rounded-lg border border-outline-gray-2 bg-surface-cards p-4"
const toList = () => router.push({ name: "masters", query: { tab: "sales_partners" } })

async function load() {
	if (isNew.value) return
	isLoading.value = true
	try {
		loaded.value = await getSalesPartner(route.params.name)
		Object.assign(form, fromPartner(loaded.value))
		baseline.value = fromPartner(loaded.value)
	} catch {
		toList() // the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

watch(() => route.params.name, load, { immediate: true })

async function save() {
	errors.value = validatePartner(form)
	if (Object.keys(errors.value).length) return toast.show({ title: Object.values(errors.value)[0], tone: "warning" })
	isSaving.value = true
	try {
		const saved = isNew.value ? await createSalesPartner({ ...form }) : await updateSalesPartner(loaded.value.name, changes.value, loaded.value.modified)
		baseline.value = fromPartner(form)
		toast.show({ title: isNew.value ? "Sales Partner created" : "Sales Partner saved", tone: "success" })
		await router.push({ name: "sales-partners-detail", params: { name: saved.name } })
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}

onBeforeRouteLeave(() => !isDirty.value || window.confirm("You have unsaved changes. Leave without saving?"))
</script>

<template>
	<section class="flex min-h-full flex-col" data-sales-partner-form>
		<PageHeader :title="title" back-label="Back to sales partners" @back="toList">
			<template #subtitle><p class="truncate text-xs text-ink-gray-5">Masters · Sales Partners</p></template>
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
						<Input v-model="form.partner_name" label="Sales Partner Name" required :error="errors.partner_name" />
						<LinkInput v-model="form.partner_type" doctype="Sales Partner Type" label="Partner Type" />
						<LinkInput v-model="form.territory" doctype="Territory" label="Territory" required />
						<Input v-model.number="form.commission_rate" label="Commission Rate (%)" type="number" min="0" />
						<LinkInput v-model="form.custom_default_price_list" doctype="Price List" label="Default Price List" query-key="selling" />
					</div>
				</section>
				<section :class="card" data-section="discounts">
					<div class="mb-3 flex items-center justify-between">
						<h2 class="text-base font-semibold text-ink-gray-9">Default Discounts</h2>
						<Button variant="ghost" aria-label="Add Discount" @click="form[DISCOUNTS].push(newDiscount())"><Icon name="plus" :size="14" /></Button>
					</div>
					<p v-if="!form[DISCOUNTS].length" class="text-sm text-ink-gray-5">No default discounts</p>
					<div v-for="(row, index) in form[DISCOUNTS]" :key="index" class="grid items-end gap-3 border-t border-outline-gray-1 py-2 md:grid-cols-[1fr_1fr_8rem_auto]" data-discount-row>
						<Select v-model="row.discount_type" label="Type" :options="DISCOUNT_TYPES" />
						<Input v-model="row.discount_name" label="Name" />
						<Input v-if="row.discount_type === 'Actual'" v-model.number="row.discount_amount" label="Amount" type="number" min="0" />
						<Input v-else v-model.number="row.discount_percentage" label="Percent" type="number" min="0" />
						<Button variant="ghost" aria-label="Remove Discount" @click="form[DISCOUNTS].splice(index, 1)"><Icon name="trash" :size="14" /></Button>
					</div>
				</section>
			</fieldset>
		</div>
	</section>
</template>
