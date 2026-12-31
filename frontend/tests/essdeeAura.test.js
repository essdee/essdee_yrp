import assert from "node:assert/strict"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { AURA_COMPONENTS } from "../src/styles/essdeeAura.js"

const NON_THEMED_PRIMEVUE_IMPORTS = new Set([
	"column",
	"columngroup",
	"config",
	"confirmationservice",
	"inputicon",
	"row",
	"tab",
	"tablist",
	"tabpanel",
	"tabpanels",
	"toastservice",
	"useconfirm",
	"usetoast",
])

function collectPrimeVueImports(dir, found = new Set()) {
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry)
		const info = statSync(full)
		if (info.isDirectory()) {
			collectPrimeVueImports(full, found)
			continue
		}
		if (!/\.(vue|js|ts|mjs)$/.test(entry)) continue
		const text = readFileSync(full, "utf8")
		for (const match of text.matchAll(/from\s+["']primevue\/([^"']+)["']/g)) {
			found.add(match[1].split("/")[0].toLowerCase())
		}
	}
	return found
}

test("EssdeeAura registers an Aura theme for every PrimeVue component imported in frontend/src", () => {
	const srcDir = fileURLToPath(new URL("../src", import.meta.url))
	const imported = collectPrimeVueImports(srcDir)
	const missing = [...imported]
		.filter((name) => !NON_THEMED_PRIMEVUE_IMPORTS.has(name) && !(name in AURA_COMPONENTS))
		.sort()
	assert.deepEqual(missing, [], `Missing Aura themes in essdeeAura.js: ${missing.join(", ")}`)
})
