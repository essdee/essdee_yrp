import { escapeHtml } from "../../../components/reports/printElement.js"
import { formatDisplayDate } from "../../../utils/dateFormat.js"
import { formatQuantity, plural } from "./dashboardFormat.js"
import { LOTS_CLOSED, isPpoOnlyRow, taDelayText, visibleProcessUom } from "./dashboardRows.js"

const MANDATORY_PRINT_COLUMN_ORDER = ["ppo", "lot", "item"]
const MANDATORY_PRINT_COLUMNS = new Set(MANDATORY_PRINT_COLUMN_ORDER)
const PRINT_COLUMNS_STORAGE_PREFIX = "essdee-planning-dashboard-print-columns:"

const NUMERIC_PRINT_COLUMNS = new Set([
	"ppo_qty",
	"process_delivered",
	"process_received",
	"cut",
	"stitch",
	"dispatch",
	"balance",
])

const FILTER_LABELS = {
	ppo: "PPO",
	lot: "Lot",
	item: "Item",
	product_category: "Category",
	location: "Location",
	status: "Status",
}

const PRINT_STYLES = `
* { box-sizing: border-box; }
html, body {
	margin: 0;
	padding: 0;
	background: #ffffff;
	color: #0f172a;
	font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
	font-size: 12.5px;
	line-height: 1.3;
	-webkit-print-color-adjust: exact;
	print-color-adjust: exact;
}
.pd-print { width: 100%; }
.pd-print__header {
	display: flex;
	justify-content: space-between;
	align-items: flex-end;
	gap: 12px;
	padding-bottom: 5px;
	margin-bottom: 6px;
	border-bottom: 2px solid #1e293b;
}
.pd-print__title { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: -0.01em; color: #0f172a; }
.pd-print__meta { margin: 2px 0 0; font-size: 10.5px; color: #475569; }
.pd-print__stamp { text-align: right; font-size: 10px; color: #475569; white-space: nowrap; }
.pd-print__stamp strong { display: block; color: #0f172a; font-size: 10.5px; }
.pd-print__filters {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 6px;
	margin: 0 0 6px;
	padding: 4px 6px;
	font-size: 10px;
	color: #334155;
	background: #f8fafc;
	border: 1px solid #cbd5e1;
	border-radius: 3px;
}
.pd-print__filters-label { font-weight: 700; color: #0f172a; text-transform: uppercase; letter-spacing: .04em; font-size: 9.5px; }
.pd-print__filter-chip {
	display: inline-block;
	padding: 1px 5px;
	background: #ffffff;
	border: 1px solid #cbd5e1;
	border-radius: 3px;
	color: #1e293b;
}
.pd-print__filter-chip b { font-weight: 700; color: #0f172a; }
.pd-print__table {
	width: 100%;
	border-collapse: collapse;
	font-variant-numeric: tabular-nums;
}
.pd-print__table thead { display: table-header-group; }
.pd-print__table th {
	padding: 4.5px 5px;
	text-align: left;
	font-size: 10px;
	font-weight: 700;
	letter-spacing: .02em;
	line-height: 1.2;
	text-transform: uppercase;
	color: #1e293b;
	background: #eef2f6;
	border: 1px solid #cbd5e1;
	border-bottom: 1.5px solid #64748b;
	vertical-align: bottom;
	white-space: nowrap;
}
.pd-print__table th.is-wrapped { white-space: normal; }
.pd-print__table td {
	padding: 4px 5px;
	font-size: 12.5px;
	text-align: left;
	border: 1px solid #dbe2ea;
	vertical-align: top;
	overflow-wrap: break-word;
}
.pd-print__table tbody tr {
	break-inside: avoid;
	page-break-inside: avoid;
}
.pd-print__table tbody tr:nth-child(even) td { background: #f8fafc; }
.pd-print__table th.is-index, .pd-print__table td.is-index {
	width: 22px;
	padding-left: 4px;
	padding-right: 4px;
	text-align: right;
	color: #64748b;
	white-space: nowrap;
}
.pd-print__table th.is-number, .pd-print__table td.is-number { text-align: right; }
.pd-print__table td.is-nowrap, .pd-print__table th.is-nowrap { white-space: nowrap; }
.pd-print__table td.is-strong { font-weight: 600; color: #0f172a; }
.pd-print__table td.is-negative { color: #b91c1c; font-weight: 700; }
.pd-print__table td.is-muted { color: #94a3b8; }
.pd-print__table tr.is-total td {
	font-weight: 700;
	color: #0f172a;
	background: #eef2f6 !important;
	border-top: 1.5px solid #64748b;
	border-bottom: 1.5px solid #64748b;
}
.pd-print__line { display: block; }
.pd-print__sub { display: block; margin-top: 1px; font-size: 10px; font-weight: 500; color: #64748b; }
.pd-print__empty { padding: 14px; text-align: center !important; color: #64748b; }

.pd-print--compact .pd-print__table th { padding: 4px 4px; font-size: 9.5px; }
.pd-print--compact .pd-print__table td { padding: 3.5px 4.5px; font-size: 11.5px; }
.pd-print--compact .pd-print__sub { font-size: 9.5px; }
.pd-print--dense .pd-print__table th { padding: 3.5px 3.5px; font-size: 9px; }
.pd-print--dense .pd-print__table td { padding: 3px 3.5px; font-size: 10.5px; }
.pd-print--dense .pd-print__sub { font-size: 9px; }
`

export function isMandatoryPrintColumn(key) {
	return MANDATORY_PRINT_COLUMNS.has(key)
}

export function printColumnStorageKey(userId) {
	const id = String(userId || "").trim() || "default"
	return `${PRINT_COLUMNS_STORAGE_PREFIX}${id}`
}

function getDefaultStorage() {
	try {
		return globalThis.localStorage
	} catch {
		return null
	}
}

function mandatoryColumnsInOrder(columns) {
	const byKey = new Map()
	for (const column of columns || []) {
		if (column?.key && isMandatoryPrintColumn(column.key) && !byKey.has(column.key)) {
			byKey.set(column.key, column)
		}
	}
	return MANDATORY_PRINT_COLUMN_ORDER.map((key) => byKey.get(key)).filter(Boolean)
}

function sanitizeColumnOrder(order) {
	if (!Array.isArray(order)) return []
	const seen = new Set()
	const clean = []
	for (const key of order) {
		if (typeof key !== "string" || !key || isMandatoryPrintColumn(key) || seen.has(key)) continue
		seen.add(key)
		clean.push(key)
	}
	return clean
}

function printColumnViewKey(columns) {
	const keys = []
	const seen = new Set()
	for (const column of columns || []) {
		if (!column?.key || isMandatoryPrintColumn(column.key) || seen.has(column.key)) continue
		seen.add(column.key)
		keys.push(column.key)
	}
	return keys.sort().join(",")
}

function sanitizeViewOrders(rawViewOrders) {
	if (!rawViewOrders || typeof rawViewOrders !== "object" || Array.isArray(rawViewOrders)) return {}
	const clean = {}
	for (const [viewKey, list] of Object.entries(rawViewOrders)) {
		if (!viewKey) continue
		const sanitized = sanitizeColumnOrder(list)
		if (sanitized.length) clean[viewKey] = sanitized
	}
	return clean
}

function sanitizeResetViews(rawResetViews) {
	if (!Array.isArray(rawResetViews)) return []
	const seen = new Set()
	const clean = []
	for (const key of rawResetViews) {
		if (typeof key !== "string" || !key || seen.has(key)) continue
		seen.add(key)
		clean.push(key)
	}
	return clean
}

function sameKeyList(first = [], second = []) {
	return first.length === second.length && first.every((key, index) => key === second[index])
}

function rebuildGlobalOrder(viewOrders, preferredLastViewKey = "") {
	const entries = Object.entries(viewOrders || {})
	if (!entries.length) return []
	const ordered = preferredLastViewKey
		? [...entries.filter(([key]) => key !== preferredLastViewKey), ...entries.filter(([key]) => key === preferredLastViewKey)]
		: entries
	let merged = []
	for (const [, list] of ordered) {
		merged = mergePrintColumnOrder(merged, list)
	}
	return merged
}

function extractPrintPreferences(rawPrefs) {
	if (!rawPrefs || typeof rawPrefs !== "object" || Array.isArray(rawPrefs)) {
		return { selected: {}, order: [], viewOrders: {}, resetViews: [] }
	}
	const hasStructuredSelected =
		rawPrefs.selected && typeof rawPrefs.selected === "object" && !Array.isArray(rawPrefs.selected)
	const sourceSelected = hasStructuredSelected ? rawPrefs.selected : rawPrefs
	const selected = {}
	for (const [key, value] of Object.entries(sourceSelected)) {
		if (typeof value === "boolean") selected[key] = value
	}
	const order = sanitizeColumnOrder(rawPrefs.order)
	const viewOrders = sanitizeViewOrders(rawPrefs.viewOrders)
	const resetViews = sanitizeResetViews(rawPrefs.resetViews).filter((viewKey) => !viewOrders[viewKey])
	return { selected, order, viewOrders, resetViews }
}

function formatLoadedPreferences({ selected, order, viewOrders, resetViews }) {
	const result = { ...selected }
	if (order.length) result.order = order
	if (Object.keys(viewOrders).length) result.viewOrders = viewOrders
	if (resetViews.length) result.resetViews = resetViews
	return result
}

/**
 * Loads saved print preferences for `userId`.
 * Supports both legacy flat `{ [columnKey]: boolean }` storage and structured `{ selected, order, viewOrders, resetViews }` storage.
 * Returns `{}` if unavailable or corrupted.
 */
export function loadPrintColumnPreferences(userId, storage = getDefaultStorage()) {
	try {
		const raw = storage?.getItem(printColumnStorageKey(userId))
		if (!raw) return {}
		const parsed = JSON.parse(raw)
		return formatLoadedPreferences(extractPrintPreferences(parsed))
	} catch {
		return {}
	}
}

/** Loads the user's saved optional print column order (per-view when `columns` is given, else global). */
export function loadPrintColumnOrder(userId, storage = getDefaultStorage(), columns = null) {
	const prefs = loadPrintColumnPreferences(userId, storage)
	if (columns) {
		const viewKey = printColumnViewKey(columns)
		if (prefs.resetViews?.includes(viewKey)) return []
		const viewOrder = prefs.viewOrders?.[viewKey]
		if (viewOrder?.length) return viewOrder
	}
	return prefs.order || []
}

/**
 * Merges a current view's optional column order into the user's previously saved order while
 * preserving the relative positions of columns hidden under other dashboard status filters.
 */
export function mergePrintColumnOrder(existingOrder = [], viewOrder = []) {
	const existing = sanitizeColumnOrder(existingOrder)
	const current = sanitizeColumnOrder(viewOrder)
	if (!current.length) return existing
	if (!existing.length) return current

	const result = [...current]
	const inResult = new Set(result)

	for (let i = 0; i < existing.length; i += 1) {
		const key = existing[i]
		if (inResult.has(key)) continue
		let insertAt = 0
		for (let j = i - 1; j >= 0; j -= 1) {
			const anchorIndex = result.indexOf(existing[j])
			if (anchorIndex !== -1) {
				insertAt = anchorIndex + 1
				break
			}
		}
		result.splice(insertAt, 0, key)
		inResult.add(key)
	}
	return result
}

/**
 * Resolves `columns` with mandatory columns pinned first in canonical order (`ppo`, `lot`, `item`),
 * followed by optional columns ordered according to `preferredOrder`, with unseen columns anchored
 * after their nearest preceding column in `columns` so filter-specific columns stay in place.
 */
export function resolveOrderedPrintColumns(columns, preferredOrder = []) {
	const mandatory = mandatoryColumnsInOrder(columns)
	const optionalByKey = new Map()
	const defaultOptional = []
	for (const column of columns || []) {
		if (!column?.key || isMandatoryPrintColumn(column.key) || optionalByKey.has(column.key)) continue
		optionalByKey.set(column.key, column)
		defaultOptional.push(column)
	}

	let orderList
	if (Array.isArray(preferredOrder)) {
		orderList = sanitizeColumnOrder(preferredOrder)
	} else {
		const viewKey = printColumnViewKey(columns)
		if (Array.isArray(preferredOrder?.resetViews) && preferredOrder.resetViews.includes(viewKey)) {
			return [...mandatory, ...defaultOptional]
		}
		const viewOrder = sanitizeColumnOrder(preferredOrder?.viewOrders?.[viewKey])
		orderList = viewOrder.length ? viewOrder : sanitizeColumnOrder(preferredOrder?.order)
	}
	if (!orderList.length) return [...mandatory, ...defaultOptional]

	const orderedKeys = []
	const seen = new Set()
	for (const key of orderList) {
		if (!optionalByKey.has(key) || seen.has(key)) continue
		seen.add(key)
		orderedKeys.push(key)
	}

	for (let i = 0; i < defaultOptional.length; i += 1) {
		const key = defaultOptional[i].key
		if (seen.has(key)) continue
		let insertAt = 0
		for (let j = i - 1; j >= 0; j -= 1) {
			const anchorIndex = orderedKeys.indexOf(defaultOptional[j].key)
			if (anchorIndex !== -1) {
				insertAt = anchorIndex + 1
				break
			}
		}
		orderedKeys.splice(insertAt, 0, key)
		seen.add(key)
	}

	return [...mandatory, ...orderedKeys.map((key) => optionalByKey.get(key))]
}

/**
 * Reorders one optional column (`fromKey`) to the position of another optional column (`toKey`).
 * Mandatory columns (`ppo`, `lot`, `item`) cannot be moved and always stay pinned first.
 */
export function reorderPrintColumns(columns, fromKey, toKey) {
	const mandatory = mandatoryColumnsInOrder(columns)
	const optional = (columns || []).filter((column) => column?.key && !isMandatoryPrintColumn(column.key))
	if (!fromKey || !toKey || fromKey === toKey) return [...mandatory, ...optional]
	if (isMandatoryPrintColumn(fromKey) || isMandatoryPrintColumn(toKey)) return [...mandatory, ...optional]
	const fromIndex = optional.findIndex((column) => column.key === fromKey)
	const toIndex = optional.findIndex((column) => column.key === toKey)
	if (fromIndex === -1 || toIndex === -1) return [...mandatory, ...optional]
	const nextOptional = [...optional]
	const [moved] = nextOptional.splice(fromIndex, 1)
	nextOptional.splice(toIndex, 0, moved)
	return [...mandatory, ...nextOptional]
}

/**
 * Merges the current view's column selections and optional column order into `userId`'s saved
 * preferences so choices and order for columns hidden under other status filters are preserved.
 */
export function savePrintColumnPreferences(
	userId,
	columns,
	selectedKeys,
	storage = getDefaultStorage(),
	orderedKeys = null,
) {
	const selected = new Set(selectedKeys || [])
	const existing = extractPrintPreferences(loadPrintColumnPreferences(userId, storage))
	const mergedSelected = { ...existing.selected }
	const viewOptionalKeys = []
	for (const column of columns || []) {
		if (!column?.key || isMandatoryPrintColumn(column.key)) continue
		mergedSelected[column.key] = selected.has(column.key)
		if (!viewOptionalKeys.includes(column.key)) viewOptionalKeys.push(column.key)
	}

	let mergedViewOrders = { ...existing.viewOrders }
	let mergedResetViews = [...existing.resetViews]
	let mergedOrder = [...existing.order]

	if (viewOptionalKeys.length) {
		let viewOrder
		if (Array.isArray(orderedKeys)) {
			const viewOptionalSet = new Set(viewOptionalKeys)
			const explicit = sanitizeColumnOrder(orderedKeys).filter((key) => viewOptionalSet.has(key))
			const explicitSet = new Set(explicit)
			viewOrder = [...explicit, ...viewOptionalKeys.filter((key) => !explicitSet.has(key))]
		} else {
			const currentViewOrder = resolveOrderedPrintColumns(columns, existing)
				.filter((column) => !isMandatoryPrintColumn(column.key))
				.map((column) => column.key)
			const viewOptionalSet = new Set(viewOptionalKeys)
			const selectedOptional = sanitizeColumnOrder(selectedKeys).filter((key) => viewOptionalSet.has(key))
			const selectedOptionalSet = new Set(selectedOptional)
			let cursor = 0
			viewOrder = currentViewOrder.map((key) => {
				if (!selectedOptionalSet.has(key)) return key
				const replacement = selectedOptional[cursor]
				cursor += 1
				return replacement
			})
		}

		const viewKey = printColumnViewKey(columns)
		const isDefaultViewOrder = sameKeyList(viewOrder, viewOptionalKeys)
		const inheritedOrder = resolveOrderedPrintColumns(columns, existing.order)
			.filter((column) => !isMandatoryPrintColumn(column.key))
			.map((column) => column.key)
		const isPassiveInherited =
			!existing.viewOrders[viewKey]
			&& !existing.resetViews.includes(viewKey)
			&& sameKeyList(viewOrder, inheritedOrder)

		if (isPassiveInherited) {
			// Passively printing an uncustomized view leaves global and per-view order untouched.
		} else if (isDefaultViewOrder) {
			delete mergedViewOrders[viewKey]
			const hasRemainingCustomViews = Object.keys(mergedViewOrders).length > 0
			const hasLegacyGlobalOnly = !Object.keys(existing.viewOrders).length && existing.order.length > 0
			const existingAllInView = existing.order.every((key) => viewOptionalKeys.includes(key))
			if (hasRemainingCustomViews) {
				if (!mergedResetViews.includes(viewKey)) mergedResetViews.push(viewKey)
				mergedOrder = rebuildGlobalOrder(mergedViewOrders)
			} else if (hasLegacyGlobalOnly && !existingAllInView) {
				if (!mergedResetViews.includes(viewKey)) mergedResetViews.push(viewKey)
				mergedOrder = [...existing.order]
			} else {
				mergedResetViews = []
				mergedOrder = []
			}
		} else {
			mergedViewOrders[viewKey] = [...viewOrder]
			mergedResetViews = mergedResetViews.filter((key) => key !== viewKey)
			mergedOrder = Object.keys(existing.viewOrders).length
				? rebuildGlobalOrder(mergedViewOrders, viewKey)
				: mergePrintColumnOrder(existing.order, viewOrder)
		}
	}

	const payload = { selected: mergedSelected }
	if (mergedOrder.length) payload.order = mergedOrder
	if (Object.keys(mergedViewOrders).length) payload.viewOrders = mergedViewOrders
	if (mergedResetViews.length) payload.resetViews = mergedResetViews
	try {
		storage?.setItem(printColumnStorageKey(userId), JSON.stringify(payload))
	} catch {
		// Blocked or full storage only skips cross-session persistence.
	}
	return formatLoadedPreferences({
		selected: mergedSelected,
		order: mergedOrder,
		viewOrders: mergedViewOrders,
		resetViews: mergedResetViews,
	})
}

/**
 * Resolves the ordered list of selected column keys for `columns`.
 * Mandatory columns present in `columns` are always pinned first in canonical order; optional
 * columns honour `preferences` (both selection and saved order) and default to selected.
 */
export function resolveSelectedPrintColumns(columns, preferences = {}) {
	const extracted = extractPrintPreferences(preferences)
	return resolveOrderedPrintColumns(columns, extracted)
		.filter((column) => {
			if (!column?.key) return false
			if (isMandatoryPrintColumn(column.key)) return true
			return extracted.selected[column.key] !== false
		})
		.map((column) => column.key)
}

/**
 * Normalizes any user-picked keys so mandatory columns stay pinned first in canonical order
 * (`ppo`, `lot`, `item`) while selected optional columns preserve the user-chosen order.
 */
export function normalizeSelectedPrintColumns(columns, selectedKeys) {
	const mandatoryKeys = mandatoryColumnsInOrder(columns).map((column) => column.key)
	const validOptional = new Set(
		(columns || [])
			.filter((column) => column?.key && !isMandatoryPrintColumn(column.key))
			.map((column) => column.key),
	)
	const orderedOptional = []
	const seen = new Set()
	for (const key of selectedKeys || []) {
		if (!validOptional.has(key) || seen.has(key)) continue
		seen.add(key)
		orderedOptional.push(key)
	}
	return [...mandatoryKeys, ...orderedOptional]
}

/** Resolves the ordered column objects to print, with mandatory columns pinned first. */
export function resolvePrintColumns(columns, selectedKeys) {
	const byKey = new Map()
	for (const column of columns || []) {
		if (column?.key && !byKey.has(column.key)) byKey.set(column.key, column)
	}
	return normalizeSelectedPrintColumns(columns, selectedKeys)
		.map((key) => byKey.get(key))
		.filter(Boolean)
}

/** Summarizes active dashboard filters as `{ label, value }` pairs for the printed header. */
function formatPrintFilterEntries(filters = {}) {
	const entries = []
	for (const [kind, label] of Object.entries(FILTER_LABELS)) {
		const values = filters?.[kind]
		if (Array.isArray(values) && values.length) {
			entries.push({ label, value: values.join(", ") })
		}
	}
	return entries
}

/** Summarizes active dashboard filters as strings for the printed header. */
export function formatPrintFilterSummary(filters = {}) {
	return formatPrintFilterEntries(filters).map(({ label, value }) => `${label}: ${value}`)
}

function ppoOnlyRow(row) {
	return row.isGroup ? row.lots?.[0] || row : row
}

function hasPurchaseOrders(row) {
	return isPpoOnlyRow(row) && Boolean(row.purchase_orders?.length)
}

function isUnlinkedNoQty(row) {
	return isPpoOnlyRow(row) && row.status !== LOTS_CLOSED
}

function formatDocumentDate(doc) {
	if (!doc) return ""
	return doc.posting_date ? formatDisplayDate(doc.posting_date) : doc.name || ""
}

function formatPrintedTimestamp(date) {
	if (!date) return ""
	const d = date instanceof Date ? date : new Date(date)
	if (Number.isNaN(d.getTime())) return ""
	const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
	const hours24 = d.getHours()
	const suffix = hours24 >= 12 ? "PM" : "AM"
	const hours12 = hours24 % 12 || 12
	const minutes = String(d.getMinutes()).padStart(2, "0")
	return `${formatDisplayDate(iso)}, ${hours12}:${minutes} ${suffix}`
}

function densityClass(columnCount) {
	if (columnCount >= 12) return "pd-print--dense"
	if (columnCount >= 8) return "pd-print--compact"
	return ""
}

/** Splits lengthy column headers (>= 10 chars with space or slash) into two balanced lines for compact print widths. */
export function formatPrintHeaderLines(label) {
	const text = String(label || "").trim()
	if (text.length < 10) return [text]
	const splitPoints = []
	for (let i = 1; i < text.length - 1; i += 1) {
		if (text[i] === " ") {
			const left = text.slice(0, i).trim()
			const right = text.slice(i + 1).trim()
			if (left && right) splitPoints.push([left, right])
		} else if (text[i] === "/") {
			const left = `${text.slice(0, i).trim()}/`
			const right = text.slice(i + 1).trim()
			if (left.length > 1 && right) splitPoints.push([left, right])
		}
	}
	if (!splitPoints.length) return [text]
	return splitPoints.reduce((best, pair) => {
		const bestScore = Math.max(best[0].length, best[1].length)
		const pairScore = Math.max(pair[0].length, pair[1].length)
		return pairScore < bestScore ? pair : best
	})
}

/** Formats one dashboard cell into display lines/pills and optional subtext for print output. */
export function formatPrintCell(row, key, { ppos = {}, tableMode = "default", isGrouped = false } = {}) {
	const ppoInfo = ppos[row.ppo] || {}
	const ppoPieces = row.ppo_qty != null ? row.ppo_qty : (ppoInfo.pieces ?? null)
	const isPpoOnlyView = tableMode === "ppo-only"
	const unlinkedNoQty = isUnlinkedNoQty(row)

	switch (key) {
		case "ppo":
			return {
				lines: [row.ppo || "—"],
				sub: ppoInfo.posting_date ? formatDisplayDate(ppoInfo.posting_date) : "",
				isNowrap: true,
				isStrong: true,
			}
		case "lot": {
			if (isGrouped) {
				const lots = (row.lots || []).filter((entry) => entry.lot).map((entry) => entry.lot)
				if (lots.length) return { lines: [lots.join(", ")], isStrong: true }
				if (hasPurchaseOrders(row)) return { lines: (row.purchase_orders || []).map((order) => order.name) }
				return { lines: [row.closed_lots || "—"], isMuted: !row.closed_lots }
			}
			if (row.lot) return { lines: [row.lot], isNowrap: true, isStrong: true }
			if (hasPurchaseOrders(row)) return { lines: (row.purchase_orders || []).map((order) => order.name) }
			return { lines: [row.closed_lots || "—"], isMuted: !row.closed_lots }
		}
		case "item": {
			const extraName = isPpoOnlyRow(row) && ppoInfo.item_name && ppoInfo.item_name !== row.item ? ppoInfo.item_name : ""
			return { lines: [row.item || "—"], sub: extraName }
		}
		case "product_category":
			return { lines: [row.product_category || "—"], isMuted: !row.product_category }
		case "status": {
			const statuses = row.isGroup && row.statuses?.length
				? [...row.statuses]
				: [row.status, row.purchase_split?.status].filter(Boolean)
			return statuses.length ? { lines: statuses } : { lines: ["—"], isMuted: true }
		}
		case "previous_stage": {
			const stages = row.previous_stage ? String(row.previous_stage).split(/\s*,\s*/).filter(Boolean) : []
			return stages.length ? { lines: stages } : { lines: ["—"], isMuted: true }
		}
		case "ppo_qty": {
			if (isPpoOnlyView) {
				if (ppoPieces != null) return { lines: [formatQuantity(ppoPieces)], sub: "Pcs", isNowrap: true, isNumber: true }
				return { lines: ["—"], isMuted: true, isNumber: true }
			}
			if (unlinkedNoQty) {
				if (ppoPieces != null) return { lines: [`${formatQuantity(ppoPieces)} / —`], sub: "Pcs", isNowrap: true, isNumber: true }
				return { lines: ["—"], isMuted: true, isNumber: true }
			}
			const left = row.ppo_qty != null ? formatQuantity(row.ppo_qty) : "—"
			return {
				lines: [`${left} / ${formatQuantity(row.qty)}`],
				sub: "Pcs",
				isNowrap: true,
				isNumber: true,
			}
		}
		case "delivery":
			return row.delivery ? { lines: [formatDisplayDate(row.delivery)], isNowrap: true } : { lines: ["—"], isMuted: true }
		case "ta_expected_delivery":
			return row.ta_expected_delivery
				? { lines: [formatDisplayDate(row.ta_expected_delivery)], sub: "", isNowrap: true }
				: { lines: ["—"], isMuted: true }
		case "purchase_orders": {
			const names = (row.purchase_orders || []).map((order) => order.name).filter(Boolean)
			return names.length ? { lines: names, isNowrap: true } : { lines: ["—"], isMuted: true }
		}
		case "po_last_grn": {
			const text = formatDocumentDate(row.po_last_grn)
			return text ? { lines: [text], isNowrap: true } : { lines: ["—"], isMuted: true }
		}
		case "process_delivered":
			if (row.process_delivered == null) return { lines: ["—"], isMuted: true, isNumber: true }
			return {
				lines: [formatQuantity(row.process_delivered, row.process_delivered_uom === "Kg")],
				sub: visibleProcessUom(row.process_delivered_uom),
				isNowrap: true,
				isNumber: true,
			}
		case "process_received":
			if (row.process_received == null) return { lines: ["—"], isMuted: true, isNumber: true }
			return {
				lines: [formatQuantity(row.process_received, row.process_received_uom === "Kg")],
				sub: visibleProcessUom(row.process_received_uom),
				isNowrap: true,
				isNumber: true,
			}
		case "cut":
			return unlinkedNoQty ? { lines: ["—"], isMuted: true, isNumber: true } : { lines: [formatQuantity(row.cut)], sub: "Pcs", isNowrap: true, isNumber: true }
		case "stitch":
			return unlinkedNoQty ? { lines: ["—"], isMuted: true, isNumber: true } : { lines: [formatQuantity(row.stitch)], sub: "Pcs", isNowrap: true, isNumber: true }
		case "dispatch":
			return unlinkedNoQty
				? { lines: ["—"], isMuted: true, isNumber: true }
				: {
					lines: [`${formatQuantity(row.packed)} / ${formatQuantity(row.dispatch)}`],
					sub: row.to_alternative ? `Pcs · +${formatQuantity(row.to_alternative)} to alternative` : "Pcs",
					isNowrap: true,
					isNumber: true,
				}
		case "balance":
			if (unlinkedNoQty || row.balance == null) return { lines: ["—"], isMuted: true, isNumber: true }
			return { lines: [formatQuantity(row.balance)], sub: "Pcs", isNegative: row.balance < 0, isNowrap: true, isNumber: true }
		case "cutting_start_date":
			return row.cutting_start_date ? { lines: [formatDisplayDate(row.cutting_start_date)], isNowrap: true } : { lines: ["—"], isMuted: true }
		case "cutting_end_date":
			return row.cutting_end_date ? { lines: [formatDisplayDate(row.cutting_end_date)], isNowrap: true } : { lines: ["—"], isMuted: true }
		case "last_dc": {
			const text = formatDocumentDate(row.last_dc)
			return text ? { lines: [text], isNowrap: true } : { lines: ["—"], isMuted: true }
		}
		case "last_grn": {
			const text = formatDocumentDate(row.last_grn)
			return text ? { lines: [text], isNowrap: true } : { lines: ["—"], isMuted: true }
		}
		case "ta_status":
			return row.ta_status ? { lines: [row.ta_status], sub: taDelayText(row) } : { lines: ["—"], isMuted: true }
		default:
			return { lines: [row[key] == null || row[key] === "" ? "—" : String(row[key])], isMuted: row[key] == null || row[key] === "" }
	}
}

function sumField(rows, pick) {
	return rows.reduce((total, row) => total + (Number(pick(row)) || 0), 0)
}

function uniqueProcessUom(rows, qtyField, uomField) {
	if (rows.some((row) => row[qtyField] === null)) return null
	const uoms = [...new Set(rows.filter((row) => Number(row[qtyField]) || row[uomField]).map((row) => row[uomField]).filter(Boolean))]
	return uoms.length <= 1 ? (uoms[0] || "") : null
}

function formatTotalCell(rows, key, { ppos = {}, tableMode = "default" } = {}) {
	if (key === "ppo") return { lines: ["Total"], isNowrap: true }
	const lotRows = rows.filter((row) => !isUnlinkedNoQty(row))
	switch (key) {
		case "ppo_qty": {
			if (tableMode === "ppo-only") {
				const withPieces = rows.filter((row) => (row.ppo_qty ?? ppos[row.ppo]?.pieces) != null)
				if (!withPieces.length) return { lines: [""], isNumber: true }
				const pieces = sumField(withPieces, (row) => row.ppo_qty ?? ppos[row.ppo]?.pieces)
				return { lines: [formatQuantity(pieces)], sub: "Pcs", isNowrap: true, isNumber: true }
			}
			const ppoValue = (row) => (row.ppo_qty != null ? row.ppo_qty : (isUnlinkedNoQty(row) ? (ppos[row.ppo]?.pieces ?? null) : null))
			const hasPpoQty = rows.some((row) => ppoValue(row) != null)
			if (!hasPpoQty && !lotRows.length) return { lines: ["—"], isMuted: true, isNumber: true }
			const ppoTotal = hasPpoQty ? formatQuantity(sumField(rows, ppoValue)) : "—"
			const lotTotal = lotRows.length ? formatQuantity(sumField(lotRows, (row) => row.qty)) : "—"
			return { lines: [`${ppoTotal} / ${lotTotal}`], sub: "Pcs", isNowrap: true, isNumber: true }
		}
		case "process_delivered": {
			const uom = uniqueProcessUom(rows, "process_delivered", "process_delivered_uom")
			if (uom === null) return { lines: ["—"], isMuted: true, isNumber: true }
			const total = sumField(rows, (row) => row.process_delivered)
			return { lines: [formatQuantity(total, uom === "Kg")], sub: visibleProcessUom(uom), isNowrap: true, isNumber: true }
		}
		case "process_received": {
			const uom = uniqueProcessUom(rows, "process_received", "process_received_uom")
			if (uom === null) return { lines: ["—"], isMuted: true, isNumber: true }
			const total = sumField(rows, (row) => row.process_received)
			return { lines: [formatQuantity(total, uom === "Kg")], sub: visibleProcessUom(uom), isNowrap: true, isNumber: true }
		}
		case "cut":
			return lotRows.length
				? { lines: [formatQuantity(sumField(lotRows, (row) => row.cut))], sub: "Pcs", isNowrap: true, isNumber: true }
				: { lines: ["—"], isMuted: true, isNumber: true }
		case "stitch":
			return lotRows.length
				? { lines: [formatQuantity(sumField(lotRows, (row) => row.stitch))], sub: "Pcs", isNowrap: true, isNumber: true }
				: { lines: ["—"], isMuted: true, isNumber: true }
		case "dispatch": {
			if (!lotRows.length) return { lines: ["—"], isMuted: true, isNumber: true }
			const packed = sumField(lotRows, (row) => row.packed)
			const dispatched = sumField(lotRows, (row) => row.dispatch)
			const alt = sumField(lotRows, (row) => row.to_alternative)
			return {
				lines: [`${formatQuantity(packed)} / ${formatQuantity(dispatched)}`],
				sub: alt ? `Pcs · +${formatQuantity(alt)} to alternative` : "Pcs",
				isNowrap: true,
				isNumber: true,
			}
		}
		case "balance": {
			const withBalance = lotRows.filter((row) => row.balance != null)
			if (!withBalance.length) return { lines: ["—"], isMuted: true, isNumber: true }
			const total = sumField(withBalance, (row) => row.balance)
			return { lines: [formatQuantity(total)], sub: "Pcs", isNegative: total < 0, isNowrap: true, isNumber: true }
		}
		default:
			return { lines: [""] }
	}
}

function renderCellHtml(cell, columnKey) {
	const classes = [
		cell.isNumber ? "is-number" : "",
		cell.isNegative ? "is-negative" : "",
		cell.isMuted ? "is-muted" : "",
		cell.isNowrap ? "is-nowrap" : "",
		cell.isStrong ? "is-strong" : "",
		cell.isItem ? "is-item" : "",
	].filter(Boolean).join(" ")
	const classAttr = classes ? ` class="${classes}"` : ""
	const contentHtml = cell.lines.map((line) => (line ? `<span class="pd-print__line">${escapeHtml(line)}</span>` : "")).join("")
	const subHtml = cell.sub ? `<span class="pd-print__sub">${escapeHtml(cell.sub)}</span>` : ""
	return `<td${classAttr} data-print-col="${escapeHtml(columnKey)}">${contentHtml}${subHtml}</td>`
}

/** Builds a self-contained printable HTML document for the selected Dashboard columns and all filtered/sorted rows. */
export function buildDashboardPrintHtml({
	rows = [],
	columns = [],
	selectedKeys = [],
	ppos = {},
	tableMode = "default",
	isGrouped = false,
	unit = "lot",
	sortLabel = "",
	asOf = "",
	printedAt = new Date(),
	filters = {},
	title = "Planning Dashboard",
} = {}) {
	const activeColumns = resolvePrintColumns(columns, selectedKeys)
	const rootClasses = ["pd-print", densityClass(activeColumns.length)].filter(Boolean).join(" ")

	const metaParts = [plural(rows.length, unit)]
	if (isGrouped) metaParts.push("Grouped by PPO")
	if (sortLabel) metaParts.push(`Sorted by ${sortLabel}`)

	const stampLines = []
	if (asOf) stampLines.push(`<strong>As of ${escapeHtml(formatDisplayDate(asOf))}</strong>`)
	const printedLabel = formatPrintedTimestamp(printedAt)
	if (printedLabel) stampLines.push(`Printed ${escapeHtml(printedLabel)}`)
	const stampHtml = stampLines.length ? `<div class="pd-print__stamp">${stampLines.join("")}</div>` : ""

	const filterEntries = formatPrintFilterEntries(filters)
	const filterHtml = filterEntries.length
		? `<div class="pd-print__filters"><span class="pd-print__filters-label">Filters</span>${filterEntries.map(({ label, value }) => `<span class="pd-print__filter-chip"><b>${escapeHtml(label)}:</b> ${escapeHtml(value)}</span>`).join("")}</div>`
		: ""

	const headerCells = [
		`<th class="is-index">#</th>`,
		...activeColumns.map((column) => {
			const headerLines = formatPrintHeaderLines(column.label)
			const classes = [
				NUMERIC_PRINT_COLUMNS.has(column.key) ? "is-number" : "",
				headerLines.length > 1 ? "is-wrapped" : "",
			].filter(Boolean).join(" ")
			const headerClass = classes ? ` class="${classes}"` : ""
			const headerHtml = headerLines.map((line) => escapeHtml(line)).join("<br>")
			return `<th${headerClass} data-print-col="${escapeHtml(column.key)}">${headerHtml}</th>`
		}),
	].join("")

	const hasSummableColumn = rows.length > 1 && activeColumns.some((column) => NUMERIC_PRINT_COLUMNS.has(column.key))
	const totalRowHtml = hasSummableColumn
		? `<tr class="is-total" data-print-total><td class="is-index"></td>${activeColumns.map((column) => renderCellHtml(formatTotalCell(rows, column.key, { ppos, tableMode }), column.key)).join("")}</tr>`
		: ""

	const bodyRows = rows.length
		? rows.map((row, index) => {
			const cells = [
				`<td class="is-index">${index + 1}</td>`,
				...activeColumns.map((column) => renderCellHtml(formatPrintCell(row, column.key, { ppos, tableMode, isGrouped }), column.key)),
			].join("")
			return `<tr>${cells}</tr>`
		}).join("") + totalRowHtml
		: `<tr><td colspan="${activeColumns.length + 1}" class="pd-print__empty">No ${escapeHtml(unit)}s match these filters.</td></tr>`

	return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>`
		+ `<style>@page { margin: 6mm; }${PRINT_STYLES}</style></head>`
		+ `<body><div class="${rootClasses}">`
		+ `<header class="pd-print__header"><div><h1 class="pd-print__title">${escapeHtml(title)}</h1>`
		+ `<p class="pd-print__meta">${escapeHtml(metaParts.join(" · "))}</p></div>${stampHtml}</header>`
		+ `${filterHtml}`
		+ `<table class="pd-print__table"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>`
		+ `</div></body></html>`
}

/** Prints the generated Dashboard HTML using a hidden iframe so all filtered/sorted rows print cleanly. */
export function printDashboardTable(options) {
	const html = buildDashboardPrintHtml(options)
	for (const previous of document.querySelectorAll("iframe[data-dashboard-print]")) previous.remove()
	const frame = document.createElement("iframe")
	frame.setAttribute("aria-hidden", "true")
	frame.dataset.dashboardPrint = ""
	frame.style.cssText = "position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0;"
	document.body.appendChild(frame)
	const frameDocument = frame.contentDocument
	frameDocument.open()
	frameDocument.write(html)
	frameDocument.close()
	frame.contentWindow.addEventListener("afterprint", () => frame.remove(), { once: true })
	frame.contentWindow.focus()
	frame.contentWindow.print()
	return frame
}
