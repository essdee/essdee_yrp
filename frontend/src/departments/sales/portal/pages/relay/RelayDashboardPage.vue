<script setup>
import { computed, onMounted, ref, watch } from "vue"
import { getRelayDashboard } from "@/api/relay"
import { formatDate } from "@/components/list/format"
import PageHeader from "@/components/layout/PageHeader.vue"
import BusinessTile from "@/components/relay/BusinessTile.vue"
import KpiCard from "@/components/relay/KpiCard.vue"
import TeamBars from "@/components/relay/TeamBars.vue"
import TrendChart from "@/components/relay/TrendChart.vue"
import { NOW_CARDS, getDayCards, sumRows } from "@/components/relay/dashboard"
import Button from "@/components/ui/Button.vue"
import DateInput from "@/components/ui/DateInput.vue"
import Icon from "@/components/ui/Icon.vue"
import { shiftToday } from "@/config/reports/dates"

/** WhatsApp (Relay) dashboard of Customers, Retailers, Sales Partners and Sales Persons. It loads on open,
 * on a date change and on Refresh; a daily view needs no live updates. */
const today = shiftToday()
const date = ref(today)
const dashboard = ref(null)
const isLoading = ref(false)
const error = ref("")
let request = null

async function load() {
	request?.abort()
	const controller = (request = new AbortController())
	isLoading.value = true
	error.value = ""
	try {
		dashboard.value = await getRelayDashboard(date.value || today, { signal: controller.signal })
	} catch (requestError) {
		if (controller.signal.aborted) return
		error.value = requestError?.message || "Unable to load the WhatsApp dashboard."
	} finally {
		if (request === controller) isLoading.value = false
	}
}

onMounted(load)
watch(date, load)

const dayLabel = computed(() => (dashboard.value?.date === today ? "Today" : formatDate(dashboard.value?.date)))
const hasNoTypes = computed(() => dashboard.value && !dashboard.value.business_types.length)
const now = computed(() => sumRows(dashboard.value?.current, [...NOW_CARDS.map((card) => card.key), "unassigned_tickets"]))
const nowCards = computed(() =>
	NOW_CARDS.map((card) => ({
		...card,
		value: now.value[card.key],
		note: card.key === "open_tickets" && now.value.unassigned_tickets ? `${now.value.unassigned_tickets} unassigned` : "",
	})),
)
const dayCards = computed(() => getDayCards(dashboard.value?.trend))
const businessTiles = computed(() =>
	(dashboard.value?.business_types ?? []).map((type) => ({
		label: type.label,
		now: dashboard.value.current.find((row) => row.business_type === type.doctype),
		day: dashboard.value.day.find((row) => row.business_type === type.doctype),
	})),
)
</script>

<template>
	<div class="flex h-full min-h-0 flex-col">
		<PageHeader title="WhatsApp Dashboard" icon="whatsapp">
			<template #subtitle>
				<p class="truncate text-xs text-ink-gray-5">Customers, Retailers, Sales Partners and Sales Persons</p>
			</template>
			<template #actions>
				<div class="w-40"><DateInput v-model="date" :max="today" /></div>
				<Button variant="outline" :loading="isLoading" @click="load"><Icon name="refresh" :size="15" />Refresh</Button>
			</template>
		</PageHeader>

		<div class="min-h-0 flex-1 overflow-y-auto p-4 max-md:p-2">
			<div v-if="error" class="mx-auto max-w-lg rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-center">
				<p class="text-sm text-ink-red-4" role="alert">{{ error }}</p>
				<Button class="mt-3" variant="outline" @click="load">Retry</Button>
			</div>
			<div v-else-if="!dashboard" class="grid gap-3" role="status" aria-label="Loading the WhatsApp dashboard">
				<div v-for="index in 3" :key="index" class="h-36 animate-pulse rounded-lg bg-surface-gray-2" />
			</div>
			<p v-else-if="hasNoTypes" class="rounded-lg border border-outline-gray-1 bg-surface-cards p-4 text-sm text-ink-gray-6">
				Relay gives you no access to Customers, Retailers, Sales Partners or Sales Persons. Ask a Relay manager to add you to these business types.
			</p>
			<div v-else class="mx-auto grid max-w-6xl gap-5" :class="isLoading ? 'opacity-60' : ''">
				<section aria-label="Now">
					<h2 class="mb-2 text-xs font-semibold tracking-wide text-ink-gray-5 uppercase">Now</h2>
					<div class="grid grid-cols-2 gap-2 md:grid-cols-4">
						<KpiCard v-for="card in nowCards" :key="card.key" v-bind="card" />
					</div>
				</section>
				<section :aria-label="dayLabel">
					<h2 class="mb-2 text-xs font-semibold tracking-wide text-ink-gray-5 uppercase">{{ dayLabel }}</h2>
					<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
						<KpiCard v-for="card in dayCards" :key="card.key" v-bind="card" />
					</div>
				</section>
				<TrendChart :trend="dashboard.trend" />
				<section aria-label="Business types">
					<h2 class="mb-2 text-xs font-semibold tracking-wide text-ink-gray-5 uppercase">Business types</h2>
					<div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
						<BusinessTile v-for="tile in businessTiles" :key="tile.label" v-bind="tile" :day-label="dayLabel" />
					</div>
				</section>
				<TeamBars :members="dashboard.members" :title="dashboard.sees_every_member ? `Team · ${dayLabel}` : `You · ${dayLabel}`" />
			</div>
		</div>
	</div>
</template>
