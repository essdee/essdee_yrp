import { lockedDepartment } from "../../router/departmentLock.js"
import { canOpenList } from "../../router/listPermission.js"
import { canReadDoctype } from "../../utils/linkTarget.js"
import { getCatalogueCard } from "../cardCatalogue.js"
import { departments } from "../registry.js"
import { getVisibleSalesCards } from "../sales/salesCards.js"
import { getDepartmentWorkspace } from "./departmentWorkspaces.js"

/** Exact mirror of `essdee_yrp.planning.dashboard_workspace.DASHBOARD_DOCTYPES` (drift-checked in `test_web_search.py`). */
export const PLANNING_DASHBOARD_DOCTYPES = [
	"SD YRP Lot",
	"YRP Production Order",
	"YRP Work Order",
	"SD YRP Finishing Plan",
]

/** Authoritative read check for `planning:dashboard` using `/web`'s server-verified `boot.user.can_read`. */
export function canReadPlanningDashboard(boot = globalThis.window?.frappe?.boot) {
	if (boot?.user?.name === "Guest") return false
	return PLANNING_DASHBOARD_DOCTYPES.every((doctype) => canReadDoctype(doctype, boot))
}

const capabilityCache = new Map()

function capabilitySessionKey(boot = globalThis.window?.frappe?.boot) {
	const user = boot?.user?.name || ""
	const csrf = globalThis.window?.csrf_token || globalThis.window?.frappe?.csrf_token || ""
	return `${user}:${csrf}`
}

/** Deduplicate identical workspace capability fetches across landing -> ModuleSidebar mounts within the same session. */
export function loadCachedWorkspaceCapabilities(key, fetcher, { force = false } = {}) {
	const cacheKey = `${capabilitySessionKey()}|${key}`
	if (!force && capabilityCache.has(cacheKey)) {
		return capabilityCache.get(cacheKey)
	}
	const promise = Promise.resolve()
		.then(() => fetcher())
		.catch((error) => {
			if (capabilityCache.get(cacheKey) === promise) capabilityCache.delete(cacheKey)
			throw error
		})
	capabilityCache.set(cacheKey, promise)
	return promise
}

export function resetWorkspaceCapabilitiesCacheForTests() {
	capabilityCache.clear()
}

/** Title and card-id sections for department `departmentKey`'s overridden landing, else the Layout Builder workspace in `lock`. */
export function getWorkspaceView(departmentKey, lock = lockedDepartment, boot = globalThis.window?.frappe?.boot) {
	const department = departments.find((item) => item.key === departmentKey)
	const override = department && getDepartmentWorkspace(department.key, boot)
	if (override) return { title: department.label, sections: override.sections }
	return { title: lock?.label || "Workspace", sections: lock?.sections || [] }
}

/** Launcher card for catalogue `entry`: its own label, keyed by catalogue id so same-named cards stay distinct. */
export const toLauncherCard = (entry) => ({ ...entry.card, key: entry.id })

/** Card keys each department's landing page would show the user, from the `get_department_capabilities` payload. */
async function getReadableCardKeys(departmentKeys, all, options = {}) {
	if (!departmentKeys.length) return {}
	if (departmentKeys.every((key) => key === "sales" || (key === "planning" && options.planningDashboardOnly))) {
		const result = {}
		if (departmentKeys.includes("sales")) {
			const cards = await getVisibleSalesCards(all.sales?.sections, options)
			result.sales = new Set(cards.map((card) => card.key))
		}
		if (departmentKeys.includes("planning")) {
			const fromPayload = all.planning?.sections?.dashboard
			const allowed = fromPayload !== undefined ? Boolean(fromPayload?.can_read) : canReadPlanningDashboard(options.boot)
			result.planning = allowed ? new Set(["dashboard"]) : new Set()
		}
		return result
	}
	const { DEPARTMENT_CARD_SOURCES } = await import("../search/departmentCards.js")
	const entries = await Promise.all(departmentKeys.map(async (key) => {
		const source = await DEPARTMENT_CARD_SOURCES[key](all, options)
		return [key, new Set(source.cards.map((card) => card.key))]
	}))
	return Object.fromEntries(entries)
}

/** True when any section in `sections` references a Sales partner card. */
export function hasPartnerSectionCards(sections = []) {
	return sections.some((section) => section.cards.some((id) => Boolean(getCatalogueCard(id)?.card?.partner)))
}

/** True when `sections` resolves to at least one card and every resolved card belongs to Sales or `planning:dashboard`. */
export function isSalesOnlySections(sections = []) {
	let found = false
	for (const section of sections) {
		for (const id of section.cards || []) {
			const entry = getCatalogueCard(id)
			if (!entry) continue
			if (entry.department.key !== "sales") return false
			found = true
		}
	}
	return found
}

/** True when `sections` contains only Sales cards and optionally `planning:dashboard` (no cross-department card sources needed). */
export function isLightSalesSections(sections = []) {
	let found = false
	for (const section of sections) {
		for (const id of section.cards || []) {
			const entry = getCatalogueCard(id)
			if (!entry) continue
			if (entry.department.key !== "sales" && id !== "planning:dashboard") return false
			found = true
		}
	}
	return found
}

/** True when any section references a native (non-partner) Sales card such as Production Orders, Item Prices or Reports. */
export function hasNativeSalesSectionCards(sections = []) {
	return sections.some((section) => (section.cards || []).some((id) => {
		const entry = getCatalogueCard(id)
		return Boolean(entry && entry.department.key === "sales" && !entry.card.partner)
	}))
}

/** True when any section references the native Sales Reports card. */
export function hasSalesReportsCard(sections = []) {
	return sections.some((section) => (section.cards || []).includes("sales:reports"))
}

/** Lazily load cross-department card sources so Sales-only workspaces never pull all 17 departments' views. */
export async function loadDepartmentCardSources() {
	const { DEPARTMENT_CARD_SOURCES } = await import("../search/departmentCards.js")
	return DEPARTMENT_CARD_SOURCES
}

/** Lazily load Sales report tab definitions only when the workspace includes `sales:reports`. */
export async function getSalesReportTabs(sales = {}) {
	const { salesReportTabs } = await import("../departmentReports.js")
	return salesReportTabs(sales)
}

const DEPARTMENT_CAPABILITY_KEYS = {
	cutting: ["cutting", "cutting_reports"],
	"fabric-store": ["fabric_store", "cut_panel_store"],
	"cut-panel-store": ["cut_panel_store"],
	"accessory-store": ["fabric_store", "cut_panel_store"],
	sewing: ["sewing"],
	ie: ["ie"],
	finishing: ["finishing"],
	quality: ["quality"],
	merch: ["merch"],
	purchase: ["fabric_store", "cut_panel_store", "purchase"],
	"merch-purchase": ["merch_purchase"],
	"merch-pd": ["merch_pd"],
	sales: ["sales"],
	planning: ["planning"],
	pd: ["pd"],
	accounts: ["accounts"],
	hr: ["hr"],
}

/** Exact backend `CAPABILITY_SOURCES` keys needed to evaluate `sections` and optional `departmentKey`. */
export function getRequiredCapabilityKeys(sections = [], departmentKey = "") {
	const keys = new Set()
	const planningIds = new Set()
	const addDepartment = (dept, includePlanningReports = false) => {
		const mapped = DEPARTMENT_CAPABILITY_KEYS[dept]
		if (!mapped) return false
		for (const item of mapped) keys.add(item)
		if (dept === "planning" && includePlanningReports) {
			keys.add("cutting_reports")
			keys.add("sewing")
			keys.add("finishing")
		}
		return true
	}
	if (departmentKey && !addDepartment(departmentKey, departmentKey === "planning")) return null
	for (const section of sections) {
		for (const id of section.cards || []) {
			const entry = getCatalogueCard(id)
			if (!entry) continue
			if (entry.department.key === "sales" && entry.card.partner) continue
			if (entry.department.key === "planning" && departmentKey !== "planning") {
				planningIds.add(id)
				continue
			}
			if (!addDepartment(entry.department.key, id === "planning:reports")) return null
		}
	}
	if (planningIds.size === 1 && planningIds.has("planning:dashboard")) {
		keys.add("planning_dashboard")
	} else if (planningIds.size > 0) {
		addDepartment("planning", planningIds.has("planning:reports"))
	}
	return [...keys]
}

/** Workspace lock `sections` (card ids) as launcher sections holding only the cards the owner department grants and whose list the user can read. */
export async function getReadableSections(sections, all = {}, boot = undefined) {
	const resolved = sections.map((section) => ({ label: section.label, cards: section.cards.map(getCatalogueCard).filter(Boolean) }))
	const departmentKeys = [...new Set(resolved.flatMap((section) => section.cards.map((entry) => entry.department.key)))]
	const includePartner = resolved.some((section) => section.cards.some((entry) => Boolean(entry.card.partner)))
	const planningCards = resolved.flatMap((section) => section.cards.filter((entry) => entry.department.key === "planning"))
	const planningDashboardOnly = planningCards.length > 0 && planningCards.every((entry) => entry.id === "planning:dashboard")
	const readable = await getReadableCardKeys(departmentKeys, all, { includePartner, planningDashboardOnly, boot })
	return resolved
		.map((section) => ({
			label: section.label,
			items: section.cards
				.filter((entry) => readable[entry.department.key].has(entry.card.key) && canOpenList(entry.card.to, boot))
				.map(toLauncherCard),
		}))
		.filter((section) => section.items.length)
}
