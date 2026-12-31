<script setup>
import { ref, watch } from "vue"
import { createPasskey, isPromptDismissed, runConfirmed } from "@/auth/passkey"
import { shouldOfferPasskey, takePasskeyOffer } from "@/auth/passkey-offer"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { useSessionStore } from "@/stores/session"
import { useToastStore } from "@/stores/toast"

/** After an OTP login of a user without a passkey, offers once to add one; "Not now" ends it for this login. */
const session = useSessionStore()
const toast = useToastStore()
const open = ref(false)
const adding = ref(false)

async function check() {
	const user = takePasskeyOffer()
	open.value = user === session.user && (await shouldOfferPasskey(user))
}

async function add() {
	adding.value = true
	try {
		await runConfirmed(createPasskey)
		toast.success("Passkey added", "Next time, sign in with your passkey.")
		open.value = false
	} catch (error) {
		if (isPromptDismissed(error)) toast.warn("Passkey", "No passkey was added.")
		else toast.error("Could not add passkey", error?.message || "Please try again.")
	} finally {
		adding.value = false
	}
}

watch(() => session.generation, check, { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" title="Set up a passkey" description="Sign in next time with your fingerprint, face or screen lock instead of an OTP." icon="lock" size="sm">
		<p class="text-ink-gray-7">The passkey is saved for this mobile number on this device.</p>
		<template #actions>
			<Button variant="ghost" :disabled="adding" data-passkey-offer-later @click="open = false">Not now</Button>
			<Button variant="solid" :loading="adding" data-passkey-offer-add @click="add">Set up passkey</Button>
		</template>
	</Dialog>
</template>
