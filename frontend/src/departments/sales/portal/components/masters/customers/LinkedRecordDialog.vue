<script setup>
import { computed, reactive } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import { ADDRESS_TYPES, getLinkedForm } from "./customer"

/** Add or edit one Address or Contact of a customer. */
const props = defineProps({
	doctype: { type: String, required: true },
	record: { type: Object, default: null },
	isSaving: Boolean,
})
const emit = defineEmits(["save", "close"])

const form = reactive(getLinkedForm(props.doctype, props.record ?? {}))
const isAddress = computed(() => props.doctype === "Address")
const title = computed(() => `${props.record ? "Edit" : "Add"} ${props.doctype}`)
const isValid = computed(() => (isAddress.value ? form.address_line1 && form.city && form.country : form.first_name))
</script>

<template>
	<Dialog :open="true" :title="title" @update:open="(open) => !open && emit('close')">
		<form class="grid gap-3 sm:grid-cols-2" @submit.prevent="emit('save', { ...form })">
			<template v-if="isAddress">
				<Input v-model="form.address_title" label="Address Title" />
				<Select v-model="form.address_type" label="Address Type" :options="ADDRESS_TYPES" required />
				<Input v-model="form.address_line1" label="Address Line 1" required class="sm:col-span-2" />
				<Input v-model="form.address_line2" label="Address Line 2" class="sm:col-span-2" />
				<Input v-model="form.city" label="City" required />
				<Input v-model="form.state" label="State" />
				<LinkInput v-model="form.country" doctype="Country" label="Country" required />
				<Input v-model="form.pincode" label="Pincode" />
				<Input v-model="form.phone" label="Phone" type="tel" />
				<Input v-model="form.email_id" label="Email" type="email" />
				<Input v-model="form.gstin" label="GSTIN" />
			</template>
			<template v-else>
				<Input v-model="form.first_name" label="First Name" required />
				<Input v-model="form.last_name" label="Last Name" />
				<Input v-model="form.designation" label="Designation" />
				<Input v-model="form.mobile_no" label="Mobile" type="tel" />
				<Input v-model="form.email_id" label="Email" type="email" class="sm:col-span-2" />
			</template>
		</form>
		<template #actions>
			<Button variant="outline" @click="emit('close')">Cancel</Button>
			<Button variant="solid" :loading="isSaving" :disabled="!isValid" @click="emit('save', { ...form })">Save</Button>
		</template>
	</Dialog>
</template>
