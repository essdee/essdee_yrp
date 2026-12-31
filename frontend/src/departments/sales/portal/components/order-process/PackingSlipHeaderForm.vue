<script setup>
import { computed } from "vue"
import { searchTransports } from "@/api/orders"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { searchDispatchLocations } from "./api"

/** Fusion PackingSlipHeaderForm: the identity section (address, deliver to, price list) or logistics.
 * As in Fusion, Transport and Packing Team show no asterisk; Finish still requires them. */
const props = defineProps({
	section: { type: String, required: true, validator: (value) => ["identity", "logistics"].includes(value) },
	customer: { type: String, default: "" },
	priceListEditable: Boolean,
	/** Inline required-field messages by field, as Fusion's form validation shows them. */
	errors: { type: Object, default: () => ({}) },
	/** The customer's sales partner: Schemes offer only those mapped to it. */
	salesPartner: { type: String, default: "" },
	suggestionsLoading: Boolean,
})
const emit = defineEmits(["address-create", "transport-suggestions"])
const address = defineModel("address", { type: String, default: "" })
const deliverTo = defineModel("deliverTo", { type: String, default: "" })
const priceList = defineModel("priceList", { type: String, default: "" })
const transport = defineModel("transport", { type: String, default: "" })
const comments = defineModel("comments", { type: String, default: "" })
const disableCarton = defineModel("disableCarton", { type: Boolean, default: false })
const dispatchLocation = defineModel("dispatchLocation", { type: String, default: "" })
const packingTeam = defineModel("packingTeam", { type: String, default: "" })
const schemes = defineModel("schemes", { type: Array, default: () => [] })

const addressFilters = computed(() => [
	["Dynamic Link", "link_doctype", "=", "Customer"],
	["Dynamic Link", "link_name", "=", props.customer],
])
const schemeFilters = computed(() => [
	["EYP Scheme Sales Partner", "sales_partner", "=", props.salesPartner],
])
const card = "rounded-md border border-outline-gray-2 bg-surface-cards"
</script>

<template>
	<section v-if="section === 'identity'" :class="card" class="overflow-hidden" data-packing-identity>
		<h2 class="border-b border-outline-gray-1 px-3 py-2 text-center text-base font-semibold text-ink-gray-9">Packing Slip</h2>
		<div class="grid lg:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
			<div class="grid gap-3 border-b border-outline-gray-1 p-3 sm:grid-cols-2 lg:border-r lg:border-b-0">
				<div class="grid min-w-0 content-start gap-2" data-field="address">
					<LinkInput
						v-model="address"
						label="Delivery Address"
						doctype="Address"
						:filters="addressFilters"
						create-label="Create New Address"
						:error="errors.address"
						required
						@create="emit('address-create', $event)"
					/>
					<Button v-if="!address" variant="outline" class="w-fit" @click="emit('address-create', '')">
						<Icon name="plus" :size="14" />Create Delivery Address
					</Button>
				</div>
				<div class="flex min-w-0 flex-col gap-1.5" data-field="deliverTo">
					<span class="text-[13px] font-medium text-ink-gray-5">Deliver To<span class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span></span>
					<p class="min-h-16 rounded-sm border border-outline-gray-2 bg-surface-gray-1 px-2 py-1.5 text-sm whitespace-pre-line text-ink-gray-8" data-deliver-to>
						{{ deliverTo || "—" }}
					</p>
					<p v-if="errors.deliverTo" class="text-xs text-ink-red-4" role="alert">{{ errors.deliverTo }}</p>
				</div>
			</div>
			<div class="p-3" data-field="priceList">
				<LinkInput v-model="priceList" label="Price List" doctype="Price List" :disabled="!priceListEditable" :error="errors.priceList" required />
			</div>
		</div>
	</section>

	<section v-else :class="card" class="grid content-start gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3" data-packing-logistics>
		<div class="flex min-w-0 items-end gap-2" data-field="transport">
			<LinkInput v-model="transport" class="min-w-0 flex-1" label="Transport" doctype="SD Transport" :search="searchTransports" :error="errors.transport" />
			<Button
				variant="outline"
				class="mb-px flex-none border-surface-amber-3 text-ink-amber-3"
				:class="errors.transport && 'mb-6'"
				:loading="suggestionsLoading"
				:disabled="suggestionsLoading"
				aria-label="Transport suggestions"
				title="Transport suggestions"
				@click="emit('transport-suggestions')"
			>
				<Icon v-if="!suggestionsLoading" name="lightbulb" :size="16" />
			</Button>
		</div>
		<Textarea v-model="comments" label="Packing Slip Comments" rows="2" />
		<label class="flex flex-col gap-1.5 self-end pb-2 text-[13px] font-medium text-ink-gray-5">
			Disable Carton Slip
			<input id="disable-carton-slip" v-model="disableCarton" type="checkbox" class="checkbox" />
		</label>
		<MultiLinkInput v-model="schemes" label="Schemes" doctype="EYP Scheme" query-key="packing_slip" :filters="schemeFilters" data-field="schemes" />
		<LinkInput v-model="dispatchLocation" data-field="dispatchLocation" label="Dispatch From" doctype="Warehouse" :search="searchDispatchLocations" :error="errors.dispatchLocation" required />
		<LinkInput v-model="packingTeam" data-field="packingTeam" label="Packing Team" doctype="EYP Packing Team" :error="errors.packingTeam" />
	</section>
</template>
