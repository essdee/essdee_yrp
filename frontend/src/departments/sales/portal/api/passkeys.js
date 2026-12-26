import { call } from "./client"

const PASSKEYS_API = "essdee_yrp_partner.api.passkeys"
const INLINE_ERRORS = { toastErrors: false }

export function getPasskeyCapability() {
	return call(`${PASSKEYS_API}.get_passkey_capability`, {}, { httpMethod: "GET", ...INLINE_ERRORS })
}

export function beginPasskeyLogin(mobileNumber) {
	return call(`${PASSKEYS_API}.begin_passkey_login`, { mobile_number: mobileNumber }, INLINE_ERRORS)
}

export function finishPasskeyLogin(stateId, credential) {
	return call(`${PASSKEYS_API}.finish_passkey_login`, { state_id: stateId, credential }, INLINE_ERRORS)
}

export function getPasskeys() {
	return call(`${PASSKEYS_API}.get_passkeys`, {}, { httpMethod: "GET", ...INLINE_ERRORS })
}

export function beginPasskeyRegistration() {
	return call(`${PASSKEYS_API}.begin_passkey_registration`, {}, INLINE_ERRORS)
}

export function finishPasskeyRegistration(stateId, credential) {
	return call(`${PASSKEYS_API}.finish_passkey_registration`, { state_id: stateId, credential }, INLINE_ERRORS)
}

export function removePasskey(name) {
	return call(`${PASSKEYS_API}.remove_passkey`, { name }, INLINE_ERRORS)
}

export function beginPasskeyConfirmation() {
	return call(`${PASSKEYS_API}.begin_passkey_confirmation`, {}, INLINE_ERRORS)
}

export function finishPasskeyConfirmation(stateId, credential) {
	return call(`${PASSKEYS_API}.finish_passkey_confirmation`, { state_id: stateId, credential }, INLINE_ERRORS)
}
