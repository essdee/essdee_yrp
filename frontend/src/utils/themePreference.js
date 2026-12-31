export const THEME_STORAGE_KEY = "essdee-yrp-theme"
export const WHITE_THEME_STORAGE_KEY = "essdee-yrp-white-theme"

const DARK_THEME = "dark"
const LIGHT_THEME = "light"

function normalizedTheme(theme) {
	return theme === DARK_THEME ? DARK_THEME : LIGHT_THEME
}

function browserRoot(root) {
	return root ?? globalThis.document?.documentElement
}

function browserMeta(meta) {
	return meta ?? globalThis.document?.querySelector('meta[name="theme-color"]')
}

function browserStorage(storage) {
	if (storage !== undefined) return storage
	try {
		return globalThis.window?.localStorage
	} catch {
		return null
	}
}

export function currentTheme({ root } = {}) {
	return browserRoot(root)?.classList.contains("erp-dark") ? DARK_THEME : LIGHT_THEME
}

function updateBrowserBar({ root, meta }) {
	const isDark = currentTheme({ root }) === DARK_THEME
	const darkColour = isWhiteTheme({ root }) ? "#0d0f11" : "#0d0e0d"
	browserMeta(meta)?.setAttribute("content", isDark ? darkColour : "#ffffff")
}

export function isWhiteTheme({ root } = {}) {
	return Boolean(browserRoot(root)?.classList.contains("erp-white"))
}

export function applyTheme(theme, { root, meta } = {}) {
	const nextTheme = normalizedTheme(theme)
	const themeRoot = browserRoot(root)
	themeRoot?.classList.toggle("erp-dark", nextTheme === DARK_THEME)
	if (themeRoot) themeRoot.dataset.theme = nextTheme
	updateBrowserBar({ root, meta })
	return nextTheme
}

export function initializeTheme({ storage, root, meta } = {}) {
	let storedTheme = LIGHT_THEME
	try {
		storedTheme = browserStorage(storage)?.getItem(THEME_STORAGE_KEY)
	} catch {
		// Storage can be unavailable in restricted browser contexts.
	}
	return applyTheme(storedTheme, { root, meta })
}

export function toggleTheme({ storage, root, meta } = {}) {
	const nextTheme = currentTheme({ root }) === DARK_THEME ? LIGHT_THEME : DARK_THEME
	applyTheme(nextTheme, { root, meta })
	try {
		browserStorage(storage)?.setItem(THEME_STORAGE_KEY, nextTheme)
	} catch {
		// Theme switching still works for the current page without persistence.
	}
	return nextTheme
}

/** Users without a saved choice follow `data-default-white-theme` on <html> in `www/web.html`. */
export function initializeWhiteTheme({ storage, root, meta } = {}) {
	let stored = null
	try {
		stored = browserStorage(storage)?.getItem(WHITE_THEME_STORAGE_KEY)
	} catch {
		// Storage can be unavailable in restricted browser contexts.
	}
	const choice = ["on", "off"].includes(stored) ? stored : browserRoot(root)?.dataset.defaultWhiteTheme
	return applyWhiteTheme(choice === "on", { root, meta })
}

export function applyWhiteTheme(isOn, { root, meta } = {}) {
	browserRoot(root)?.classList.toggle("erp-white", isOn)
	updateBrowserBar({ root, meta })
	return isOn
}

export function saveWhiteTheme(isOn, { storage, root, meta } = {}) {
	applyWhiteTheme(isOn, { root, meta })
	try {
		browserStorage(storage)?.setItem(WHITE_THEME_STORAGE_KEY, isOn ? "on" : "off")
	} catch {
		// Theme switching still works for the current page without persistence.
	}
	return isOn
}
