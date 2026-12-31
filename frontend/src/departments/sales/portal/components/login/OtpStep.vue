<script setup>
import { nextTick, ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Input from "@/components/ui/Input.vue"
import { resendOtp, verifyOtp } from "@/api/auth"
import { digitsOnly } from "@/auth/mobile"
import { notifyLoginError } from "@/auth/login-errors"
import { requestPasskeyOffer } from "@/auth/passkey-offer"
import { createAttempt, formatCountdown } from "@/auth/otp-attempt"
import { useCountdown } from "@/composables/useCountdown"
import { useToastStore } from "@/stores/toast"

const props = defineProps({ attempt: { type: Object, required: true } })
/** `restart`: the attempt is gone (not found, or resend refused), so the user starts again from the number. */
const emit = defineEmits(["resent", "verified", "change-number", "restart"])

const toast = useToastStore()
const form = ref(null)
const otp = ref("")
const isInvalid = ref(false)
const verifying = ref(false)
const resending = ref(false)
const secondsUntilResend = useCountdown(() => props.attempt.resendAt)

async function focusOtp() {
	await nextTick()
	form.value?.querySelector("input")?.focus()
}

/** Fusion handleVerifyOTP: a short code warns; a refusal toasts and keeps the code, a missing attempt restarts. */
async function verify() {
	if (verifying.value) return
	isInvalid.value = otp.value.length !== props.attempt.otpLength
	if (isInvalid.value) {
		toast.warn("Required", `OTP must be exactly ${props.attempt.otpLength} digits`)
		return focusOtp()
	}

	verifying.value = true
	try {
		const result = await verifyOtp(props.attempt.attempt, otp.value)
		requestPasskeyOffer(result.user)
		emit("verified", result)
	} catch (verifyError) {
		notifyLoginError(verifyError, "Invalid OTP")
		if (verifyError.isNotFound) emit("restart")
		else focusOtp()
	} finally {
		verifying.value = false
	}
}

/** Fusion handleResendOTP: any failure drops the attempt and asks for the number again. */
async function resend() {
	resending.value = true
	try {
		const response = await resendOtp(props.attempt.attempt)
		toast.success("OTP Resent", "A new code has been sent to your phone")
		emit("resent", createAttempt(response, props.attempt.mobileNumber))
	} catch {
		toast.warn("Retry required", "Please request a new OTP with your mobile number")
		emit("restart")
	} finally {
		resending.value = false
	}
}
</script>

<template>
	<form ref="form" class="flex flex-col gap-4" novalidate @submit.prevent="verify">
		<p class="text-sm text-ink-gray-5">
			Enter the {{ attempt.otpLength }} digit OTP sent to
			<span class="font-medium whitespace-nowrap text-ink-gray-8"
				>+91 {{ attempt.mobileNumber }}</span
			>
		</p>
		<Input
			:model-value="otp"
			label="Verification Code"
			placeholder="Enter OTP"
			inputmode="numeric"
			pattern="[0-9]*"
			autocomplete="one-time-code"
			:maxlength="attempt.otpLength"
			:aria-invalid="isInvalid || undefined"
			class="tracking-[0.3em]"
			autofocus
			@update:model-value="otp = digitsOnly($event, attempt.otpLength)"
		/>
		<Button
			variant="solid"
			type="submit"
			block
			:loading="verifying"
			class="min-h-12 rounded-xl text-sm"
		>
			Verify &amp; Login
		</Button>
		<div class="flex items-center justify-between gap-2 text-sm">
			<button
				type="button"
				class="font-semibold text-accent hover:underline disabled:font-medium disabled:text-ink-gray-5 disabled:no-underline"
				:disabled="secondsUntilResend > 0 || resending"
				@click="resend"
			>
				{{
					secondsUntilResend > 0
						? `Resend in ${formatCountdown(secondsUntilResend)}`
						: "Resend OTP"
				}}
			</button>
		</div>
		<button type="button" class="w-full text-sm font-semibold text-accent hover:underline" @click="emit('change-number')">
			Change Mobile Number
		</button>
	</form>
</template>
