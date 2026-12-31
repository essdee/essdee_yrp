<script setup>
import LinkTitle from "@/components/ui/LinkTitle.vue"
import CustomerName from "@/components/customer/CustomerName.vue"
import { formatDate, formatDatetime } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"

defineProps({
	fields: { type: Array, required: true },
	/** Columns from md up: Fusion order cards use 4, retail document cards 3, return goods 5. */
	columns: { type: Number, default: 4, validator: (value) => [3, 4, 5].includes(value) },
	/** Fusion return goods meta: small uppercase labels. */
	uppercase: Boolean,
	/** Labels in bold dark ink, for figures read by their label. */
	boldLabels: Boolean,
})

const formatters = { date: formatDate, datetime: formatDatetime }
const COLUMNS = { 3: "md:grid-cols-3", 4: "md:grid-cols-4", 5: "md:grid-cols-3 lg:grid-cols-5" }

function display(field) {
	const value = formatters[field.type] ? formatters[field.type](field.value) : field.value
	return value === null || value === undefined || value === "" ? "-" : String(value)
}
</script>

<template>
	<dl
		class="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-4"
		:class="COLUMNS[columns]"
		data-field-grid
	>
		<div v-for="field in fields" :key="field.label" class="min-w-0" :class="[field.wide && 'col-span-full', field.icon && 'flex items-start gap-1.5']">
			<Icon v-if="field.icon" :name="field.icon" :size="13" class="mt-0.5 shrink-0 text-ink-gray-5" />
			<div class="min-w-0 flex-1">
			<dt class="text-xs" :class="[boldLabels ? 'font-semibold text-ink-gray-9' : 'text-ink-gray-5', uppercase && 'tracking-wide uppercase']">{{ field.label }}</dt>
			<dd class="mt-0.5 min-w-0 text-base text-ink-gray-9" :class="field.strong && 'font-semibold'">
				<span v-if="field.type === 'status' && field.value" class="mt-0.5 inline-flex flex-wrap items-center gap-1.5">
					<IndicatorPill :label="field.value" :color="field.color" />
					<span v-if="field.note" class="text-xs font-medium text-ink-red-4">{{ field.note }}</span>
				</span>
				<span v-else-if="field.type === 'customer' && field.value" class="flex min-w-0 font-medium">
					<CustomerName :customer="field.value" :label="field.customerLabel" />
				</span>
				<LinkTitle v-else-if="field.type === 'link'" :doctype="field.doctype" :value="field.value" />
				<RouterLink
					v-else-if="field.to && field.value"
					:to="field.to"
					class="block truncate rounded-xs font-medium underline decoration-outline-gray-3 underline-offset-4 hover:text-ink-gray-7 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
				>
					{{ display(field) }}
				</RouterLink>
				<span v-else-if="field.wide" class="block whitespace-pre-wrap">{{ display(field) }}</span>
				<span v-else class="block break-words">{{ display(field) }}</span>
				<slot name="field-action" :field="field" />
			</dd>
			</div>
		</div>
	</dl>
</template>
