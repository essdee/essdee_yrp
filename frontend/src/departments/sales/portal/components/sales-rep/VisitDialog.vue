<script setup>
import { computed, watch } from "vue"
import { getVisit } from "@/api/sales-rep"
import CustomerName from "@/components/customer/CustomerName.vue"
import { formatDate, formatDatetime, formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { getMapUrl } from "./sales-rep"

/** Fusion's Visit Detail dialog: badges, the visit's facts, its order boxes per product or the no-order
 * reason, comments and the audit line. */
const props = defineProps({ name: { type: String, required: true } })
const open = defineModel("open", { type: Boolean, default: false })
const { data: visit, isLoading, error, load } = useDetailLoader(getVisit, "Failed to load visit")

const facts = computed(() => {
	const value = visit.value
	return [
		{ label: "Visit Date", icon: "calendar", text: formatDate(value.visit_datetime) },
		{ label: "Sales Person", icon: "user", text: value.sales_person_name || value.sales_person },
		{ label: "Customer", icon: "users", customer: value.customer, text: value.customer_name },
		{ label: "Retailer", icon: "package", text: value.retailer_name || value.retailer },
		{ label: "Type", icon: "tag", text: value.visit_type },
		{ label: "Location", icon: "mapPin", text: value.location ? "Open in map" : "", href: getMapUrl(value.location) },
	].filter((fact) => fact.text)
})
const orderRoute = computed(() => ({ name: "retail-orders-detail", params: { name: visit.value.retail_order }, query: { tab: "retail_order" } }))

watch(() => props.name, (name) => load(name), { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" :title="name" icon="mapPin" size="lg">
		<template v-if="visit" #header-extra>
			<IndicatorPill :label="visit.visit_type" :color="visit.visit_type === 'Primary' ? 'blue' : 'gray'" />
			<IndicatorPill :label="visit.retail_order ? 'Order Available' : 'No Order'" :color="visit.retail_order ? 'green' : 'gray'" />
		</template>
		<div v-if="isLoading" class="h-[260px] animate-pulse rounded-lg bg-surface-gray-2" aria-busy="true" />
		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<div v-else-if="visit" class="flex flex-col overflow-hidden rounded-lg border border-outline-gray-1" data-visit-dialog>
			<dl class="grid grid-cols-2 gap-x-4 gap-y-2 border-b border-outline-gray-1 bg-surface-gray-1 px-4 py-3 sm:grid-cols-3">
				<div v-for="fact in facts" :key="fact.label" class="flex min-w-0 items-start gap-1.5" :data-visit-fact="fact.label">
					<Icon :name="fact.icon" :size="13" class="mt-0.5 shrink-0 text-ink-gray-5" />
					<div class="min-w-0">
						<dt class="text-[11px] tracking-wide text-ink-gray-5 uppercase">{{ fact.label }}</dt>
						<dd class="truncate text-[13px] font-medium text-ink-gray-9">
							<CustomerName v-if="fact.customer" :customer="fact.customer" :label="fact.text" />
							<a v-else-if="fact.href" :href="fact.href" target="_blank" rel="noopener" class="inline-flex items-center gap-1 underline underline-offset-4">
								{{ fact.text }}<Icon name="externalLink" :size="11" />
							</a>
							<template v-else>{{ fact.text }}</template>
						</dd>
					</div>
				</div>
			</dl>
			<section v-if="visit.retail_order" class="border-b border-outline-gray-1 px-4 py-3" data-visit-order>
				<h4 class="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-gray-8 uppercase">
					<Icon name="package" :size="14" class="text-accent" />Order Details
				</h4>
				<table v-if="visit.categories.length" class="w-full overflow-hidden rounded-md border border-outline-gray-1 text-sm">
					<thead class="bg-surface-gray-1 text-xs text-ink-gray-5">
						<tr><th class="px-3 py-2 text-left font-medium">Category</th><th class="w-24 px-3 py-2 text-right font-medium">Qty</th></tr>
					</thead>
					<tbody>
						<tr v-for="category in visit.categories" :key="category.label" class="border-t border-outline-gray-1">
							<td class="px-3 py-2 text-ink-gray-8">{{ category.label }}</td>
							<td class="px-3 py-2 text-right font-medium tabular-nums">{{ formatNumber(category.boxes) }}</td>
						</tr>
					</tbody>
					<tfoot class="border-t border-outline-gray-2 bg-surface-gray-1 font-semibold">
						<tr><td class="px-3 py-2">Total Boxes</td><td class="px-3 py-2 text-right tabular-nums">{{ formatNumber(visit.total_boxes) }}</td></tr>
					</tfoot>
				</table>
				<p v-else class="flex items-center gap-2 text-sm">
					<Icon name="package" :size="14" class="text-accent" />Total Boxes:
					<strong class="text-accent tabular-nums">{{ formatNumber(visit.total_boxes) }}</strong>
				</p>
				<p v-if="visit.message" class="mt-2 text-xs text-ink-gray-5">{{ visit.message }}</p>
				<p class="mt-2 flex items-center gap-1 text-xs text-ink-gray-5">
					<Icon name="receipt" :size="11" />Retail Order:
					<RouterLink :to="orderRoute" class="font-semibold text-ink-gray-8 underline underline-offset-4">{{ visit.retail_order }}</RouterLink>
				</p>
			</section>
			<section v-else-if="visit.reason" class="border-b border-outline-gray-1 bg-surface-gray-1 px-4 py-3" data-visit-reason>
				<p class="mb-1 text-xs font-medium text-ink-gray-6">Reason (No Order)</p>
				<p class="text-sm whitespace-pre-wrap text-ink-gray-8">{{ visit.reason }}</p>
			</section>
			<section v-if="visit.comments" class="border-b border-outline-gray-1 px-4 py-2.5" data-visit-comments>
				<p class="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-ink-gray-5 uppercase"><Icon name="message" :size="12" />Comments</p>
				<p class="text-sm whitespace-pre-wrap text-ink-gray-8">{{ visit.comments }}</p>
			</section>
			<p class="flex flex-wrap gap-x-5 gap-y-1 bg-surface-gray-1 px-4 py-2 text-xs text-ink-gray-5">
				<span>Created: {{ formatDatetime(visit.creation) }}</span>
				<span>Modified: {{ formatDatetime(visit.modified) }}</span>
				<span>By: {{ visit.owner }}</span>
			</p>
		</div>
		<template #footer>
			<Button variant="outline" @click="open = false">Close</Button>
		</template>
	</Dialog>
</template>
