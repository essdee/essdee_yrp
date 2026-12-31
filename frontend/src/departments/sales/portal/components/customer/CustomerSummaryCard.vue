<script setup>
import { computed, shallowRef, watch } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { formatCurrency } from "@/components/list/format"
import { useSessionStore } from "@/stores/session"
import { invalidateCustomerData } from "./live"
import { customerSummaryVersion, fetchCustomerSummary, getCreditContextRows, getStatusChips, toCustomerView } from "./summary"

const props = defineProps({ customer: { type: String, required: true } })

const session = useSessionStore()
const summary = shallowRef(null)
const error = shallowRef(null)
const view = computed(() => summary.value && toCustomerView(summary.value))
const contextRows = computed(() => (summary.value ? getCreditContextRows(summary.value) : []))
const chips = computed(() => (summary.value ? getStatusChips(summary.value) : []))
const tiles = computed(() => {
	if (!summary.value) return []
	const { currency, credit_limit: limit, credit } = summary.value
	return [
		{ key: "limit", label: "Credit limit", value: formatCurrency(limit, currency), tone: "border-outline-gray-2 bg-surface-blue-1", text: "text-ink-gray-9" },
		{ key: "outstanding", label: "Outstanding", value: formatCurrency(credit.total_outstanding, currency), tone: "border-outline-gray-2 bg-surface-red-1", text: "text-ink-red-4" },
	]
})
/** Fusion shows a dash for a missing value; zero stays visible. */
const orDash = (value) => (value === null || value === undefined || value === "" ? "—" : value)

let sequence = 0
async function load() {
	const current = ++sequence
	const customer = props.customer
	const user = session.user
	const generation = session.generation
	const version = customerSummaryVersion.value
	const isCurrent = () => current === sequence && customer === props.customer && user === session.user && generation === session.generation && version === customerSummaryVersion.value
	error.value = null
	summary.value = null
	try {
		const result = await fetchCustomerSummary(customer, user)
		if (isCurrent()) summary.value = result
	} catch (loadError) {
		if (isCurrent()) error.value = loadError
	}
}

watch(() => [props.customer, session.user, session.generation, customerSummaryVersion.value], load, { immediate: true })

const caption = "text-2xs font-semibold tracking-wide text-ink-gray-5 uppercase"
const panel = "rounded-md border border-outline-gray-1 bg-surface-gray-1 p-2.5"
</script>

<template>
	<!-- Container queries: the card stacks like Fusion when it sits in a narrow column (order editor). -->
	<section class="@container overflow-hidden rounded-lg border border-outline-gray-2 bg-surface-cards shadow-sm" data-customer-summary>
		<header class="flex flex-wrap items-start justify-between gap-3 border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2.5">
			<div class="min-w-0">
				<h3 class="truncate text-base font-semibold text-ink-gray-9">{{ view?.name || customer }}</h3>
				<div v-if="view" class="mt-1 flex flex-wrap items-center gap-1.5">
					<span v-if="view.salesPartner" class="rounded-full bg-surface-blue-1 px-2 py-0.5 text-xs font-medium text-ink-blue-3">
						{{ view.salesPartner }}
					</span>
					<span v-if="view.city" class="inline-flex items-center gap-1 text-xs text-ink-gray-5">
						<Icon name="mapPin" :size="12" />{{ view.city }}
					</span>
				</div>
			</div>
			<Button variant="ghost" aria-label="Refresh customer summary" @click="invalidateCustomerData"><Icon name="refresh" :size="14" /></Button>
			<div v-if="chips.length" class="flex flex-wrap gap-1.5" data-status-chips>
				<span
					v-for="chip in chips"
					:key="chip.key"
					class="rounded-full px-2 py-1 text-xs font-semibold"
					:style="{ color: chip.color, backgroundColor: `${chip.color}18` }"
				>
					{{ chip.text }}
				</span>
			</div>
		</header>

		<div v-if="error" class="flex flex-wrap items-center justify-between gap-3 p-3" role="alert">
			<p class="text-sm text-ink-red-4">{{ error.message }}</p>
			<Button variant="outline" @click="load"><Icon name="refresh" :size="14" />Retry</Button>
		</div>

		<div v-else-if="!view" class="grid animate-pulse gap-3 p-3 @md:grid-cols-2" aria-busy="true">
			<div class="h-28 rounded-md bg-surface-gray-2" />
			<div class="h-28 rounded-md bg-surface-gray-2" />
			<div class="h-36 rounded-md bg-surface-gray-2 @md:col-span-2" />
		</div>

		<div v-else class="grid gap-3 p-3 @3xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
			<div class="grid content-start gap-3">
				<div class="grid gap-2 @md:grid-cols-2 @3xl:grid-cols-1 @5xl:grid-cols-2">
					<div :class="panel">
						<p :class="caption">Delivery address</p>
						<div v-if="view.address" class="mt-1.5 flex gap-2">
							<Icon name="mapPin" :size="15" class="mt-0.5 shrink-0 text-ink-blue-3" />
							<div class="min-w-0 text-sm leading-5 text-ink-gray-8">
								<p v-for="line in view.address.lines" :key="line">{{ line }}</p>
								<p v-if="view.address.phone" class="mt-1 text-xs text-ink-gray-5">{{ view.address.phone }}</p>
							</div>
						</div>
						<p v-else class="mt-1.5 text-sm text-ink-gray-5">No address available</p>
					</div>
					<div :class="panel">
						<p :class="caption">Contact</p>
						<div v-if="view.contact" class="mt-1.5 grid gap-1.5 text-sm text-ink-gray-8">
							<p v-if="view.contact.name" class="inline-flex items-center gap-2"><Icon name="user" :size="14" class="shrink-0 text-ink-blue-3" />{{ view.contact.name }}</p>
							<p v-if="view.contact.mobile || view.contact.phone" class="inline-flex items-center gap-2">
								<Icon name="phone" :size="14" class="shrink-0 text-ink-blue-3" />{{ view.contact.mobile || view.contact.phone }}
							</p>
							<p v-if="view.contact.email" class="inline-flex min-w-0 items-center gap-2">
								<Icon name="mail" :size="14" class="shrink-0 text-ink-blue-3" /><span class="truncate">{{ view.contact.email }}</span>
							</p>
						</div>
						<p v-else class="mt-1.5 text-sm text-ink-gray-5">No contact available</p>
					</div>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<div v-for="tile in tiles" :key="tile.key" class="rounded-md border px-2.5 py-2" :class="tile.tone">
						<p class="text-xs text-ink-gray-5">{{ tile.label }}</p>
						<p class="mt-0.5 text-sm font-semibold tabular-nums" :class="tile.text">{{ tile.value }}</p>
					</div>
				</div>
			</div>

			<div class="min-w-0">
				<p :class="caption">12-month credit context</p>
				<table class="mt-1.5 hidden w-full table-fixed overflow-hidden rounded-md border border-outline-gray-1 text-xs @md:table">
					<thead class="bg-surface-gray-2 text-ink-gray-6">
						<tr>
							<th class="w-[38%] px-2 py-1.5 text-left font-semibold">Metric</th>
							<th class="w-[31%] px-2 py-1.5 text-right font-semibold leading-tight">Current 12 months</th>
							<th class="w-[31%] px-2 py-1.5 text-right font-semibold leading-tight">Previous 12 months</th>
						</tr>
					</thead>
					<tbody class="text-ink-gray-8">
						<tr v-for="row in contextRows" :key="row.label" class="border-t border-outline-gray-1">
							<td class="px-2 py-1.5 font-medium break-words">{{ row.label }}</td>
							<td class="px-2 py-1.5 text-right break-words tabular-nums">{{ orDash(row.current) }}</td>
							<td class="px-2 py-1.5 text-right break-words tabular-nums">{{ orDash(row.previous) }}</td>
						</tr>
					</tbody>
				</table>
				<div class="mt-1.5 grid gap-2 @md:hidden">
					<div v-for="row in contextRows" :key="row.label" class="rounded-md border border-outline-gray-1 p-2">
						<p class="text-xs font-semibold text-ink-gray-8">{{ row.label }}</p>
						<div class="mt-1.5 grid grid-cols-2 gap-2 text-xs">
							<div class="min-w-0">
								<p class="text-ink-gray-5">Current 12 months</p>
								<p class="font-medium break-words text-ink-gray-9 tabular-nums">{{ orDash(row.current) }}</p>
							</div>
							<div class="min-w-0 text-right">
								<p class="text-ink-gray-5">Previous 12 months</p>
								<p class="font-medium break-words text-ink-gray-9 tabular-nums">{{ orDash(row.previous) }}</p>
							</div>
						</div>
					</div>
				</div>

				<div class="mt-3" data-outstanding-aging>
					<p :class="caption">Outstanding aging</p>
					<div class="mt-1.5 flex h-2 overflow-hidden rounded-full bg-surface-gray-2">
						<div
							v-for="segment in view.ranges"
							:key="segment.key"
							:style="{ width: `${segment.percent}%`, backgroundColor: segment.color }"
							:title="`${segment.label}: ${segment.amount} (${segment.percent.toFixed(1)}%)`"
						/>
					</div>
					<div class="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 @md:grid-cols-3 @lg:grid-cols-5">
						<div v-for="segment in view.ranges" :key="segment.key" class="min-w-0">
							<p class="inline-flex items-center gap-1 text-xs text-ink-gray-5">
								<span class="size-2 shrink-0 rounded-full" :style="{ backgroundColor: segment.color }" />{{ segment.label }}
							</p>
							<p class="truncate text-xs font-semibold text-ink-gray-9 tabular-nums" :title="segment.amount">{{ segment.amount }}</p>
						</div>
					</div>
				</div>
			</div>
		</div>
	</section>
</template>
