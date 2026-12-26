<script setup>
import { computed, ref, shallowRef, watch } from "vue"
import { HoverCardArrow, HoverCardContent, HoverCardPortal, HoverCardRoot, HoverCardTrigger } from "reka-ui"
import { hasPermission } from "@/permissions"
import { useSessionStore } from "@/stores/session"
import { portalTarget } from "@/utils/portal-target"
import CustomerCard from "./CustomerCard.vue"
import CustomerStatusIcons from "./CustomerStatusIcons.vue"
import { setCustomerStatus, useCustomerStatus } from "./status"
import { customerSummaryVersion, fetchCustomerSummary } from "./summary"

const OPEN_DELAY = 450
const CLOSE_DELAY = 300

const props = defineProps({
	customer: { type: String, required: true },
	label: { type: String, default: "" },
	subtitle: { type: String, default: "" },
	showId: Boolean,
})

const session = useSessionStore()
const isOpen = ref(false)
const summary = shallowRef(null)
const error = shallowRef(null)
let lastPointerType = ""
let sequence = 0

// Stock receipts and report totals legitimately have no customer.
const customerId = computed(() => String(props.customer ?? "").trim())
const name = computed(() => String(props.label || customerId.value).trim())
const hasCard = computed(() => Boolean(props.customer) && hasPermission({ doctype: "Customer" }))
const status = useCustomerStatus(() => (hasCard.value ? props.customer : ""))

async function load() {
	error.value = null
	const current = ++sequence
	const customer = props.customer
	const user = session.user
	const generation = session.generation
	const version = customerSummaryVersion.value
	const isCurrent = () => current === sequence && customer === props.customer && user === session.user && generation === session.generation && version === customerSummaryVersion.value
	try {
		const result = await fetchCustomerSummary(customer, user)
		if (!isCurrent()) return
		summary.value = result
		setCustomerStatus(customer, result.status)
	} catch (loadError) {
		if (isCurrent()) error.value = loadError
	}
}

function onClick(event) {
	if (lastPointerType !== "touch") return
	event.stopPropagation()
	event.preventDefault()
}

watch(isOpen, (open) => {
	if (open) load()
})

watch(
	() => [props.customer, session.user, session.generation, customerSummaryVersion.value],
	() => {
		sequence += 1
		summary.value = null
		error.value = null
		if (isOpen.value && hasCard.value) load()
	},
)
</script>

<template>
	<span class="inline-flex min-w-0 max-w-full flex-col" data-customer-name>
		<span class="inline-flex min-w-0 max-w-full items-center gap-1.5">
			<span class="min-w-0 truncate text-[0.85rem] font-medium text-ink-gray-9" :title="name">{{ name }}</span>
			<HoverCardRoot
				v-if="hasCard && status"
				v-model:open="isOpen"
				:open-delay="OPEN_DELAY"
				:close-delay="CLOSE_DELAY"
				enable-touch
			>
				<HoverCardTrigger
					as="button"
					type="button"
					class="inline-flex shrink-0 cursor-pointer items-center rounded-xs px-1 py-0.5 transition-colors duration-150 hover:bg-surface-gray-2 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
					:aria-label="`${name}, show customer details`"
					@pointerdown="lastPointerType = $event.pointerType"
					@click="onClick"
				>
					<CustomerStatusIcons :credit="status.credit" :payment="status.payment" />
				</HoverCardTrigger>
				<HoverCardPortal :to="portalTarget">
					<HoverCardContent
						side="bottom"
						align="start"
						:side-offset="10"
						:collision-padding="8"
						class="z-[9999] flex w-[min(420px,calc(100vw-16px))] origin-(--reka-hover-card-content-transform-origin) flex-col overflow-hidden rounded-xl border border-(--outline-popover) bg-surface-modal text-base shadow-(--elevation-popover) data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in"
						data-customer-card
					>
						<div class="customer-card-scroll max-h-[min(500px,var(--reka-hover-card-content-available-height))] overflow-x-hidden overflow-y-auto p-3">
							<CustomerCard :summary="summary" :error="error" :status="status" @retry="load" />
						</div>
						<HoverCardArrow class="fill-surface-modal" :width="16" :height="8" />
					</HoverCardContent>
				</HoverCardPortal>
			</HoverCardRoot>
			<span v-if="showId && customerId && name !== customerId" class="truncate text-sm text-ink-gray-5">{{ customerId }}</span>
		</span>
		<span v-if="subtitle" class="truncate text-xs text-ink-gray-5">{{ subtitle }}</span>
	</span>
</template>
