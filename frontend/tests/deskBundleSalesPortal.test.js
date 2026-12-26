import assert from "node:assert/strict"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const APP = fileURLToPath(new URL("../..", import.meta.url))
const DESK = path.join(APP, "essdee_yrp/public/js")
const IMPORTS = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g

function listSources(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name)
		if (entry.isDirectory()) return entry.name === "node_modules" ? [] : listSources(full)
		return /\.(js|vue)$/.test(entry.name) ? [full] : []
	})
}

function resolveImport(from, specifier) {
	const base = path.resolve(path.dirname(from), specifier)
	return ["", ".js", ".vue", "/index.js"].map((end) => base + end).find((file) => existsSync(file) && statSync(file).isFile())
}

test("Desk bundles never reach the Sales portal, whose @/ alias only Vite knows", () => {
	const importer = new Map(listSources(DESK).map((file) => [file, null]))
	const queue = [...importer.keys()]
	const aliased = []
	while (queue.length) {
		const file = queue.shift()
		for (const [, specifier] of readFileSync(file, "utf8").matchAll(IMPORTS)) {
			if (specifier.startsWith("@/")) aliased.push(`${path.relative(APP, file)} imports ${specifier}`)
			const target = specifier.startsWith(".") && resolveImport(file, specifier)
			if (!target || importer.has(target)) continue
			importer.set(target, file)
			queue.push(target)
		}
	}
	assert.ok([...importer.keys()].some((file) => file.includes("frontend/src/departments/registry.js")), "walk covers shared /web files")
	assert.deepEqual(aliased, [])
})
