<script setup>
import { computed, ref } from "vue"
import { useRouter } from "vue-router"
import { createAssetVerification } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import { useToastStore } from "@/stores/toast"

/** Audit > Fixed Assets > Start verification: a title; the server adds every asset at its current location. */
const emit = defineEmits(["changed"])
const router = useRouter()
const toast = useToastStore()
const title = ref("")
const isSaving = ref(false)
const error = ref("")
const open = computed({ get: () => true, set: (value) => !value && close() })
const FIXED_ASSETS_TAB = { tab: "fixed-assets" }

function close() {
	router.replace({ name: "audit", query: FIXED_ASSETS_TAB })
}

async function submit() {
	if (!title.value.trim()) return
	isSaving.value = true
	error.value = ""
	try {
		const created = await createAssetVerification(title.value.trim())
		toast.success("Started", `Verification ${title.value.trim()} started`)
		emit("changed")
		router.replace({ name: "asset-verifications-detail", params: { name: created.name }, query: FIXED_ASSETS_TAB })
	} catch (createError) {
		error.value = createError?.message || "Failed to start the verification"
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="Start Verification" icon="shieldCheck" size="form">
		<form class="flex flex-col gap-4" data-asset-verification-create @submit.prevent="submit">
			<Input v-model="title" label="Title" placeholder="e.g. Dec 2026" required data-asset-verification-title />
			<p class="text-sm text-ink-gray-6">Every asset of the register is added at its current location.</p>
			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-asset-verification-create-error>{{ error }}</p>
		</form>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="close">Cancel</Button>
			<Button variant="solid" :disabled="!title.trim()" :loading="isSaving" data-asset-verification-create-submit @click="submit">Start</Button>
		</template>
	</Dialog>
</template>
