const STORAGE_KEY = "partner:otp-attempt"

export function createAttempt(response, mobileNumber, now = Date.now()) {
	return {
		attempt: response.attempt,
		mobileNumber,
		otpLength: 4,
		resendsLeft: response.resends_left,
		resendAt: now + response.resend_after * 1000,
	}
}

export function getSecondsUntil(timestamp, now = Date.now()) {
	return Math.max(0, Math.ceil((timestamp - now) / 1000))
}

export function formatCountdown(seconds) {
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

export function loadAttempt(storage = window.sessionStorage) {
	try {
		const attempt = JSON.parse(storage.getItem(STORAGE_KEY))
		return attempt?.attempt ? attempt : null
	} catch {
		return null
	}
}

export function saveAttempt(attempt, storage = window.sessionStorage) {
	try {
		storage.setItem(STORAGE_KEY, JSON.stringify(attempt))
	} catch {
		// Storage can be unavailable in private mode; the attempt then lasts until refresh.
	}
}

export function clearAttempt(storage = window.sessionStorage) {
	try {
		storage.removeItem(STORAGE_KEY)
	} catch {
		// See saveAttempt.
	}
}
