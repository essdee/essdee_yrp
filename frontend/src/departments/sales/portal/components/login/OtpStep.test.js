// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import OtpStep from "./OtpStep.vue"
import { resendOtp } from "@/api/auth"

vi.mock("@/api/auth", () => ({ resendOtp: vi.fn(), verifyOtp: vi.fn() }))
let app

afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
	vi.clearAllMocks()
})

it("keeps the final resend available and restarts when the server refuses it", async () => {
	const restart = vi.fn()
	resendOtp.mockRejectedValue(new Error("Resend limit reached"))
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(OtpStep, {
		attempt: { attempt: "localotp12", mobileNumber: "9000000000", otpLength: 4, resendsLeft: 0, resendAt: 0 },
		onRestart: restart,
	}).use(createPinia())
	app.mount(root)
	await nextTick()
	const resend = [...root.querySelectorAll("button")].find((button) => button.textContent.trim() === "Resend OTP")
	expect(resend).toBeDefined()
	expect(resend.disabled).toBe(false)
	resend.click()
	await nextTick()
	await nextTick()
	expect(resendOtp).toHaveBeenCalledWith("localotp12")
	expect(restart).toHaveBeenCalledOnce()
})
