<script setup>
import { shallowRef, watch } from "vue"
import CustomerName from "@/components/customer/CustomerName.vue"
import { fetchCustomerSummary, toCustomerView } from "@/components/customer/summary"
import Icon from "@/components/ui/Icon.vue"
import { hasPermission } from "@/permissions"
import { useSessionStore } from "@/stores/session"

/** Legacy packing document header: "Deliver To" on the left, reference rows on the right. */
const props = defineProps({
	title: { type: String, required: true },
	customer: { type: String, default: "" },
	customerLabel: { type: String, default: "" },
	cancelled: Boolean,
	rows: { type: Array, required: true },
	subtitle: { type: String, default: "" },
	/** The document's own delivery address text; when set it replaces the customer's address. */
	deliverTo: { type: String, default: null },
})

const session = useSessionStore()
const address = shallowRef(null)

watch(
	() => props.customer,
	async (customer) => {
		address.value = null
		if (props.deliverTo !== null || !customer || !hasPermission({ doctype: "Customer" })) return
		try {
			address.value = toCustomerView(await fetchCustomerSummary(customer, session.user)).address
		} catch {
			// The header stays usable without an address.
		}
	},
	{ immediate: true },
)

const value = "min-w-0 text-sm font-semibold break-words text-ink-gray-9"
</script>

<template>
	<section class="rounded-lg border border-outline-gray-2 bg-surface-white px-4 pt-2.5 pb-3" :aria-label="`${title} summary`" data-document-header>
		<div class="relative mb-2 flex min-h-6 flex-col items-center gap-1 sm:flex-row sm:justify-center">
			<h3 class="text-sm font-semibold text-ink-gray-9">
				{{ title }}<span v-if="subtitle" class="ml-1 font-medium text-ink-gray-5">({{ subtitle }})</span>
			</h3>
			<span v-if="cancelled" class="rounded-full bg-surface-red-1 px-2 py-0.5 text-2xs font-semibold text-ink-red-4 sm:absolute sm:right-0">
				Cancelled
			</span>
		</div>
		<div class="grid grid-cols-1 gap-2 text-sm sm:grid-cols-[minmax(0,1.1fr)_minmax(19rem,0.9fr)] sm:gap-5">
			<div class="min-w-0 px-0 sm:px-3">
				<p class="mb-1.5 flex items-center gap-1.5 text-2xs font-semibold tracking-wider text-ink-gray-5 uppercase">
					<Icon name="mapPin" :size="13" />
					Deliver To
				</p>
				<p v-if="customer" class="flex min-w-0 text-sm font-semibold text-ink-gray-9">
					<CustomerName :customer="customer" :label="customerLabel" />
				</p>
				<p v-if="deliverTo !== null" class="text-sm leading-relaxed font-medium whitespace-pre-line text-ink-gray-8" data-deliver-to>{{ deliverTo || "--" }}</p>
				<p v-for="line in address?.lines ?? []" :key="line" class="text-sm leading-relaxed font-medium text-ink-gray-8">{{ line }}</p>
				<p v-if="address?.phone" class="text-sm font-medium text-ink-gray-8">{{ address.phone }}</p>
			</div>
			<dl class="min-w-0 px-0 sm:px-3" data-reference-rows>
				<div
					v-for="row in rows"
					:key="row.label"
					class="grid grid-cols-[minmax(7rem,0.8fr)_minmax(0,1.2fr)] gap-2.5 py-0.5"
				>
					<dt class="text-right text-xs font-medium text-ink-gray-5">{{ row.label }}:</dt>
					<dd :class="[value, cancelled && 'text-ink-red-4 line-through']">
						<template v-if="row.links?.length">
							<template v-for="(link, index) in row.links" :key="link.label">
								<span v-if="index">, </span>
								<button
									type="button"
									class="rounded-xs underline decoration-outline-gray-3 underline-offset-4 hover:text-ink-gray-7 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
									@click="link.open"
								>
									{{ link.label }}
								</button>
							</template>
						</template>
						<template v-else>{{ row.value || "--" }}</template>
					</dd>
				</div>
			</dl>
		</div>
	</section>
</template>
