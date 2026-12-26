import { readonly, ref } from "vue"

const THEME_KEY = "partner:theme"
export const THEMES = ["light", "dark"]
const preference = ref(readPreference())

/** Legacy Fusion: an explicit Light or Dark choice, light by default. */
function readPreference() {
	try {
		const stored = localStorage.getItem(THEME_KEY)
		return THEMES.includes(stored) ? stored : "light"
	} catch {
		return "light"
	}
}

function applyTheme() {
	document.documentElement.dataset.theme = preference.value
}

export function startTheme() {
	applyTheme()
}

export function setTheme(theme) {
	preference.value = theme
	try {
		localStorage.setItem(THEME_KEY, theme)
	} catch {
		// The choice still applies for this page view.
	}
	applyTheme()
}

export function toggleTheme() {
	setTheme(preference.value === "dark" ? "light" : "dark")
}

export const themePreference = readonly(preference)
