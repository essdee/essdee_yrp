const OS_PATTERNS = [
	["Windows", /Windows NT ([\d.]+)/],
	["Android", /Android ([\d.]+)/],
	["iOS", /(?:iPhone|iPad|iPod).*? OS ([\d_]+)/],
	["macOS", /Mac OS X ([\d_.]+)/],
	["ChromeOS", /CrOS \S+ ([\d.]+)/],
	["Linux", /Linux()/],
]
const BROWSER_PATTERNS = [
	["Edge", /Edg(?:A|iOS)?\/([\d.]+)/],
	["Opera", /OPR\/([\d.]+)/],
	["Samsung Internet", /SamsungBrowser\/([\d.]+)/],
	["Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/],
	["Chrome", /(?:Chrome|CriOS)\/([\d.]+)/],
	["Safari", /Version\/([\d.]+).*Safari/],
]
const WINDOWS_VERSIONS = { "10.0": "10", 6.3: "8.1", 6.2: "8", 6.1: "7" }

function matchFirst(patterns, userAgent) {
	for (const [name, pattern] of patterns) {
		const match = userAgent.match(pattern)
		if (match) return { name, version: (match[1] ?? "").replace(/_/g, ".") }
	}
	return { name: "", version: "" }
}

export function parseUserAgent(userAgent = "") {
	const os = matchFirst(OS_PATTERNS, userAgent)
	const browser = matchFirst(BROWSER_PATTERNS, userAgent)
	const osVersion =
		os.name === "Windows" ? (WINDOWS_VERSIONS[os.version] ?? os.version) : os.version
	return { os: os.name, osVersion, browser: browser.name, browserVersion: browser.version }
}

export function getDeviceType(
	userAgent = "",
	{ isMobileHint, maxTouchPoints = 0, platform = "" } = {},
) {
	const isIpadDesktopMode = platform === "MacIntel" && maxTouchPoints > 1
	if (/iPad|Tablet/i.test(userAgent) || isIpadDesktopMode) return "tablet"
	if (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)) return "tablet"
	if (isMobileHint || /Mobi|iPhone|iPod/i.test(userAgent)) return "mobile"
	return "desktop"
}

async function getHighEntropyHints(userAgentData) {
	try {
		return await userAgentData.getHighEntropyValues(["platformVersion", "fullVersionList"])
	} catch {
		return {}
	}
}

function pickBrand(fullVersionList = []) {
	const brands = fullVersionList.filter((entry) => !/Not.?A.?Brand|Chromium/i.test(entry.brand))
	return brands.find((entry) => !/Google Chrome/i.test(entry.brand)) ?? brands[0]
}

async function getClientHints(userAgentData) {
	if (!userAgentData?.getHighEntropyValues) return {}
	const hints = await getHighEntropyHints(userAgentData)
	const brand = pickBrand(hints.fullVersionList)
	return {
		os: userAgentData.platform || undefined,
		osVersion: hints.platformVersion || undefined,
		browser: brand?.brand.replace(/^Google /, "") || undefined,
		browserVersion: brand?.version || undefined,
	}
}

function size(width, height) {
	return width && height ? `${Math.round(width)}x${Math.round(height)}` : undefined
}

export async function collectDevice(env = globalThis) {
	try {
		const { navigator, screen } = env
		const parsed = parseUserAgent(navigator.userAgent)
		const hints = await getClientHints(navigator.userAgentData)
		return {
			os: hints.os ?? parsed.os,
			os_version: hints.osVersion ?? parsed.osVersion,
			browser: hints.browser ?? parsed.browser,
			browser_version: hints.browserVersion ?? parsed.browserVersion,
			device_type: getDeviceType(navigator.userAgent, {
				isMobileHint: navigator.userAgentData?.mobile,
				maxTouchPoints: navigator.maxTouchPoints,
				platform: navigator.platform,
			}),
			screen: size(screen?.width, screen?.height),
			viewport: size(env.innerWidth, env.innerHeight),
			pixel_ratio: env.devicePixelRatio,
			language: navigator.language,
			timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			touch_support: (navigator.maxTouchPoints ?? 0) > 0,
			platform: navigator.userAgentData?.platform || navigator.platform,
		}
	} catch {
		return {}
	}
}
