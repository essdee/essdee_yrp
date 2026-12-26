import { startTheme } from "./theme"

const DENSITY_KEY = "partner:density"
let densityPreference = "compact"

export function applyAppearance() {
	startTheme()
	try {
		densityPreference = localStorage.getItem(DENSITY_KEY) || densityPreference
	} catch { /* Storage may be disabled by the browser. */ }
	document.documentElement.dataset.density = densityPreference
}

export function getDensity() {
	return document.documentElement.dataset.density
}

export function setDensity(density) {
	densityPreference = density
	try { localStorage.setItem(DENSITY_KEY, density) } catch { /* Keep the in-memory preference. */ }
	document.documentElement.dataset.density = density
}

export function applyBranding({ appName, favicon }) {
	document.title = appName
	if (!favicon) {
		document.querySelector("link[rel='icon']")?.remove()
		return
	}
	let link = document.querySelector("link[rel='icon']")
	if (!link) {
		link = document.createElement("link")
		link.rel = "icon"
		document.head.append(link)
	}
	link.href = favicon
}
