<script setup>
import { computed, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { createSalesPerson, getSalesPerson, updateSalesPerson } from "@/api/sales-rep"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { useToastStore } from "@/stores/toast"
import { fromPerson, getChanges, getCustomerQuery } from "./sales-person"

/** Sales Representative > Sales Person: New Sales Person, or edit of one, as a dialog over the tab. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const form = reactive(fromPerson())
const baseline = ref(fromPerson())
const loaded = ref(null)
const isSaving = ref(false)
const name = computed(() => (fromSalesRouteName(route.name) === "sales-person-edit" ? String(route.params.name) : ""))
const changes = computed(() => getChanges(form, baseline.value))
const isValid = computed(() => Boolean(form.sales_person_name.trim() && (form.is_group || form.yrp_sales_partner)))
const open = computed({ get: () => true, set: (value) => !value && close() })

function close(person = name.value) {
	router.replace({ name: "sales-representative", query: { tab: "sales_person", ...(person ? { document: person } : {}) } })
}

watch(
	name,
	async (value) => {
		if (!value) return
		try {
			loaded.value = await getSalesPerson(value)
			Object.assign(form, fromPerson(loaded.value))
			baseline.value = fromPerson(loaded.value)
		} catch {
			close("") // the call has shown its toast
		}
	},
	{ immediate: true },
)

async function save() {
	isSaving.value = true
	try {
		const saved = name.value ? await updateSalesPerson(name.value, changes.value, loaded.value.modified) : await createSalesPerson({ ...form })
		toast.show({ title: name.value ? "Sales Person saved" : "Sales Person created", tone: "success" })
		close(saved.name)
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" :title="name ? `Edit ${loaded?.sales_person_name ?? name}` : 'New Sales Person'" icon="userCheck">
		<form class="grid gap-3 sm:grid-cols-2" data-sales-person-form @submit.prevent="save">
			<Input v-model="form.sales_person_name" label="Sales Person Name" required class="sm:col-span-2" />
			<LinkInput v-model="form.parent_sales_person" doctype="Sales Person" label="Parent Sales Person" :filters="{ is_group: 1 }" />
			<Input v-model="form.hrms_id" label="HRMS ID" autocomplete="off" />
			<LinkInput v-model="form.yrp_sales_partner" doctype="Sales Partner" label="Sales Partner" :required="!form.is_group" />
			<div class="flex items-end gap-4 pb-2 text-sm text-ink-gray-8">
				<label class="flex items-center gap-2"><input v-model="form.is_group" type="checkbox" :true-value="1" :false-value="0" class="checkbox" />Is Group</label>
				<label class="flex items-center gap-2"><input v-model="form.enabled" type="checkbox" :true-value="1" :false-value="0" class="checkbox" />Enabled</label>
			</div>
			<MultiLinkInput
				v-if="!form.is_group"
				v-model="form.yrp_customers"
				doctype="Customer"
				label="Assigned Customers"
				:get-query="getCustomerQuery"
				:values="form"
				class="sm:col-span-2"
			/>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="close()">Cancel</Button>
			<Button variant="solid" :loading="isSaving" :disabled="!isValid || (name && !Object.keys(changes).length)" @click="save">Save</Button>
		</template>
	</Dialog>
</template>
