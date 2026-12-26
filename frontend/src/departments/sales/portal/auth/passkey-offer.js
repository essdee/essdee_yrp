import { getPasskeys } from "@/api/passkeys"
import { hasPasskeyLogin } from "./passkey"

/** The user of the last OTP login, until the shell asks once whether to offer a passkey. */
let pendingUser = null

export function requestPasskeyOffer(user) {
	pendingUser = user
}

export function takePasskeyOffer() {
	const user = pendingUser
	pendingUser = null
	return user
}

/** Offer a passkey after an OTP login only when the user has none on any device. */
export async function shouldOfferPasskey(user) {
	if (!user || !(await hasPasskeyLogin())) return false
	try {
		return !(await getPasskeys()).length
	} catch {
		return false
	}
}
