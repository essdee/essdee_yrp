export const MOBILE_NUMBER_LENGTH = 10

export function normaliseMobileNumber(value) {
	const digits = String(value ?? "").replace(/\D/g, "")
	return digits.length < MOBILE_NUMBER_LENGTH ? "" : digits.slice(-MOBILE_NUMBER_LENGTH)
}

export function digitsOnly(value, maxLength) {
	return String(value ?? "")
		.replace(/\D/g, "")
		.slice(0, maxLength)
}

export function cleanMobileInput(value) {
	const digits = String(value ?? "").replace(/\D/g, "")
	return digits.length > MOBILE_NUMBER_LENGTH ? digits.slice(-MOBILE_NUMBER_LENGTH) : digits
}
