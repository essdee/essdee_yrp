<script setup>
import { computed, ref } from "vue"
import { searchAuditStaff, setLocationStaff } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"

/** Inventory audit > Assign staff: search and pick staff (YRP Staff, Accounts or System Managers) for one location; Save replaces its assignees. */
const props = defineProps({
	audit: { type: String, required: true },
	supplier: { type: String, required: true },
	supplierName: { type: String, default: "" },
	assignees: { type: Array, default: () => [] },
})
const emit = defineEmits(["close", "saved"])
const users = ref(props.assignees.map((assignee) => assignee.user))
const isSaving = ref(false)
const open = computed({ get: () => true, set: (value) => !value && emit("close") })

async function save() {
	isSaving.value = true
	try {
		emit("saved", await setLocationStaff(props.audit, props.supplier, users.value))
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="Assign Staff" :description="supplierName || supplier" icon="users">
		<div data-audit-staff-picker>
			<MultiLinkInput v-model="users" doctype="User" label="Staff" placeholder="Search name, email or mobile…" :search="searchAuditStaff" />
		</div>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="emit('close')">Cancel</Button>
			<Button variant="solid" :loading="isSaving" data-audit-staff-save @click="save">Save</Button>
		</template>
	</Dialog>
</template>
