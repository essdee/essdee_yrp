<script setup>
import { ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import LinkedRecordDialog from "./customers/LinkedRecordDialog.vue"

/** Contacts of a Sales Partner or Sales Person, edited as on the customer detail; a mobile is a portal login. */
const props = defineProps({
	contacts: { type: Array, required: true },
	canEdit: Boolean,
	isBusy: Boolean,
	/** `(values, record) => Promise<boolean>`: saves a new (`record` null) or loaded contact. */
	save: { type: Function, required: true },
	/** `(record) => Promise<boolean>`: unlinks the contact from this record only. */
	remove: { type: Function, required: true },
})
const editing = ref(null)
const removing = ref(null)

async function onSave(values) {
	if (await props.save(values, editing.value.record)) editing.value = null
}

async function onRemove() {
	if (await props.remove(removing.value)) removing.value = null
}
</script>

<template>
	<section class="flex flex-col gap-2" data-section="contact">
		<div class="flex items-center justify-between">
			<h3 class="text-base font-semibold text-ink-gray-9">Contacts</h3>
			<Button v-if="canEdit" variant="ghost" aria-label="Add Contact" :disabled="isBusy" @click="editing = { record: null }"><Icon name="plus" :size="14" /></Button>
		</div>
		<p v-if="!contacts.length" class="text-sm text-ink-gray-5">No contacts</p>
		<ul class="grid gap-2 sm:grid-cols-2">
			<li v-for="record in contacts" :key="record.name" class="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-outline-gray-2 bg-surface-white p-3">
				<div class="min-w-0">
					<p class="truncate font-medium text-ink-gray-9">
						{{ record.full_name || record.name }}
						<IndicatorPill v-if="record.is_primary_contact" label="Primary" color="blue" class="ml-1" />
					</p>
					<p class="text-sm text-ink-gray-6">{{ [record.designation, record.mobile_no, record.email_id].filter(Boolean).join(" · ") || "-" }}</p>
					<p v-if="record.user" class="text-xs text-ink-orange-3">Can log in to the portal</p>
				</div>
				<div v-if="canEdit" class="flex shrink-0 gap-1">
					<Button variant="ghost" aria-label="Edit Contact" :disabled="isBusy" @click="editing = { record }"><Icon name="pencil" :size="14" /></Button>
					<Button variant="ghost" aria-label="Remove Contact" :disabled="isBusy" @click="removing = record"><Icon name="trash" :size="14" /></Button>
				</div>
			</li>
		</ul>
	</section>
	<Dialog :open="Boolean(removing)" title="Remove Contact" @update:open="(open) => !open && (removing = null)">
		<p class="text-sm text-ink-gray-7">Remove {{ removing?.full_name || removing?.name }}?{{ removing?.user ? " This person can log in to the portal." : "" }}</p>
		<template #actions>
			<Button variant="outline" @click="removing = null">Cancel</Button>
			<Button variant="danger" :loading="isBusy" @click="onRemove">Remove</Button>
		</template>
	</Dialog>
	<LinkedRecordDialog v-if="editing" doctype="Contact" :record="editing.record" :is-saving="isBusy" @save="onSave" @close="editing = null" />
</template>
