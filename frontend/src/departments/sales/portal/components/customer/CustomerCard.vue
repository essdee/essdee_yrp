<script setup>
import { computed } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import CustomerStatusIcons from "./CustomerStatusIcons.vue"
import { getWidestText, toCustomerView } from "./summary"

const props = defineProps({
	summary: { type: Object, default: null },
	error: { type: Object, default: null },
	status: { type: Object, default: null },
})

defineEmits(["retry"])

const view = computed(() => props.summary && toCustomerView(props.summary))
const shownStatus = computed(() => view.value.status ?? props.status)
/** Digits are about 0.9ch wide on average once commas and the point are counted. */
const toWidth = (values) => `${getWidestText(values) * 0.9}ch`
const creditMin = computed(() => `calc(${toWidth(view.value.credit.map((card) => card.value))} + 1rem)`)
const legendMin = computed(() => toWidth(view.value.ranges.map((segment) => segment.amount)))
const panel = "rounded-lg bg-surface-gray-1 shadow-[0_1px_3px_rgba(0,0,0,0.04)]"
const sectionTitle = "mb-1.5 text-[0.8rem] font-semibold tracking-[0.5px] text-ink-gray-9 uppercase"
const caption = "text-[0.7rem] font-normal tracking-[0.5px] text-ink-gray-5 uppercase"
</script>

<template>
	<div v-if="error" class="flex flex-col items-center gap-1 p-4 text-center text-ink-red-4" role="alert">
		<Icon name="alert" :size="24" />
		<p class="text-sm">{{ error.message }}</p>
		<Button variant="subtle" @click="$emit('retry')">Retry</Button>
	</div>

	<div v-else-if="!view" class="flex animate-pulse flex-col" aria-busy="true">
		<span class="sr-only">Loading customer details…</span>
		<div class="flex items-center gap-3 border-b border-(--outline-popover) pb-2.5">
			<div class="size-10 rounded-full bg-surface-gray-3" />
			<div class="flex flex-1 flex-col gap-1">
				<div class="h-3.5 w-3/5 rounded-xs bg-surface-gray-3" />
				<div class="h-2.5 w-2/5 rounded-xs bg-surface-gray-3" />
			</div>
		</div>
		<div class="mt-3 flex gap-3">
			<div v-for="index in 2" :key="index" class="h-8 w-[45%] rounded-md bg-surface-gray-3" />
		</div>
		<div class="mt-3 grid grid-cols-3 gap-2">
			<div v-for="index in 3" :key="index" class="h-10 rounded-md bg-surface-gray-3" />
		</div>
		<div class="mt-2 h-5 rounded-md bg-surface-gray-3" />
		<div v-for="width in ['100%', '90%', '95%', '85%']" :key="width" class="mt-1.5 h-3 rounded-xs bg-surface-gray-3" :style="{ width }" />
	</div>

	<div v-else class="flex flex-col text-ink-gray-9">
		<header class="flex items-center gap-3 border-b border-(--outline-popover) pb-2.5">
			<span
				class="flex size-10 shrink-0 items-center justify-center rounded-full bg-linear-135 from-accent to-accent-hover text-[1.05rem] font-semibold text-ink-white shadow-[0_2px_8px_color-mix(in_srgb,var(--accent)_18%,transparent)]"
				aria-hidden="true"
			>
				{{ view.initial }}
			</span>
			<div class="flex min-w-0 flex-1 flex-col">
				<h4 class="text-[0.95rem] font-semibold break-words">{{ view.name }}</h4>
				<div class="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
					<span
						v-if="view.salesPartner"
						class="inline-flex max-w-full items-center truncate rounded-full bg-surface-blue-1 px-2 py-0.5 text-xs font-semibold text-ink-blue-3"
					>
						{{ view.salesPartner }}
					</span>
					<span v-if="view.city" class="flex min-w-0 items-center gap-1 text-sm text-ink-gray-5" :title="view.city">
						<Icon name="mapPin" :size="13" class="shrink-0" />
						<span class="truncate">{{ view.city }}</span>
					</span>
				</div>
			</div>
		</header>

		<CustomerStatusIcons v-if="shownStatus" class="mt-2" large range-colors :credit="shownStatus.credit" :payment="shownStatus.payment" />

		<div class="fit-grid mt-3 text-[0.95rem] tabular-nums [--fit-columns:3] max-sm:[--fit-columns:1]" :style="{ '--fit-min': creditMin }" data-credit-tiles>
			<div v-for="card in view.credit" :key="card.key" :class="panel" class="flex min-w-0 flex-col items-center p-2 text-center">
				<span :class="caption" class="mb-1">{{ card.label }}</span>
				<span class="font-semibold whitespace-nowrap" :class="card.isDanger && 'text-ink-red-3'" data-amount>{{ card.value }}</span>
			</div>
		</div>

		<section :class="panel" class="mt-3 px-3 py-2.5 shadow-none" data-credit-ranges>
			<h5 :class="sectionTitle">Credit Range Distribution</h5>
			<div class="mb-2 flex h-5 overflow-hidden rounded-[10px]">
				<div
					v-for="segment in view.ranges"
					:key="segment.key"
					class="flex min-w-1 items-center justify-center transition-opacity duration-300 hover:opacity-90"
					:style="{ width: `${segment.percent}%`, backgroundColor: segment.color }"
					:title="`${segment.label}: ${segment.amount} (${segment.percent.toFixed(1)}%)`"
					data-range-segment
				>
					<span
						v-if="segment.showLabel"
						class="truncate px-0.5 text-[0.6rem] font-semibold [text-shadow:0_1px_2px_rgba(0,0,0,0.3)]"
						:style="{ color: segment.textColor }"
					>
						{{ segment.label }}
					</span>
				</div>
			</div>
			<div class="fit-grid text-xs tabular-nums [--fit-columns:5] max-sm:[--fit-columns:2]" :style="{ '--fit-min': legendMin }" data-legend>
				<div v-for="segment in view.ranges" :key="segment.key" class="flex min-w-0 flex-col items-center gap-0.5 text-center">
					<span class="size-2.5 rounded-[3px]" :style="{ backgroundColor: segment.color }" aria-hidden="true" />
					<span class="text-[0.65rem] text-ink-gray-5 uppercase" data-legend-label>{{ segment.label }}</span>
					<span class="font-semibold whitespace-nowrap" data-amount>{{ segment.amount }}</span>
				</div>
			</div>
		</section>

		<section class="mt-3">
			<h5 :class="sectionTitle">12 Months Comparison</h5>
			<div class="overflow-hidden rounded-lg bg-surface-gray-1 text-[0.8rem] tabular-nums" data-comparison>
				<div class="grid grid-cols-[minmax(0,1.5fr)_minmax(max-content,1fr)_minmax(max-content,1fr)] gap-1 border-b border-(--outline-popover) px-2.5 py-2 text-[0.7rem] font-semibold tracking-[0.5px] text-ink-gray-5 uppercase">
					<span>Metric</span>
					<span class="text-right">Current</span>
					<span class="text-right">Previous</span>
				</div>
				<div
					v-for="row in view.comparison"
					:key="row.key"
					class="grid grid-cols-[minmax(0,1.5fr)_minmax(max-content,1fr)_minmax(max-content,1fr)] items-center gap-1 border-b border-(--outline-popover) px-2.5 py-1.75 transition-colors duration-150 last:border-b-0 hover:bg-surface-gray-2"
				>
					<span class="break-words">{{ row.label }}</span>
					<span class="text-right font-medium whitespace-nowrap" data-amount>{{ row.current }}</span>
					<span class="text-right font-medium whitespace-nowrap" data-amount>{{ row.previous }}</span>
				</div>
			</div>
		</section>

		<section class="mt-3">
			<h5 :class="sectionTitle">Contact Information</h5>
			<div class="grid grid-cols-2 gap-2 text-[0.8rem] max-sm:grid-cols-1">
				<div v-if="view.contact" :class="panel" class="flex min-w-0 flex-col gap-1 px-2.5 py-2">
					<span v-if="view.contact.name" class="flex min-w-0 items-center gap-1.5"><Icon name="user" :size="13" class="shrink-0 text-accent" /><span class="truncate">{{ view.contact.name }}</span></span>
					<span v-if="view.contact.mobile" class="flex items-center gap-1.5"><Icon name="mobile" :size="13" class="shrink-0 text-accent" />{{ view.contact.mobile }}</span>
					<span v-if="view.contact.phone" class="flex items-center gap-1.5"><Icon name="phone" :size="13" class="shrink-0 text-accent" />{{ view.contact.phone }}</span>
					<span v-if="view.contact.email" class="flex min-w-0 items-center gap-1.5"><Icon name="mail" :size="13" class="shrink-0 text-accent" /><span class="truncate">{{ view.contact.email }}</span></span>
				</div>
				<div v-else class="flex flex-col items-center gap-1 p-2 text-center text-ink-gray-5">
					<Icon name="info" :size="14" />
					<span>No contact information available</span>
				</div>
				<div v-if="view.address" :class="panel" class="flex min-w-0 gap-1.5 px-2.5 py-2">
					<Icon name="mapPin" :size="14" class="mt-0.5 shrink-0 text-accent" />
					<div class="flex min-w-0 flex-col leading-[1.3] break-words">
						<span v-for="line in view.address.lines" :key="line">{{ line }}</span>
						<span v-if="view.address.phone" class="mt-1 flex items-center gap-1 text-xs text-ink-gray-5">
							<Icon name="phone" :size="12" />{{ view.address.phone }}
						</span>
					</div>
				</div>
				<div v-else class="flex flex-col items-center gap-1 p-2 text-center text-ink-gray-5">
					<Icon name="info" :size="14" />
					<span>No address available</span>
				</div>
			</div>
		</section>

		<footer :class="panel" class="mt-3 px-2.5 py-2 shadow-none" data-credit-footer>
			<p class="flex items-center gap-1.5 text-[0.7rem] text-ink-gray-5">
				<Icon name="clock" :size="12" class="shrink-0" />
				<span>Credit details last updated: {{ view.lastUpdated }}</span>
			</p>
			<p
				v-if="view.standingInstruction"
				class="mt-1.5 flex items-start gap-1.5 rounded-md border-l-[3px] border-[#d97706] bg-[rgba(217,119,6,0.08)] px-2 py-1.75 text-[0.7rem] text-ink-gray-9 dark:bg-[rgba(217,119,6,0.15)]"
				data-standing-instruction
			>
				<Icon name="warning" :size="12" class="mt-0.5 shrink-0 text-[#d97706]" />
				<span class="break-words">{{ view.standingInstruction }}</span>
			</p>
		</footer>
	</div>
</template>
