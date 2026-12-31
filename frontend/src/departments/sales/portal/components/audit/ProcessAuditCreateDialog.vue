<script setup>
import { computed, reactive, ref } from "vue"
import { useRouter } from "vue-router"
import { createProcessAudit } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import DateInput from "@/components/ui/DateInput.vue"
import Dialog from "@/components/ui/Dialog.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import { useToastStore } from "@/stores/toast"
import { getCurrentMonth, getMonthRange } from "./process"

/** Audit > Process > Create: an active process, the department audited and the period, as a dialog over the tab. */
const emit = defineEmits(["changed"])
const router = useRouter()
const toast = useToastStore()
const form = reactive({ process: "", department: "", ...getMonthRange(getCurrentMonth()) })
const isSaving = ref(false)
const error = ref("")
const open = computed({ get: () => true, set: (value) => !value && close() })
const isValid = computed(() => Boolean(form.process && form.department && form.from_date && form.to_date) && form.from_date <= form.to_date)

const PROCESS_TAB = { tab: "process" }

function close() {
	router.replace({ name: "audit", query: PROCESS_TAB })
}

async function submit() {
	if (!isValid.value) return
	isSaving.value = true
	error.value = ""
	try {
		const created = await createProcessAudit({ ...form })
		toast.success("Created", `Process audit for ${form.process} created`)
		emit("changed")
		router.replace({ name: "process-audits-detail", params: { name: created.name }, query: PROCESS_TAB })
	} catch (createError) {
		error.value = createError?.message || "Failed to create the process audit"
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="Create Process Audit" icon="shieldCheck" size="form">
		<form class="flex flex-col gap-4" data-process-audit-create @submit.prevent="submit">
			<LinkInput v-model="form.process" doctype="EYP Audit Process" label="Process" :filters="{ is_active: 1 }" required data-process-audit-process />
			<LinkInput v-model="form.department" doctype="Department" label="Department" required data-process-audit-department />
			<div class="grid grid-cols-2 gap-3">
				<DateInput v-model="form.from_date" label="From" required data-process-audit-from />
				<DateInput v-model="form.to_date" label="To" :min="form.from_date" required data-process-audit-to />
			</div>
			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-process-audit-create-error>{{ error }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="close">Cancel</Button>
			<Button variant="solid" :disabled="!isValid" :loading="isSaving" data-process-audit-create-submit @click="submit">Create</Button>
		</template>
	</Dialog>
</template>
