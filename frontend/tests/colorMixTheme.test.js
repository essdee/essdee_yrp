import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import test from "node:test"

const sourceFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
	const path = `${dir}/${entry.name}`
	if (entry.isDirectory()) return sourceFiles(path)
	return /\.(vue|css)$/.test(entry.name) ? [path] : []
})

test("F-G08 colour mixes tint over the theme surface, never hard-coded white", () => {
	const root = new URL("../src", import.meta.url).pathname
	// `portal/styles/tokens.css` is the unimported verbatim copy kept for copied snapshot tests; /web loads `portal/styles/web-portal.css`.
	const offenders = sourceFiles(root)
		.filter((path) => !path.endsWith("/departments/sales/portal/styles/tokens.css"))
		.filter((path) => /color-mix\([^;]*,\s*white\)/.test(readFileSync(path, "utf8")))
	assert.deepEqual(offenders, [])
})
