import { call } from "./client"

const AUTH_API = "essdee_yrp_partner.api.auth"
const INLINE_ERRORS = { toastErrors: false }

export function sendOtp(mobileNumber, device) {
	return call(`${AUTH_API}.send_otp`, { mobile_number: mobileNumber, device }, INLINE_ERRORS)
}

export function resendOtp(attempt) {
	return call(`${AUTH_API}.resend_otp`, { attempt }, INLINE_ERRORS)
}

export function verifyOtp(attempt, otp) {
	return call(`${AUTH_API}.verify_otp`, { attempt, otp }, INLINE_ERRORS)
}

export function logout() {
	return call(`${AUTH_API}.logout`)
}
