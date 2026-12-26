import { describe, expect, it } from "vitest"
import { collectDevice, getDeviceType, parseUserAgent } from "./device.js"

const AGENTS = {
	androidChrome:
		"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
	iphoneSafari:
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
	windowsEdge:
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0",
	macFirefox:
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:144.0) Gecko/20100101 Firefox/144.0",
	androidTablet:
		"Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
}

describe("parseUserAgent", () => {
	it("reads os and browser from common agents", () => {
		expect(parseUserAgent(AGENTS.androidChrome)).toEqual({
			os: "Android",
			osVersion: "14",
			browser: "Chrome",
			browserVersion: "141.0.0.0",
		})
		expect(parseUserAgent(AGENTS.iphoneSafari)).toMatchObject({
			os: "iOS",
			osVersion: "18.5",
			browser: "Safari",
		})
		expect(parseUserAgent(AGENTS.windowsEdge)).toMatchObject({
			os: "Windows",
			osVersion: "10",
			browser: "Edge",
		})
		expect(parseUserAgent(AGENTS.macFirefox)).toMatchObject({
			os: "macOS",
			osVersion: "10.15",
			browser: "Firefox",
		})
		expect(parseUserAgent("")).toEqual({
			os: "",
			osVersion: "",
			browser: "",
			browserVersion: "",
		})
	})
})

describe("getDeviceType", () => {
	it("tells mobiles, tablets and desktops apart", () => {
		expect(getDeviceType(AGENTS.androidChrome)).toBe("mobile")
		expect(getDeviceType(AGENTS.iphoneSafari)).toBe("mobile")
		expect(getDeviceType(AGENTS.androidTablet)).toBe("tablet")
		expect(getDeviceType(AGENTS.macFirefox, { platform: "MacIntel", maxTouchPoints: 5 })).toBe(
			"tablet",
		)
		expect(getDeviceType(AGENTS.windowsEdge)).toBe("desktop")
	})
})

describe("collectDevice", () => {
	const screen = { width: 412, height: 915 }

	it("falls back to the user agent when client hints are missing", async () => {
		const navigator = {
			userAgent: AGENTS.androidChrome,
			language: "en-IN",
			maxTouchPoints: 5,
			platform: "Linux armv8l",
		}
		const device = await collectDevice({
			navigator,
			screen,
			innerWidth: 412,
			innerHeight: 839.4,
			devicePixelRatio: 2.625,
		})
		expect(device).toMatchObject({
			os: "Android",
			os_version: "14",
			browser: "Chrome",
			device_type: "mobile",
			screen: "412x915",
			viewport: "412x839",
			pixel_ratio: 2.625,
			language: "en-IN",
			touch_support: true,
			platform: "Linux armv8l",
		})
		expect(device.timezone).toBeTruthy()
	})

	it("prefers client hints when the browser offers them", async () => {
		const userAgentData = {
			mobile: false,
			platform: "Windows",
			getHighEntropyValues: async () => ({
				platformVersion: "15.0.0",
				fullVersionList: [
					{ brand: "Not=A?Brand", version: "24.0.0.0" },
					{ brand: "Chromium", version: "141.0.7390.55" },
					{ brand: "Google Chrome", version: "141.0.7390.55" },
				],
			}),
		}
		const navigator = {
			userAgent: AGENTS.windowsEdge.replace(/ Edg.*/, ""),
			userAgentData,
			maxTouchPoints: 0,
		}
		const device = await collectDevice({
			navigator,
			screen,
			innerWidth: 1280,
			innerHeight: 800,
			devicePixelRatio: 1,
		})
		expect(device).toMatchObject({
			os: "Windows",
			os_version: "15.0.0",
			browser: "Chrome",
			browser_version: "141.0.7390.55",
			device_type: "desktop",
			touch_support: false,
		})
	})

	it("never throws", async () => {
		expect(await collectDevice({})).toEqual({})
	})
})
