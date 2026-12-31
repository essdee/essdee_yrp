import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { runInNewContext } from "node:vm"

import {
	THEME_STORAGE_KEY,
	WHITE_THEME_STORAGE_KEY,
	initializeTheme,
	initializeWhiteTheme,
	saveWhiteTheme,
	toggleTheme,
} from "../src/utils/themePreference.js"

const webPage = readFileSync(new URL("../../essdee_yrp/www/web.html", import.meta.url), "utf8")

function makeEnvironment({ defaultWhiteTheme = "on" } = {}) {
	const classes = new Set()
	const root = {
		classList: {
			contains: (name) => classes.has(name),
			toggle(name, force) {
				if (force) classes.add(name)
				else classes.delete(name)
			},
		},
		dataset: { defaultWhiteTheme },
	}
	const meta = {
		content: null,
		setAttribute(name, value) {
			if (name === "content") this.content = value
		},
	}
	return { root, meta }
}

for (const entry of ["../index.html", "../../essdee_yrp/www/web.html"]) {
	test(`${entry} restores the theme synchronously before assets or content`, () => {
		const html = readFileSync(new URL(entry, import.meta.url), "utf8")
		const head = html.match(/<head>([\s\S]*?)<\/head>/)[1]
		const script = head.match(/<script>([\s\S]*?)<\/script>/)
		assert.ok(script, "entry point needs an inline synchronous theme script")
		assert.ok(script.index < head.search(/<link|<style|<script\s/))

		for (const saved of ["dark", "light", null, "invalid"]) {
			const { root } = makeEnvironment()
			const localStorage = {
				getItem(key) {
					assert.ok([THEME_STORAGE_KEY, WHITE_THEME_STORAGE_KEY].includes(key))
					return key === THEME_STORAGE_KEY ? saved : null
				},
			}
			runInNewContext(script[1], { document: { documentElement: root }, localStorage })
			assert.equal(root.classList.contains("erp-dark"), saved === "dark")
		}
	})

	test(`${entry} starts even when storage access throws`, () => {
		const html = readFileSync(new URL(entry, import.meta.url), "utf8")
		const head = html.match(/<head>([\s\S]*?)<\/head>/)[1]
		const script = head.match(/<script>([\s\S]*?)<\/script>/)
		assert.ok(script, "entry point needs an inline synchronous theme script")
		for (const failGetter of [true, false]) {
			const { root } = makeEnvironment()
			const context = { document: { documentElement: root } }
			Object.defineProperty(context, "localStorage", {
				get() {
					if (failGetter) throw new Error("storage blocked")
					return { getItem() { throw new Error("read blocked") } }
				},
			})
			assert.doesNotThrow(() => runInNewContext(script[1], context))
			assert.equal(root.classList.contains("erp-dark"), false)
			assert.equal(root.classList.contains("erp-white"), true)
		}
	})

	test(`${entry} applies the White theme choice, or the page default, before first paint`, () => {
		const html = readFileSync(new URL(entry, import.meta.url), "utf8")
		const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
		for (const dark of ["dark", "light"]) {
			for (const [saved, fallback, expected] of [["on", "off", true], ["off", "on", false], [null, "on", true], [null, "off", false], ["invalid", "on", true]]) {
				const { root } = makeEnvironment({ defaultWhiteTheme: fallback })
				const localStorage = { getItem: (key) => key === WHITE_THEME_STORAGE_KEY ? saved : dark }
				runInNewContext(script, { document: { documentElement: root }, localStorage })
				assert.equal(root.classList.contains("erp-white"), expected)
				assert.equal(root.classList.contains("erp-dark"), dark === "dark")
				assert.equal(initializeWhiteTheme({ storage: localStorage, root, meta: makeEnvironment().meta }), expected)
			}
		}
	})
}

test("users without a choice get the White theme, set once on the served page", () => {
	assert.match(webPage, /<html lang="en" data-default-white-theme="on">/)
	assert.match(webPage, /<meta name="theme-color"/)
	assert.match(readFileSync(new URL("../vite.config.js", import.meta.url), "utf8"), /www\/web\.html/)
})

test("White theme and light/dark switch and persist separately, and the browser bar follows both", () => {
	const { root, meta } = makeEnvironment()
	const saved = new Map([[THEME_STORAGE_KEY, "dark"]])
	const storage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
	initializeTheme({ storage, root, meta })
	initializeWhiteTheme({ storage, root, meta })
	assert.equal(meta.content, "#0d0f11")

	saveWhiteTheme(false, { storage, root, meta })
	assert.equal(root.classList.contains("erp-white"), false)
	assert.equal(root.classList.contains("erp-dark"), true)
	assert.equal(meta.content, "#0d0e0d")
	assert.deepEqual([...saved], [[THEME_STORAGE_KEY, "dark"], [WHITE_THEME_STORAGE_KEY, "off"]])

	toggleTheme({ storage, root, meta })
	assert.equal(root.classList.contains("erp-white"), false)
	assert.equal(meta.content, "#ffffff")
	saveWhiteTheme(true, { storage, root, meta })
	assert.deepEqual([...saved], [[THEME_STORAGE_KEY, "light"], [WHITE_THEME_STORAGE_KEY, "on"]])
})

test("every White token overrides a base token, and dark White covers what light White leaves to dark", () => {
	const css = readFileSync(new URL("../src/styles/enterprise.css", import.meta.url), "utf8")
	const tokens = (selector) => {
		const start = css.indexOf(`\n${selector} {`)
		return [...css.slice(start, css.indexOf("}", start)).matchAll(/^\t(--erp-[\w-]+):/gm)].map((match) => match[1])
	}
	const base = [...css.slice(0, css.indexOf("}")).matchAll(/^\t(--erp-[\w-]+):/gm)].map((match) => match[1])
	const light = tokens(":root.erp-white"), dark = tokens(":root.erp-white.erp-dark")
	assert.ok(light.length && dark.length)
	assert.deepEqual([...light, ...dark].filter((name) => !base.includes(name)), [])
	const themeOnly = ["--erp-dialog-mask", "--erp-overlay"]
	assert.deepEqual(light.filter((name) => !dark.includes(name) && !tokens(":root.erp-dark").includes(name)), themeOnly)
})

test("the White theme switch is in the top bar and, on narrow screens, in the account menu", async () => {
	const app = readFileSync(new URL("../src/App.vue", import.meta.url), "utf8")
	assert.match(app, /<span>White theme<\/span>\s*<ToggleSwitch input-id="app-white-theme" :model-value="isWhiteThemeOn"/)
	const { getAccountMenuItems } = await import("../src/components/navigation/accountMenu.js")
	const chosen = []
	const items = getAccountMenuItems({ isWhiteThemeOn: true, setWhiteTheme: (value) => chosen.push(value) }, { user: { roles: [] } })
	const item = items.find((entry) => entry.label === "White theme")
	assert.equal(item.checked, true)
	item.command()
	assert.deepEqual(chosen, [false])
})

test("first visit keeps the light theme", () => {
	const { root, meta } = makeEnvironment()
	const storage = { getItem: () => null }

	assert.equal(initializeTheme({ storage, root, meta }), "light")
	assert.equal(root.classList.contains("erp-dark"), false)
	assert.equal(root.dataset.theme, "light")
	assert.equal(meta.content, "#ffffff")
})

test("stored preference loads and the toggle persists both states", () => {
	const { root, meta } = makeEnvironment()
	const writes = []
	const storage = {
		getItem: () => "dark",
		setItem: (...args) => writes.push(args),
	}

	assert.equal(initializeTheme({ storage, root, meta }), "dark")
	assert.equal(root.classList.contains("erp-dark"), true)
	assert.equal(meta.content, "#0d0e0d")

	assert.equal(toggleTheme({ storage, root, meta }), "light")
	assert.equal(root.classList.contains("erp-dark"), false)
	assert.deepEqual(writes.at(-1), [THEME_STORAGE_KEY, "light"])

	assert.equal(toggleTheme({ storage, root, meta }), "dark")
	assert.equal(root.classList.contains("erp-dark"), true)
	assert.deepEqual(writes.at(-1), [THEME_STORAGE_KEY, "dark"])
})

test("an inaccessible localStorage getter does not prevent startup", () => {
	const previousWindow = globalThis.window
	const { root, meta } = makeEnvironment()

	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: Object.defineProperty({}, "localStorage", {
			get() {
				throw new Error("storage blocked")
			},
		}),
	})

	try {
		assert.doesNotThrow(() => initializeTheme({ root, meta }))
		assert.equal(root.dataset.theme, "light")
	} finally {
		if (previousWindow === undefined) delete globalThis.window
		else globalThis.window = previousWindow
	}
})
