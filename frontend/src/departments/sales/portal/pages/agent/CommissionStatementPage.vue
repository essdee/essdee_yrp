<script setup>
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { allocateCommissionStatement, approveCommissionStatement, cancelCommissionStatement, deleteCommissionStatement, getCommissionStatement, getCommissionStatementFileUrl, getCommissionStatementPrintUrl, linkCommissionInvoices, recalculateCommissionStatement, unlinkCommissionInvoice } from "@/api/agent"
import AllocationTable from "@/components/agent/commission/AllocationTable.vue"
import { CUSTOMER_COLUMNS, INVOICE_COLUMNS, VOUCHER_LISTS, formatPeriod, getCommissionTiles, getCustomerGroups, getPartnerNames, getWorkingFields } from "@/components/agent/commission/commission-statement"
import LinkInvoicesDrawer from "@/components/agent/commission/LinkInvoicesDrawer.vue"
import StatementTable from "@/components/agent/commission/StatementTable.vue"
import VoucherList from "@/components/agent/commission/VoucherList.vue"
import FieldGrid from "@/components/detail/FieldGrid.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import { formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { statusColors } from "@/config/status"
import { useToastStore } from "@/stores/toast"

/** Agent > Commission statement: the Sales Partner's commission, its customers beside the sales agents it is
 * allocated to, the Purchase Invoices that settle it and the vouchers behind the sale. A background job
 * calculates it; the Socket.IO update shows the figures when the job is done. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const { data, isLoading, error, load } = useDetailLoader(getCommissionStatement, "Something went wrong")
const isBusy = ref(false)
const isLinking = ref(false)
const isShowingVouchers = ref(false)
const isAllocating = ref(false)
const isStale = ref(false)
/** The question being asked before a change: `{ title, message, label, isDanger, resolve }`. */
const confirmation = ref(null)
const isConfirming = computed({ get: () => Boolean(confirmation.value), set: (value) => !value && answer(false) })
const card = "rounded-lg border border-outline-gray-2 bg-surface-cards p-4"
const heading = "text-sm font-semibold text-ink-gray-9"
const notice = "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards px-4 py-2 text-sm text-ink-gray-8"

const permissions = computed(() => data.value?.permissions ?? {})
const title = computed(() => (data.value ? `${getPartnerNames(data.value)} · ${formatPeriod(data.value)}` : String(route.params.name)))
const isCalculating = computed(() => Boolean(data.value?.is_calculating && !data.value.is_stalled))

watch(() => route.params.name, open, { immediate: true })

function open(name) {
	isStale.value = false
	isShowingVouchers.value = false
	if (name) load(name)
}

/** Shows a change made elsewhere; unsaved allocation amounts are kept and a notice offers the reload. */
async function refresh({ force = false } = {}) {
	if (!data.value || isBusy.value) return
	const name = data.value.name
	let latest
	try {
		latest = await getCommissionStatement(name, {})
	} catch {
		// deleted or no longer readable: the next action reports it
		return
	}
	if (data.value?.name !== name || isBusy.value) return
	// A refresh that started before a save can arrive after it: never show the older copy.
	if (latest.modified < data.value.modified) return
	if (latest.modified === data.value.modified && latest.is_stalled === data.value.is_stalled) return
	if (isAllocating.value && !force) return void (isStale.value = true)
	show(latest)
}

function show(statement) {
	data.value = statement
	isStale.value = false
}

/** The job's save or failure sends `list_update`; a socket reconnect also reads once. */
useDoctypeUpdates("EYP Commission Statement", () => refresh())

const toList = () => router.push({ name: "agent", query: { tab: "commission" } })

/** Asks in a dialog of the page; resolves true only on its confirm button. */
const ask = (question) => new Promise((resolve) => (confirmation.value = { ...question, resolve }))

function answer(isConfirmed) {
	confirmation.value?.resolve(isConfirmed)
	confirmation.value = null
}

/** Runs a change on the statement and shows what it returns; true when it went through. */
async function run(action, message, { confirm, leaves, args = [] } = {}) {
	if (confirm && !(await ask(confirm))) return false
	if (!data.value) return false
	isBusy.value = true
	try {
		const saved = await action(data.value.name, data.value.modified, ...args)
		toast.show({ title: message, tone: "success" })
		if (leaves) return toList()
		show(saved)
		return true
	} catch {
		// the call has shown its toast
		return false
	} finally {
		isBusy.value = false
	}
}

const recalculate = () => run(recalculateCommissionStatement, "Recalculating in the background", { confirm: { title: "Recalculate Commission", message: "Calculate again? The sales agents' amounts go back to the calculated commission.", label: "Recalculate" } })
const approve = () => run(approveCommissionStatement, "Commission statement approved", { confirm: { title: "Approve Statement", message: "Approve this statement? It can still be recalculated until a Purchase Invoice is linked to it.", label: "Approve" } })
const cancel = () => run(cancelCommissionStatement, "Commission statement cancelled", { confirm: { title: "Cancel Statement", message: "Cancel this approved statement? Its period becomes free for a new statement.", label: "Cancel Statement", isDanger: true } })
const remove = () => run(deleteCommissionStatement, "Commission statement deleted", { confirm: { title: "Delete Statement", message: "Delete this draft statement? This cannot be undone.", label: "Delete", isDanger: true }, leaves: true })
const allocate = (changes) => run(allocateCommissionStatement, "Allocation saved", { args: [changes] })
const unlink = (invoice) => run(unlinkCommissionInvoice, "Purchase Invoice unlinked", { confirm: { title: "Unlink Purchase Invoice", message: `Unlink ${invoice.name}? Its amount goes back to the sales agent's balance.`, label: "Unlink", isDanger: true }, args: [invoice.name] })

async function link(invoices) {
	if (await run(linkCommissionInvoices, "Purchase Invoices linked", { args: [invoices] })) isLinking.value = false
}
</script>

<template>
	<section class="flex min-h-full flex-col" data-commission-statement>
		<PageHeader :title="title" back-label="Back to commission" icon="percent" @back="toList">
			<template v-if="data" #indicators>
				<IndicatorPill :label="data.status" :color="statusColors['EYP Commission Statement'][data.status]" />
				<IndicatorPill v-if="data.status === 'Approved'" :label="data.settlement_status" :color="statusColors['EYP Commission Settlement'][data.settlement_status]" />
			</template>
			<template v-if="data" #subtitle>
				<p class="truncate text-xs text-ink-gray-5">{{ data.name }}<template v-if="data.calculated_on"> · <span class="font-semibold text-ink-red-4" data-calculated-on>Last calculated {{ formatDatetime(data.calculated_on) }}</span></template></p>
			</template>
			<template v-if="data" #actions>
				<Button v-if="data.calculated_on" as="a" variant="outline" :href="getCommissionStatementPrintUrl(data.name)" target="_blank" rel="noopener" data-commission-print><Icon name="printer" :size="14" />Print</Button>
				<Button v-if="data.calculated_on" as="a" variant="outline" :href="getCommissionStatementFileUrl(data.name)" download><Icon name="download" :size="14" />Excel</Button>
				<Button v-if="permissions.can_delete" variant="outline" :disabled="isBusy" @click="remove">Delete</Button>
				<Button v-if="permissions.can_cancel" variant="outline" :disabled="isBusy" @click="cancel">Cancel Statement</Button>
				<Button v-if="permissions.can_calculate" variant="outline" :disabled="isBusy" @click="recalculate">Recalculate</Button>
				<Button v-if="permissions.can_approve && data.calculated_on" variant="solid" :disabled="isBusy" @click="approve">Approve</Button>
			</template>
		</PageHeader>

		<div v-if="isLoading" class="grid flex-1 place-items-center py-16"><Spinner :size="24" class="text-accent" /></div>
		<p v-else-if="error" class="py-16 text-center text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<div v-else-if="data" class="flex-1 bg-surface-gray-1 p-3">
			<div class="mx-auto grid w-full max-w-[120rem] min-w-0 gap-3">
				<div v-if="isCalculating" :class="notice" role="status" data-commission-calculating>
					<span class="flex items-center gap-2"><Spinner :size="16" class="text-accent" />Calculating the commission in the background. This page updates when it is done.</span>
				</div>
				<div v-else-if="data.is_stalled" :class="notice" role="alert" data-commission-stalled>The calculation stopped before it finished. Recalculate to run it again.</div>
				<div v-else-if="data.calculation_error" :class="notice" role="alert" data-commission-error>
					<span><span class="font-semibold text-ink-red-4">The last calculation failed.</span> {{ data.calculation_error }}</span>
				</div>
				<div v-if="isStale" :class="notice" role="status" data-commission-stale>
					This statement was changed by someone else. Reload to see it; your unsaved amounts will be cleared.
					<Button variant="outline" @click="refresh({ force: true })">Reload</Button>
				</div>

				<template v-if="data.calculated_on">
					<FieldGrid :fields="getWorkingFields(data)" bold-labels data-section="working" />

					<dl class="grid gap-3 sm:grid-cols-3" data-commission-tiles>
						<div v-for="tile in getCommissionTiles(data)" :key="tile.key" :class="card">
							<dt class="text-xs text-ink-gray-5">{{ tile.label }}</dt>
							<dd class="mt-1 text-xl font-semibold text-ink-gray-9 tabular-nums">{{ tile.value }}</dd>
						</div>
					</dl>

					<div class="grid min-w-0 items-start gap-3 lg:grid-cols-2">
						<section :class="card" class="grid min-w-0 gap-3" data-section="customers">
							<h2 :class="heading">Customers</h2>
							<StatementTable :columns="CUSTOMER_COLUMNS" :groups="getCustomerGroups(data)" empty-text="No customer of these Sales Partners has sales in this period" />
						</section>
						<section :class="card" class="grid min-w-0 gap-3" data-section="agents">
							<div>
								<h2 :class="heading">Sales Agents</h2>
								<p v-if="permissions.can_allocate" class="mt-0.5 text-xs text-ink-gray-5">Allocated amounts can be changed within the total commission, never below what is already settled.</p>
							</div>
							<AllocationTable :statement="data" :editable="permissions.can_allocate" :saving="isBusy" @save="allocate" @dirty="isAllocating = $event" />
						</section>
					</div>

					<section v-if="data.status === 'Approved'" :class="card" class="grid min-w-0 gap-3" data-section="invoices">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<h2 :class="heading">Purchase Invoices</h2>
							<Button v-if="permissions.can_link" variant="outline" :disabled="isBusy" @click="isLinking = true"><Icon name="link" :size="14" />Link Purchase Invoice</Button>
						</div>
						<StatementTable :columns="INVOICE_COLUMNS" :groups="[{ key: 'invoices', rows: data.invoices }]" empty-text="No Purchase Invoice is linked yet">
							<template v-if="permissions.can_link" #action="{ row }">
								<Button variant="ghost" :disabled="isBusy" @click="unlink(row)">Unlink</Button>
							</template>
						</StatementTable>
					</section>

					<section :class="card" class="grid min-w-0 gap-3" data-section="vouchers">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<h2 :class="heading">Vouchers</h2>
							<Button variant="outline" @click="isShowingVouchers = !isShowingVouchers">{{ isShowingVouchers ? "Hide Vouchers" : "Show Vouchers" }}</Button>
						</div>
						<div v-if="isShowingVouchers" class="grid min-w-0 items-start gap-3 lg:grid-cols-2">
							<VoucherList v-for="list in VOUCHER_LISTS" :key="`${list.key}-${data.calculated_on}`" :statement="data" :list="list" />
						</div>
					</section>
				</template>
			</div>
		</div>

		<Dialog v-model:open="isConfirming" :title="confirmation?.title ?? ''" size="sm">
			<p class="text-sm text-ink-gray-8" data-confirm-message>{{ confirmation?.message }}</p>
			<template #actions>
				<Button variant="ghost" @click="answer(false)">Back</Button>
				<Button :variant="confirmation?.isDanger ? 'danger' : 'solid'" data-confirm @click="answer(true)">{{ confirmation?.label }}</Button>
			</template>
		</Dialog>

		<LinkInvoicesDrawer v-if="data && permissions.can_link" v-model:open="isLinking" :statement="data" :linking="isBusy" @link="link" />
	</section>
</template>
