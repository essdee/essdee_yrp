<script setup>
import { computed, ref } from "vue"
import { deleteSampleCount, saveSampleCount } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { formatDifference } from "./audit"

/** A location's sample stock count, its own section after the checks: one line per counted item with its lot, UOM,
 * system and physical quantity and the difference (a blank system qty counts as 0). Who may work the location adds,
 * edits and deletes rows (each saves at once on its own record); everyone else reads them. */
const props = defineProps({
	audit: { type: String, required: true },
	supplier: { type: String, required: true },
	rows: { type: Array, default: () => [] },
	canWork: Boolean,
})
const emit = defineEmits(["changed"])
const EMPTY = { lot_number: "", item_description: "", uom: "", physical_qty: "", system_qty: "", remarks: "" }
/** The row in the dialog: `{ name, ...values }`, name null for a new row. */
const editing = ref(null)
const deleting = ref(null)
const isBusy = ref(false)
const error = ref("")
const isBlank = (value) => String(value ?? "").trim() === ""
/** Item and physical qty are needed; the system qty is optional. */
const isValid = computed(() => {
	const row = editing.value
	return Boolean(row?.item_description.trim()) && !isBlank(row.physical_qty) && Number(row.physical_qty) >= 0 && (isBlank(row.system_qty) || Number(row.system_qty) >= 0)
})

function open(row = null) {
	error.value = ""
	editing.value = row ? { name: row.name, ...Object.fromEntries(Object.keys(EMPTY).map((field) => [field, String(row[field] ?? "")])) } : { name: null, ...EMPTY }
}

async function save() {
	if (!isValid.value) return
	isBusy.value = true
	error.value = ""
	try {
		await saveSampleCount(props.audit, props.supplier, editing.value, editing.value.name)
		editing.value = null
		emit("changed")
	} catch (saveError) {
		error.value = saveError?.message || "Failed to save the row"
	} finally {
		isBusy.value = false
	}
}

async function confirmDelete() {
	const row = deleting.value
	isBusy.value = true
	try {
		await deleteSampleCount(props.audit, props.supplier, row.name)
		deleting.value = null
		emit("changed")
	} catch {
		// the call has shown its toast
	} finally {
		isBusy.value = false
	}
}
</script>

<template>
	<section class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-audit-sample-count>
		<header class="flex items-start gap-2">
			<div class="min-w-0 flex-1">
				<h2 class="font-semibold text-ink-gray-9">Sample stock count</h2>
			</div>
			<Button v-if="canWork" variant="outline" class="min-h-11 shrink-0" data-audit-sample-add @click="open()"><Icon name="plus" :size="14" />Add row</Button>
		</header>
		<ol v-if="rows.length" class="flex flex-col divide-y divide-outline-gray-1">
			<li v-for="row in rows" :key="row.name" class="flex items-start gap-2 py-2" :data-audit-sample-row="row.name">
				<span class="mt-0.5 shrink-0 rounded-xs bg-surface-gray-2 px-1.5 py-0.5 text-xs font-semibold text-ink-gray-7 tabular-nums">{{ row.no }}</span>
				<div class="min-w-0 flex-1">
					<p class="text-sm font-medium text-ink-gray-9" data-audit-sample-item>{{ row.item_description }}</p>
					<p v-if="row.lot_number || row.uom" class="text-xs text-ink-gray-5" data-audit-sample-lot>{{ [row.lot_number && `Lot ${row.lot_number}`, row.uom].filter(Boolean).join(" · ") }}</p>
					<p class="mt-0.5 text-xs text-ink-gray-7 tabular-nums" data-audit-sample-qty>
						System {{ row.system_qty ?? 0 }} · Physical {{ row.physical_qty }} ·
						<span class="font-semibold" :class="row.variance ? 'text-ink-red-4' : 'text-ink-green-3'" data-audit-sample-variance>Difference {{ formatDifference(row.variance) }}</span>
					</p>
					<p v-if="row.remarks" class="mt-0.5 text-xs whitespace-pre-line text-ink-gray-6" data-audit-sample-remarks>{{ row.remarks }}</p>
				</div>
				<span v-if="canWork" class="flex shrink-0 gap-1">
					<Button variant="ghost" class="!px-2" :aria-label="`Edit row ${row.no}`" data-audit-sample-edit @click="open(row)"><Icon name="pencil" :size="15" /></Button>
					<Button variant="ghost" class="!px-2 text-ink-red-4" :aria-label="`Delete row ${row.no}`" data-audit-sample-delete @click="deleting = row"><Icon name="trash" :size="15" /></Button>
				</span>
			</li>
		</ol>
		<p v-else class="py-2 text-sm text-ink-gray-5" data-audit-sample-empty>No items counted yet</p>

		<Dialog :open="Boolean(editing)" :title="editing?.name ? 'Edit Sample Count Row' : 'Add Sample Count Row'" size="sm" @update:open="(value) => !value && !isBusy && (editing = null)">
			<form v-if="editing" class="flex flex-col gap-3" data-audit-sample-form @submit.prevent="save">
				<LinkInput v-model="editing.lot_number" doctype="SD YRP Lot" label="Lot number" data-audit-sample-lot-input />
				<Textarea v-model="editing.item_description" label="Item description" rows="2" required data-audit-sample-item-input />
				<LinkInput v-model="editing.uom" doctype="UOM" label="UOM" data-audit-sample-uom-input />
				<div class="grid grid-cols-2 gap-3">
					<Input v-model="editing.physical_qty" label="Physical qty" type="number" min="0" step="any" inputmode="decimal" required data-audit-sample-physical-input />
					<Input v-model="editing.system_qty" label="System qty" type="number" min="0" step="any" inputmode="decimal" data-audit-sample-system-input />
				</div>
				<Textarea v-model="editing.remarks" label="Remarks (why it differs)" rows="2" data-audit-sample-remarks-input />
				<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-audit-sample-error>{{ error }}</p>
			</form>
			<template #actions>
				<Button variant="outline" :disabled="isBusy" @click="editing = null">Cancel</Button>
				<Button variant="solid" :loading="isBusy" :disabled="!isValid" data-audit-sample-save @click="save">Save</Button>
			</template>
		</Dialog>
		<Dialog :open="Boolean(deleting)" title="Delete Row" size="sm" @update:open="(value) => !value && !isBusy && (deleting = null)">
			<p class="text-sm text-ink-gray-7" data-audit-sample-delete-message>Delete row {{ deleting?.no }}, {{ deleting?.item_description }}? This cannot be undone.</p>
			<template #actions>
				<Button variant="outline" :disabled="isBusy" @click="deleting = null">Cancel</Button>
				<Button variant="danger" :loading="isBusy" data-audit-sample-delete-confirm @click="confirmDelete">Delete</Button>
			</template>
		</Dialog>
	</section>
</template>
