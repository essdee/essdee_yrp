<script setup>
import { ref, watch } from "vue"
import { getPasskeys, removePasskey } from "@/api/passkeys"
import { createPasskey, isPromptDismissed, runConfirmed } from "@/auth/passkey"
import { formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { useToastStore } from "@/stores/toast"

/** The signed-in user's passkeys: list, add and remove. A second passkey or a removal first asks for a passkey. */
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const passkeys = ref([])
const isLoading = ref(false)
const busy = ref("")

function notify(error, title) {
	if (isPromptDismissed(error)) toast.warn("Passkey", "No passkey was used.")
	else toast.error(title, error?.message || "Please try again.")
}

async function load() {
	isLoading.value = true
	try {
		passkeys.value = await getPasskeys()
	} catch (error) {
		notify(error, "Could not load passkeys")
	} finally {
		isLoading.value = false
	}
}

async function run(key, change, success, failure) {
	busy.value = key
	try {
		await runConfirmed(change)
		toast.success(success)
		await load()
	} catch (error) {
		notify(error, failure)
	} finally {
		busy.value = ""
	}
}

const add = () => run("add", createPasskey, "Passkey added", "Could not add passkey")
const remove = (name) => run(name, () => removePasskey(name), "Passkey removed", "Could not remove passkey")

watch(open, (isOpen) => isOpen && load(), { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" title="Passkeys" description="Sign in with your fingerprint, face or screen lock instead of an OTP." icon="lock" size="sm">
		<p v-if="isLoading && !passkeys.length" class="py-6 text-center text-ink-gray-5">Loading…</p>
		<p v-else-if="!passkeys.length" class="py-6 text-center text-ink-gray-5" data-passkeys-empty>No passkeys yet.</p>
		<ul v-else class="flex flex-col divide-y divide-outline-gray-1 rounded-md border border-outline-gray-1" data-passkeys-list>
			<li v-for="passkey in passkeys" :key="passkey.name" class="flex items-center justify-between gap-3 px-3 py-2.5">
				<div class="min-w-0">
					<p class="truncate font-semibold text-ink-gray-9">{{ passkey.label || passkey.provider || "Passkey" }}</p>
					<p class="text-xs text-ink-gray-5">
						Added {{ formatDatetime(passkey.creation) }}<template v-if="passkey.last_used_at"> · Last used {{ formatDatetime(passkey.last_used_at) }}</template>
					</p>
				</div>
				<Button variant="danger-outline" :loading="busy === passkey.name" :disabled="Boolean(busy)" @click="remove(passkey.name)">Remove</Button>
			</li>
		</ul>
		<template #actions>
			<Button variant="solid" :loading="busy === 'add'" :disabled="Boolean(busy)" data-passkey-add @click="add">Add passkey</Button>
		</template>
	</Dialog>
</template>
