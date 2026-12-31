import { computed, reactive, toValue, watch } from "vue"

import { searchLink } from "../api/frappe.js"
import { canReadDoctype } from "../utils/linkTarget.js"

/** Doctypes whose ID is a code, so fields show the record's title instead. */
const TITLE_DOCTYPES = new Set([
	"Customer",
	"Item",
	"SD YRP Cutting Marker",
	"Sales Person",
	"Supplier",
	"Warehouse",
	"YRP Item Attribute Value",
])
const BATCH_SIZE = 50

const titles = reactive(new Map())
const queued = new Map()

const titleKey = (doctype, name) => `${doctype}::${name}`

async function loadTitles(doctype, names) {
	try {
		const rows = await searchLink(doctype, "", { name: ["in", names] }, names.length)
		const labels = new Map(rows.map((row) => [String(row.name), String(row.label || "").trim()]))
		for (const name of names) titles.set(titleKey(doctype, name), labels.get(name) || "")
	} catch {
		// The ID stays visible; the next field that shows it asks again.
		for (const name of names) titles.delete(titleKey(doctype, name))
	}
}

function flush() {
	for (const [doctype, names] of queued) {
		const pending = [...names]
		while (pending.length) loadTitles(doctype, pending.splice(0, BATCH_SIZE))
	}
	queued.clear()
}

/** Asks once per record; records shown together share one request. */
function requestTitle(doctype, name) {
	const key = titleKey(doctype, name)
	if (titles.has(key)) return
	titles.set(key, "")
	if (!queued.size) setTimeout(flush, 0)
	if (!queued.has(doctype)) queued.set(doctype, new Set())
	queued.get(doctype).add(name)
}

/** Title of the record a Link value points to, or "" while unknown or when the ID is the title. */
export function useLinkTitle(doctype, name) {
	const record = computed(() => {
		const target = toValue(doctype)
		const value = String(toValue(name) ?? "").trim()
		return value && TITLE_DOCTYPES.has(target) && canReadDoctype(target) ? { doctype: target, name: value } : null
	})
	watch(record, (current) => { if (current) requestTitle(current.doctype, current.name) }, { immediate: true })
	return computed(() => (record.value && titles.get(titleKey(record.value.doctype, record.value.name))) || "")
}
