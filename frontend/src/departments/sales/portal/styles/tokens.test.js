import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8")
const sources = import.meta.glob(["../**/*.{vue,js,css}", "!../**/*.test.js"], { query: "?raw", import: "default", eager: true })

/** The custom properties of one selector block, in file order. */
function getBlock(selector) {
	const start = tokens.indexOf(`${selector} {`)
	const body = tokens.slice(start, tokens.indexOf("\n}", start))
	return Object.fromEntries([...body.matchAll(/^\t(--[\w-]+):\s*(.+);$/gm)].map(([, name, value]) => [name, value]))
}

describe("Essdee theme tokens", () => {
	const light = getBlock(":root")
	const dark = getBlock(':root[data-theme="dark"]')

	it("uses the mobile app's Essdee colours (lib/constants/app_tokens.dart)", () => {
		expect(light).toMatchObject({
			"--brand": "#330223",
			"--brand-pressed": "#4d1038",
			"--brand-soft": "#f4edf2",
			"--brand-outline": "#74345b",
			"--accent": "var(--brand)",
			"--accent-hover": "var(--brand-pressed)",
			"--accent-soft": "var(--brand-soft)",
			"--surface-selected": "var(--brand-soft)",
			"--ink-green-3": "#1e7b3a",
			"--ink-amber-3": "#9a5800",
			"--ink-red-4": "#b42318",
			"--ink-blue-3": "#1f5aa6",
			"--glass-surface": "rgba(255, 255, 255, 0.68)",
			"--glass-blur": "14px",
		})
		expect(dark).toMatchObject({ "--accent-soft": "var(--brand)", "--glass-surface": "rgba(26, 29, 32, 0.72)" })
	})

	it("matches the token snapshot", () => {
		expect({ light, dark }).toMatchSnapshot()
	})

	it("leaves no Fusion blue accent hard-coded outside the tokens", () => {
		const offenders = Object.entries(sources)
			.filter(([, source]) => /#077fa8|7,\s*127,\s*168/i.test(source))
			.map(([path]) => path)
		expect(offenders).toEqual([])
	})
})
