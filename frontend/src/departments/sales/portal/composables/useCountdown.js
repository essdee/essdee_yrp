import { computed, onBeforeUnmount, ref } from "vue"
import { getSecondsUntil } from "@/auth/otp-attempt"

export function useCountdown(getDeadline) {
	const now = ref(Date.now())
	const timer = setInterval(() => (now.value = Date.now()), 1000)
	onBeforeUnmount(() => clearInterval(timer))
	return computed(() => getSecondsUntil(getDeadline(), now.value))
}
