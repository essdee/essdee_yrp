export function getSafeRedirect(value) {
	if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null
	return value.startsWith("/login") ? null : value
}
