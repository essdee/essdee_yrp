<script setup>
import { ref } from "vue"
import { storeToRefs } from "pinia"
import { useRouter } from "vue-router"
import AppLogo from "@/components/layout/AppLogo.vue"
import MobileStep from "@/components/login/MobileStep.vue"
import OtpStep from "@/components/login/OtpStep.vue"
import { getLandingRoute } from "@/router/guards"
import { clearAttempt, saveAttempt } from "@/auth/otp-attempt"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { useToastStore } from "@/stores/toast"

const boot = useBootStore()
const { branding } = storeToRefs(boot)
const session = useSessionStore()
const router = useRouter()

clearAttempt()
const attempt = ref(null)
const lastMobileNumber = ref(attempt.value?.mobileNumber ?? "")

function setAttempt(nextAttempt) {
	attempt.value = nextAttempt
	saveAttempt(nextAttempt)
}

function changeNumber() {
	lastMobileNumber.value = attempt.value.mobileNumber
	attempt.value = null
	clearAttempt()
}

async function finishLogin(result) {
	clearAttempt()
	session.signIn(result)
	await boot.refresh()
	useToastStore().success("Logged In", "Welcome back!")
	await router.replace(getLandingRoute(router))
}
</script>

<template>
	<!-- Fusion centres the card in the top 80% of the screen. -->
	<main class="min-h-dvh bg-canvas">
		<div class="flex min-h-[80vh] items-center justify-center p-4">
			<section class="flex w-full max-w-[400px] flex-col gap-3 rounded-[12px] bg-surface-cards p-3 text-left shadow-[0_1px_2px_rgba(23,23,23,0.035),0_10px_24px_-12px_rgba(23,23,23,0.12)] md:p-3.5" data-login-card>
				<header class="flex flex-col items-center gap-2 pt-2 pb-1 text-center">
					<AppLogo class="h-14 rounded-xl bg-white px-3" />
					<div class="mt-1">
						<h1 class="text-2xl font-bold text-ink-gray-9">{{ branding.appName }}</h1>
						<p class="mt-0.5 text-base text-ink-gray-5">{{ attempt ? "Enter the code sent to your phone" : "Enter your mobile to sign in" }}</p>
					</div>
				</header>
				<OtpStep
					v-if="attempt"
					:key="attempt.attempt"
					:attempt="attempt"
					@resent="setAttempt"
					@verified="finishLogin"
					@change-number="changeNumber"
					@restart="changeNumber"
				/>
				<MobileStep v-else :initial-mobile-number="lastMobileNumber" @sent="setAttempt" @signed-in="finishLogin" />
			</section>
		</div>
	</main>
</template>
