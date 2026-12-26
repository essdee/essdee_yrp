<script setup>
import { reactive } from "vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import { USES, fromPriceList, toPriceListValues } from "./price-list"

/** Price List fields: name (new only), currency, selling or buying, and status. */
const props = defineProps({ priceList: { type: Object, default: null } })
const form = reactive(fromPriceList(props.priceList))

defineExpose({ getValues: () => toPriceListValues(form, props.priceList) })
</script>

<template>
	<div class="grid gap-3 md:grid-cols-2" data-price-list-form>
		<Input v-if="!priceList" v-model="form.price_list_name" label="Price List Name" required class="md:col-span-2" />
		<LinkInput v-model="form.currency" doctype="Currency" label="Currency" required />
		<Select v-model="form.used_for" label="Used For" :options="Object.keys(USES)" required />
		<label class="flex items-center gap-2 self-end pb-2 text-sm text-ink-gray-8">
			<input v-model="form.enabled" type="checkbox" class="checkbox" />Enabled
		</label>
	</div>
</template>
