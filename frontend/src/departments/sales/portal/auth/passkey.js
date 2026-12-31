import * as api from "@/api/passkeys"

export const CONFIRMATION_NEEDED = "PasskeyConfirmationNeeded"

export function toBase64url(buffer) {
	const binary = String.fromCharCode(...new Uint8Array(buffer))
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function fromBase64url(value) {
	const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=")
	return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer
}

const toDescriptor = (descriptor) => ({ ...descriptor, id: fromBase64url(descriptor.id) })

/** The browser's `PublicKeyCredentialRequestOptions` from the server's WebAuthn JSON. */
export function parseRequestOptions(options) {
	return { ...options, challenge: fromBase64url(options.challenge), allowCredentials: (options.allowCredentials ?? []).map(toDescriptor) }
}

/** The browser's creation options; `credProps` reports whether the passkey is discoverable. */
export function parseCreationOptions(options) {
	return {
		...options,
		challenge: fromBase64url(options.challenge),
		user: { ...options.user, id: fromBase64url(options.user.id) },
		excludeCredentials: (options.excludeCredentials ?? []).map(toDescriptor),
		extensions: { ...options.extensions, credProps: true },
	}
}

/** `PublicKeyCredential.toJSON()`, also for browsers without it. */
export function credentialToJSON(credential) {
	if (typeof credential.toJSON === "function") return credential.toJSON()
	const { response } = credential
	const json = {
		id: credential.id,
		rawId: toBase64url(credential.rawId),
		type: credential.type,
		authenticatorAttachment: credential.authenticatorAttachment ?? null,
		clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
		response: { clientDataJSON: toBase64url(response.clientDataJSON) },
	}
	if (response.attestationObject) {
		json.response.attestationObject = toBase64url(response.attestationObject)
		json.response.transports = response.getTransports?.() ?? []
	} else {
		json.response.authenticatorData = toBase64url(response.authenticatorData)
		json.response.signature = toBase64url(response.signature)
		json.response.userHandle = response.userHandle ? toBase64url(response.userHandle) : null
	}
	return json
}

export function isPasskeySupported() {
	return typeof globalThis.PublicKeyCredential === "function" && Boolean(globalThis.navigator?.credentials)
}

/** True when this browser and the server both support passkey sign-in; the passkey UI shows only then. */
export async function hasPasskeyLogin() {
	if (!isPasskeySupported()) return false
	try {
		return Boolean((await api.getPasskeyCapability()).passkey_login)
	} catch {
		return false
	}
}

async function signWithPasskey({ state_id, options }) {
	const credential = await navigator.credentials.get({ publicKey: parseRequestOptions(options) })
	return [state_id, credentialToJSON(credential)]
}

/** Sign in with a passkey of the number's login; resolves to the login reply of `verify_otp`. */
export async function signInWithPasskey(mobileNumber) {
	return api.finishPasskeyLogin(...(await signWithPasskey(await api.beginPasskeyLogin(mobileNumber))))
}

export async function confirmWithPasskey() {
	return api.finishPasskeyConfirmation(...(await signWithPasskey(await api.beginPasskeyConfirmation())))
}

/** Run a passkey change; when the server asks for a passkey confirmation, confirm and run it once more. */
export async function runConfirmed(change, confirm = confirmWithPasskey) {
	try {
		return await change()
	} catch (error) {
		if (error?.excType !== CONFIRMATION_NEEDED) throw error
		await confirm()
		return change()
	}
}

export async function createPasskey() {
	const { state_id, options } = await api.beginPasskeyRegistration()
	const credential = await navigator.credentials.create({ publicKey: parseCreationOptions(options) })
	return api.finishPasskeyRegistration(state_id, credentialToJSON(credential))
}

/** The browser closed its passkey prompt: the user cancelled, or no passkey of this site exists. */
export function isPromptDismissed(error) {
	return error?.name === "NotAllowedError" || error?.name === "AbortError"
}
