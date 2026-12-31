<script setup>
import { nextTick, onMounted, ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Input from "@/components/ui/Input.vue"
import { sendOtp } from "@/api/auth"
import { cleanMobileInput, normaliseMobileNumber } from "@/auth/mobile"
import { collectDevice } from "@/auth/device"
import { notifyLoginError } from "@/auth/login-errors"
import { createAttempt } from "@/auth/otp-attempt"
import { hasPasskeyLogin, isPromptDismissed, signInWithPasskey } from "@/auth/passkey"
import { useToastStore } from "@/stores/toast"

const props = defineProps({ initialMobileNumber: { type: String, default: "" } })
const emit = defineEmits(["sent", "signed-in"])

const toast = useToastStore()
const form = ref(null)
const mobileNumber = ref(props.initialMobileNumber)
const isInvalid = ref(false)
const sending = ref(false)
const showsPasskey = ref(false)
const signingIn = ref(false)

onMounted(async () => {
	showsPasskey.value = await hasPasskeyLogin()
})

async function focusMobileNumber() {
	await nextTick()
	form.value?.querySelector("input")?.focus()
}

/** The entered number, or "" after a warning toast for an empty or short one. */
function getMobileNumber() {
	const normalised = normaliseMobileNumber(mobileNumber.value)
	isInvalid.value = Boolean(mobileNumber.value) && !normalised
	if (!normalised) {
		toast.warn("Required", mobileNumber.value ? "Mobile number should be 10 digits" : "Please enter your mobile number")
		focusMobileNumber()
	}
	return normalised
}

/** Fusion handleRequestOTP: warning toasts for an empty or short number, "OTP Sent" on success. */
async function submit() {
	const normalised = getMobileNumber()
	if (!normalised) return

	sending.value = true
	try {
		const response = await sendOtp(normalised, await collectDevice())
		toast.success("OTP Sent", "Check your mobile for the verification code")
		emit("sent", createAttempt(response, normalised))
	} catch (sendError) {
		notifyLoginError(sendError, "Failed to send OTP")
		focusMobileNumber()
	} finally {
		sending.value = false
	}
}

async function submitPasskey() {
	const normalised = getMobileNumber()
	if (!normalised) return

	signingIn.value = true
	try {
		emit("signed-in", await signInWithPasskey(normalised))
	} catch (signInError) {
		if (isPromptDismissed(signInError)) toast.warn("Passkey", "No passkey was used. Try again or use OTP.")
		else notifyLoginError(signInError, "Passkey sign-in failed")
	} finally {
		signingIn.value = false
	}
}
</script>

<template>
	<form ref="form" class="flex flex-col gap-4" novalidate @submit.prevent="submit">
		<Input
			:model-value="mobileNumber"
			label="Mobile Number"
			type="tel"
			icon="phone"
			required
			inputmode="numeric"
			autocomplete="tel-national"
			placeholder="9876543210"
			:aria-invalid="isInvalid || undefined"
			autofocus
			@update:model-value="mobileNumber = cleanMobileInput($event)"
		/>
		<Button variant="solid" type="submit" block class="min-h-12 rounded-[12px] text-sm" :loading="sending" :disabled="signingIn">Send OTP</Button>
		<Button
			v-if="showsPasskey"
			variant="outline"
			block
			class="min-h-12 rounded-[12px] text-sm"
			:loading="signingIn"
			:disabled="sending"
			data-passkey-login
			@click="submitPasskey"
		>
			Sign in with passkey
		</Button>
	</form>
</template>
