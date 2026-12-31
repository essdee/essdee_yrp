<script setup>
import { computed, reactive, ref } from "vue"
import * as api from "@/api/packing-slips"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { can } from "@/permissions"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"
import { getInvoiceActions, getOpenInvoiceUrl } from "./workflow"

/** Fusion InvoiceActionBar, the Journal Entry strip and the return settlement dialogs of the Packing Slip detail.
 * `changed` reloads the detail and the list; `refreshed` only the detail, as Fusion does per action. */
const props = defineProps({ detail: { type: Object, required: true } })
const emit = defineEmits(["changed", "refreshed"])

const boot = useBootStore()
const toast = useToastStore()
const busy = ref(false)
const confirmation = ref(null)
const dialog = ref("")
const settlement = reactive({ method: "Credit Note", account: "", remark: "" })
const link = reactive({ number: "", remark: "" })

const name = computed(() => props.detail.name)
const goods = computed(() => props.detail.return_goods_entry)
const actions = computed(() => getInvoiceActions(props.detail, { can, isInternal: boot.isInternal }))
const hasBar = computed(() => actions.value.some((action) => !action.endsWith("Journal") || action === "linkJournal"))
const hasJournalStrip = computed(() => actions.value.includes("submitJournal") || actions.value.includes("cancelJournal"))
const canSettle = computed(() => settlement.method === "Credit Note" || Boolean(settlement.account && goods.value))
const isDialogOpen = computed({
	get: () => Boolean(dialog.value),
	set: (open) => {
		if (!open && !busy.value) dialog.value = ""
	},
})

const CONFIRM = {
	generateInvoice: {
		title: "Generate Sales Invoice",
		message: () => `Generate Sales Invoice for ${name.value}?`,
		run: () => api.generateInvoice(name.value),
		success: () => ["Invoice Queued", `Invoice generation queued for ${name.value} — use Refresh to see status.`],
	},
	submitInvoice: {
		title: "Submit Invoice",
		message: () => `Submit invoice for ${name.value}? This will mark the invoice as submitted.`,
		run: () => api.submitInvoice(name.value),
		success: () => ["Invoice Queued", `Invoice submission queued for ${name.value} — use Refresh to see status.`],
	},
	cancelInvoice: {
		title: "Cancel Invoice",
		message: () => `Cancel invoice for ${name.value}? This will revert the packing slip status.`,
		danger: true,
		run: () => api.cancelInvoice(name.value),
		success: () => ["Invoice Queued", `Invoice cancellation queued for ${name.value} — use Refresh to see status.`],
	},
	submitJournal: {
		title: "Submit Journal Entry",
		message: () => `Submit Journal Entry ${props.detail.journal_entry} for ${goods.value}?`,
		run: () => api.submitJournalEntry(name.value),
		success: () => ["Journal Entry", `Journal Entry submitted for ${goods.value}`],
	},
	cancelJournal: {
		title: "Cancel Journal Entry",
		message: () => `Cancel Journal Entry ${props.detail.journal_entry}? This will revert the settlement on ${goods.value}.`,
		danger: true,
		run: () => api.cancelJournalEntry(name.value),
		success: () => ["Journal Entry", `Journal Entry cancelled for ${goods.value}`],
	},
}

/** A return opens the settlement chooser; every other action asks to confirm first. */
function start(action) {
	if (action === "generateInvoice" && props.detail.packing_slip_type === "Return") {
		Object.assign(settlement, { method: "Credit Note", account: "", remark: "" })
		dialog.value = "settle"
		return
	}
	confirmation.value = { action, ...CONFIRM[action] }
}

async function confirm() {
	busy.value = true
	try {
		await confirmation.value.run()
		toast.success(...confirmation.value.success())
		confirmation.value = null
		emit("changed")
	} catch (error) {
		toast.error("Action Failed", error?.message || "Operation failed")
	} finally {
		busy.value = false
	}
}

async function settle() {
	if (settlement.method === "Journal Entry" && !goods.value) return toast.error("JE Failed", "This Return PS is not linked to a Return Goods.")
	busy.value = true
	try {
		if (settlement.method === "Credit Note") {
			await api.generateInvoice(name.value)
			toast.success("Invoice Queued", `Credit Note generation queued for ${name.value} — use Refresh to see status. PS will auto-deliver.`)
		} else {
			await api.createJournalEntry(name.value, settlement.account, settlement.remark)
			toast.success("Journal Entry", `Draft Journal Entry created for ${goods.value}. Submit it via Submit Invoice on the Return Goods.`)
		}
		dialog.value = ""
		emit("refreshed")
	} catch (error) {
		toast.error("Failed", error?.message || "Could not complete the action")
	} finally {
		busy.value = false
	}
}

function openLink() {
	Object.assign(link, { number: "", remark: "" })
	dialog.value = "link"
}

async function linkJournal() {
	const number = link.number.trim()
	if (!number || busy.value) return
	if (!goods.value) return toast.error("Link Failed", "This Return PS is not linked to a Return Goods.")
	busy.value = true
	try {
		await api.linkJournalEntry(name.value, number, link.remark)
		toast.success("Journal Entry", `Journal Entry ${number} linked for ${goods.value}. The Return PS is settled.`)
		dialog.value = ""
		emit("changed")
	} catch (error) {
		toast.error("Link Failed", error?.message || "Could not link the Journal Entry")
	} finally {
		busy.value = false
	}
}

function openInvoice() {
	window.open(getOpenInvoiceUrl(props.detail), "_blank", "noopener")
}
</script>

<template>
	<div v-if="hasBar" class="flex flex-wrap items-center gap-2" data-invoice-actions>
		<Button v-if="actions.includes('generateInvoice')" variant="outline" :loading="busy" @click="start('generateInvoice')">
			<Icon name="fileText" :size="12" />Generate Invoice
		</Button>
		<Button v-if="actions.includes('linkJournal')" variant="outline" :loading="busy" @click="openLink">
			<Icon name="bookOpen" :size="12" />Link Journal
		</Button>
		<Button v-if="actions.includes('submitInvoice')" variant="outline" :loading="busy" @click="start('submitInvoice')">
			<Icon name="check" :size="12" />Submit Invoice
		</Button>
		<Button v-if="actions.includes('cancelInvoice')" variant="outline" class="border-outline-red-2 text-ink-red-4" :loading="busy" @click="start('cancelInvoice')">
			<Icon name="ban" :size="12" />Cancel Invoice
		</Button>
		<Button v-if="actions.includes('openInvoice')" variant="subtle" @click="openInvoice">
			<Icon name="externalLink" :size="12" />Open Invoice
		</Button>
	</div>

	<div v-if="hasJournalStrip" class="flex flex-wrap items-center gap-2 rounded-md border border-outline-gray-2 px-3 py-2" data-journal-entry>
		<span class="mr-auto text-xs text-ink-gray-5">
			Journal Entry: <b class="text-ink-gray-8">{{ detail.journal_entry }}</b>
			<span
				class="ml-1 rounded-xs px-1.5 py-0.5 text-2xs"
				:class="detail.journal_entry_status === 'Submitted' ? 'bg-surface-green-1 text-ink-green-3' : 'bg-surface-amber-1 text-ink-amber-3'"
			>{{ detail.journal_entry_status }}</span>
		</span>
		<Button v-if="actions.includes('submitJournal')" variant="solid" :loading="busy" @click="start('submitJournal')">Submit Journal Entry</Button>
		<Button v-if="actions.includes('cancelJournal')" variant="danger-outline" :loading="busy" @click="start('cancelJournal')">Cancel Journal Entry</Button>
	</div>

	<Dialog
		:open="Boolean(confirmation)"
		size="sm"
		:title="confirmation?.title ?? ''"
		:description="confirmation ? confirmation.message() : ''"
		@update:open="(open) => !open && !busy && (confirmation = null)"
	>
		<template #actions>
			<Button variant="ghost" :disabled="busy" @click="confirmation = null">Cancel</Button>
			<Button :variant="confirmation?.danger ? 'danger' : 'solid'" :loading="busy" @click="confirm">Confirm</Button>
		</template>
	</Dialog>

	<Dialog v-model:open="isDialogOpen" :title="dialog === 'link' ? 'Link Journal Entry' : 'Settle Return Packing Slip'" size="sm">
		<div v-if="dialog === 'settle'" class="grid gap-4" data-settle-return>
			<div>
				<p class="mb-1.5 text-xs font-medium text-ink-gray-5">How should this Return PS be settled?</p>
				<div class="grid grid-cols-2 gap-2" role="radiogroup">
					<button
						v-for="method in ['Credit Note', 'Journal Entry']"
						:key="method"
						type="button"
						role="radio"
						:aria-checked="settlement.method === method"
						:disabled="busy"
						class="rounded-lg border px-3 py-2 text-sm transition-colors disabled:opacity-60"
						:class="settlement.method === method ? 'border-accent bg-surface-blue-1 text-ink-blue-3' : 'border-outline-gray-2 text-ink-gray-8'"
						@click="settlement.method = method"
					>
						{{ method }}
					</button>
				</div>
			</div>
			<template v-if="settlement.method === 'Journal Entry'">
				<LinkInput v-model="settlement.account" label="JE Account (on ERP)" doctype="Account" query-key="leaf" placeholder="Search ERP account…" :disabled="busy" />
				<Textarea v-model="settlement.remark" label="Remark" rows="2" placeholder="Stored on the journal entry" :disabled="busy" />
				<p class="text-xs text-ink-gray-5">
					A draft Journal Entry is created on the linked Return Goods ({{ goods }}). Submit it via <b>Submit Invoice</b> on the Return Goods to finalize.
				</p>
			</template>
			<p v-else class="text-xs text-ink-gray-5">Generates the Credit Note for this Return PS (queued). The PS will auto-deliver after invoice generation.</p>
		</div>

		<div v-else-if="dialog === 'link'" class="grid gap-4" data-link-journal>
			<p class="text-xs text-ink-gray-5">
				This Return PS is a <b>Taxed Invoice</b> return — no Credit Note is raised. Enter the existing ERP Journal Entry number that books this credit.
				Linking it settles the Return PS ({{ goods }}) in one step.
			</p>
			<Input v-model="link.number" label="Journal Entry Number" required placeholder="e.g. ACC-JV-2026-00042" :disabled="busy" />
			<Textarea v-model="link.remark" label="Remark" rows="2" placeholder="Optional note stored on the Return Goods" :disabled="busy" />
		</div>

		<template #footer>
			<Button variant="outline" :disabled="busy" @click="dialog = ''">Cancel</Button>
			<Button v-if="dialog === 'settle'" variant="solid" :loading="busy" :disabled="!canSettle || busy" @click="settle">
				{{ settlement.method === "Credit Note" ? "Generate Credit Note" : "Create Journal Entry" }}
			</Button>
			<Button v-else variant="solid" :loading="busy" :disabled="!link.number.trim() || busy" @click="linkJournal">Link Journal</Button>
		</template>
	</Dialog>
</template>
