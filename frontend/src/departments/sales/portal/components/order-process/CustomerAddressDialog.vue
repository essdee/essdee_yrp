<script setup>
import { reactive, ref, watch } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"

/** Fusion CustomerAddressDialog: a delivery address for the customer, validated in Fusion's order. */
const props = defineProps({
	defaultTitle: { type: String, default: "" },
	loading: Boolean,
})
const emit = defineEmits(["confirm"])
const open = defineModel("open", { type: Boolean, default: false })

const ADDRESS_TYPES = ["Billing", "Shipping", "Office", "Warehouse"]
const STATES = [
	"Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
	"Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
	"Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
	"Mizoram", "Nagaland", "Odisha", "Other Territory", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
	"Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
]
const error = ref("")
const form = reactive({})

function reset() {
	Object.assign(form, {
		address_title: props.defaultTitle || "",
		address_type: "Shipping",
		address_line1: "",
		address_line2: "",
		city: "",
		state: "",
		pincode: "",
		country: "India",
		phone: "",
		gstin: "",
		is_primary_address: false,
		is_shipping_address: false,
	})
	error.value = ""
}

function submit() {
	if (!form.address_title?.trim()) error.value = "Address Title is required."
	else if (!form.address_line1?.trim()) error.value = "Address Line 1 is required."
	else if (!form.state) error.value = "State is required for GST validation."
	else if (!String(form.pincode || "").trim()) error.value = "Pincode is required."
	else {
		error.value = ""
		emit("confirm", {
			...form,
			address_title: form.address_title.trim(),
			address_line1: form.address_line1.trim(),
			pincode: String(form.pincode).trim(),
			is_primary_address: form.is_primary_address ? 1 : 0,
			is_shipping_address: form.is_shipping_address ? 1 : 0,
		})
	}
}

watch(open, (value) => value && reset(), { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" title="New Delivery Address" size="lg">
		<p class="mb-3 text-sm text-ink-gray-5">Create a delivery address for this customer.</p>
		<div class="grid gap-3 sm:grid-cols-2" data-address-form>
			<Input v-model="form.address_title" label="Address Title" required />
			<Select v-model="form.address_type" label="Address Type" :options="ADDRESS_TYPES" />
			<Input v-model="form.address_line1" label="Address Line 1" required class="sm:col-span-2" />
			<Input v-model="form.address_line2" label="Address Line 2" class="sm:col-span-2" />
			<Input v-model="form.city" label="City" />
			<Select v-model="form.state" label="State" :options="STATES" required />
			<Input v-model="form.pincode" label="Pincode" inputmode="numeric" required />
			<Input v-model="form.phone" label="Phone" inputmode="tel" />
			<Input v-model="form.gstin" label="GSTIN" class="sm:col-span-2" />
			<label class="flex items-center gap-2 text-sm text-ink-gray-7">
				<input id="new-address-primary" v-model="form.is_primary_address" type="checkbox" class="checkbox" />Preferred Billing Address
			</label>
			<label class="flex items-center gap-2 text-sm text-ink-gray-7">
				<input id="new-address-shipping" v-model="form.is_shipping_address" type="checkbox" class="checkbox" />Preferred Shipping Address
			</label>
		</div>
		<p v-if="error" role="alert" class="mt-3 text-sm font-medium text-ink-red-4">{{ error }}</p>
		<template #footer>
			<Button variant="outline" @click="open = false">Cancel</Button>
			<Button variant="solid" :loading="loading" :disabled="loading" @click="submit">Create Address</Button>
		</template>
	</Dialog>
</template>
