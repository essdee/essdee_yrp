import { readFileSync, readdirSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

const SOURCE = new URL("..", import.meta.url).pathname
const PARTNER = String.raw`essdee_yrp_partner\.`
/** Every way a method name or URL reaches the server; each target must be a partner API. */
const RULES = [
	new RegExp(String.raw`\b(?:call|createApi)\(\s*(["'\x60])(?!${PARTNER}|\$\{)[^"'\x60]*\1\)?`, "g"),
	new RegExp(String.raw`\bconst [A-Z_]*(?:METHOD|MODULE|API)\s*=\s*(["'\x60])(?!(?:/api/method/)?${PARTNER})[^"'\x60]*\1`, "g"),
	new RegExp(String.raw`(?<![@.\w])/api/(?!method/(?:${PARTNER}|\$\{))[^"'\x60\s]*`, "g"),
	/(["'])(?:frappe|erpnext)\.[^"']*\1/g,
	/\/app\/|\/printview/g,
]
/** Calls that wait for their partner endpoint; the batch that adds it removes the entry. */
const PENDING = {}

/** Portal source files; tests and their fixtures quote Frappe methods as data. */
function getSourceFiles(folder) {
	return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const path = join(folder, entry.name)
		if (entry.isDirectory()) return entry.name === "fixtures" ? [] : getSourceFiles(path)
		return /\.(js|vue)$/.test(entry.name) && !entry.name.endsWith(".test.js") ? [path] : []
	})
}

const getViolations = (text) => RULES.flatMap((rule) => [...text.matchAll(rule)].map((match) => match[0]))

function getMatches() {
	return getSourceFiles(SOURCE).flatMap((path) => {
		const file = relative(SOURCE, path)
		return getViolations(readFileSync(path, "utf8")).map((violation) => `${file}: ${violation}`)
	})
}

describe("portal API boundary", () => {
	it("calls only partner APIs, never Frappe methods, desk or print views", () => {
		const pending = Object.entries(PENDING).flatMap(([file, patterns]) => patterns.map((pattern) => `${file}: ${pattern}`))
		expect(getMatches().filter((match) => !pending.includes(match))).toEqual([])
	})

	it("keeps a pending entry only while its call is still there", () => {
		const matches = getMatches()
		for (const [file, patterns] of Object.entries(PENDING)) {
			for (const pattern of patterns) expect(matches).toContain(`${file}: ${pattern}`)
		}
	})

	it.each([
		'call("frappe.auth.get_logged_user")',
		'call("run_doc_method", args)',
		"call(`upload_file`, args)",
		'createApi("erpnext.stock.utils")',
		'const METHOD = "frappe.model.workflow.apply_workflow"',
		'const ITEM_API = "/api/method/erpnext.get_item"',
		'fetch("/api/resource/Item")',
		"fetch(`/api/method/frappe.client.get_list?${query}`)",
		'const path = "frappe.desk.reportview"',
		'window.open(`/app/sales-invoice/${name}`)',
		'window.open(`/printview?doctype=${doctype}`)',
	])("blocks %s", (code) => {
		expect(getViolations(code)).not.toEqual([])
	})

	it.each([
		'call("essdee_yrp_partner.api.common.search_link", args)',
		"call(`${MODULE}.get_detail`, args)",
		"call(METHOD, args)",
		'createApi("essdee_yrp_partner.api.orders")',
		'const MODULE = "essdee_yrp_partner.api.return_goods"',
		'const BOOT_METHOD = "/api/method/essdee_yrp_partner.api.boot.get_boot"',
		"`/api/method/${MODULE}.download_invoice?${params}`",
		'import * as api from "@/api/return-goods"',
		'import { call } from "../api/client"',
	])("allows %s", (code) => {
		expect(getViolations(code)).toEqual([])
	})
})
