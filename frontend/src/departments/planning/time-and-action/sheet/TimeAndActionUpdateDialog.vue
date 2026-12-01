<template>
	<Dialog :visible="visible" modal maximizable :draggable="false" :header="header" class="erp-dialog--xl ta-update-dialog" @update:visible="requestClose" @after-hide="afterHide">
		<TimeAndActionUpdatePanel v-if="visible" :lot="lot" :ta="ta" @dirty="dirty = $event" @changed="changed = true" />
	</Dialog>
	<DocumentConfirmationDialog v-model:visible="discardVisible" title="Discard unsaved changes?" :message="`${dirty} unsaved ${dirty === 1 ? 'change' : 'changes'} will be lost if you close.`" confirm-label="Discard and close" cancel-label="Keep editing" @confirm="discardAndClose" />
</template>

<script setup>
import Dialog from "primevue/dialog"
import { computed, ref } from "vue"

import DocumentConfirmationDialog from "../../../../components/documents/DocumentConfirmationDialog.vue"
import TimeAndActionUpdatePanel from "../TimeAndActionUpdatePanel.vue"

/** Time and Action Update in a pop-up for one Lot (or one T&A); emits `changed` on close when anything was saved. */
const props = defineProps({
	visible: Boolean,
	lot: { type: String, default: "" },
	ta: { type: String, default: "" },
})
const emit = defineEmits(["update:visible", "changed"])
const dirty = ref(0)
const changed = ref(false)
const discardVisible = ref(false)
const header = computed(() => `Time and Action Update · ${props.lot || props.ta}`)

function requestClose(value) {
	if (!value && dirty.value) {
		discardVisible.value = true
		return
	}
	emit("update:visible", value)
}

function discardAndClose() {
	discardVisible.value = false
	emit("update:visible", false)
}

function afterHide() {
	dirty.value = 0
	if (changed.value) emit("changed")
	changed.value = false
}
</script>

<style>
.ta-update-dialog .p-dialog-content { background: var(--erp-canvas); }
</style>
