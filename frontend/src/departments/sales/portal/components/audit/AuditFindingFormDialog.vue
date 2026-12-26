<script setup>
import { computed, reactive, ref } from "vue"
import { saveFinding, searchFindingStaff } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import DateInput from "@/components/ui/DateInput.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { FINDING_STATUSES, RISKS } from "./process"

/** Audit > Process > Add / Edit Finding (auditor): S.No is the server's (the next number for a new finding). */
const props = defineProps({
	processAudit: { type: String, required: true },
	/** The finding being edited, as get_finding returns it; none for a new finding. */
	finding: { type: Object, default: null },
	nextSno: { type: Number, default: 1 },
})
const emit = defineEmits(["close", "saved"])
const FIELDS = ["audit_scope", "key_observation", "detailed_observation", "risk", "revenue_impact", "reporting_head", "due_date", "status", "action_taken"]
const form = reactive(Object.fromEntries(FIELDS.map((field) => [field, props.finding?.[field] ?? ""])))
if (!form.status) form.status = "Open"
form.responsible_users = [...(props.finding?.responsible_users ?? [])]
form.revenue_impact = form.revenue_impact === "" ? "" : String(form.revenue_impact)
const isSaving = ref(false)
const error = ref("")
const isValid = computed(() => Boolean(form.key_observation.trim() && form.risk && form.due_date))
const open = computed({ get: () => true, set: (value) => !value && emit("close") })

async function submit() {
	if (!isValid.value) return
	isSaving.value = true
	error.value = ""
	try {
		const finding = { ...form, key_observation: form.key_observation.trim(), revenue_impact: Number(form.revenue_impact) || 0 }
		emit("saved", await saveFinding(props.processAudit, finding, props.finding?.name))
	} catch (saveError) {
		error.value = saveError?.message || "Failed to save the finding"
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" :title="finding ? 'Edit Finding' : 'Add Finding'" icon="flag" size="form">
		<form class="flex flex-col gap-3" data-finding-form @submit.prevent="submit">
			<div class="grid grid-cols-2 gap-3">
				<Input :model-value="String(finding?.sno ?? nextSno)" label="S.No" readonly disabled data-finding-sno />
				<Select v-model="form.risk" label="Risk" :options="RISKS" placeholder="Select…" required data-finding-risk />
			</div>
			<Input v-model="form.audit_scope" label="Audit scope" data-finding-scope />
			<Input v-model="form.key_observation" label="Key observation" maxlength="140" required data-finding-key-observation />
			<Textarea v-model="form.detailed_observation" label="Detailed observation" rows="4" data-finding-detailed-observation />
			<div class="grid grid-cols-2 gap-3">
				<Input v-model="form.revenue_impact" type="number" min="0" step="0.01" inputmode="decimal" label="Revenue impact (₹ lakhs)" data-finding-revenue />
				<DateInput v-model="form.due_date" label="Due date" required data-finding-due-date />
			</div>
			<div class="grid gap-3 sm:grid-cols-2">
				<div data-finding-responsible>
					<MultiLinkInput v-model="form.responsible_users" doctype="User" label="Responsible persons" placeholder="Search name, email or mobile…" :search="searchFindingStaff" />
				</div>
				<Input v-model="form.reporting_head" label="Reporting head" data-finding-reporting-head />
			</div>
			<Select v-model="form.status" label="Status" :options="FINDING_STATUSES" data-finding-status />
			<Textarea v-model="form.action_taken" label="Action taken" rows="2" data-finding-action-taken />
			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-finding-error>{{ error }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="emit('close')">Cancel</Button>
			<Button variant="solid" :disabled="!isValid" :loading="isSaving" data-finding-save @click="submit">Save</Button>
		</template>
	</Dialog>
</template>
