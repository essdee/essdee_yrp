import { departments, getWorkspacePaths } from "../../departments/registry.js"
import { SALES_PORTAL_CARD_NAV_KEYS } from "../../departments/sales/salesPortalViews.js"
import { getDepartmentWorkspace } from "../../departments/workspace/departmentWorkspaces.js"
import { isWorkspaceInLayout, lockedDepartment } from "../../router/departmentLock.js"
import { canOpenList, getListDoctype } from "../../router/listPermission.js"
import { canReadDoctype } from "../../utils/linkTarget.js"

/** Fast synchronous upper-bound check of a partner Sales card from `window.partnerBoot` before async launcher loading completes. */
function canEstimatePartnerCard(cardKey, partnerBoot, webBoot) {
	if (!webBoot?.partner_installed) return false
	if (!partnerBoot) return true
	const policy = Array.isArray(partnerBoot.policy) ? partnerBoot.policy : []
	const perms = partnerBoot.permissions || {}
	const hasPolicy = (key) => policy.includes(key)
	const canRead = (doctype) => Boolean(perms[doctype]?.read)
	switch (cardKey) {
		case "orders": return hasPolicy("pages.orders") && hasPolicy("navigation.orders")
		case "order_process": return hasPolicy("pages.orderProcess")
		case "packing_slips": return canRead("YRP Delivery Note")
		case "stock": return hasPolicy("pages.stock")
		case "scheme": return hasPolicy("pages.scheme")
		case "accounts": return hasPolicy("pages.accounts")
		case "supplier": return hasPolicy("pages.supplier")
		case "agent": return hasPolicy("pages.agent")
		case "return_goods": return hasPolicy("pages.returnGoods") || canRead("EYP Return Goods")
		case "sales_representative": return hasPolicy("pages.salesRepresentative")
		case "distributor_stock": return hasPolicy("pages.distributorStock")
		case "masters": return hasPolicy("pages.masters")
		case "merchandiser": return hasPolicy("pages.merchandiser") || canRead("EYP Cutting Ratio Calculation")
		case "fabric_bills": return hasPolicy("pages.fabricBills")
		case "audit": return hasPolicy("pages.audit")
		case "relay":
		case "whatsapp_dashboard":
			return Boolean(partnerBoot.can_open_relay)
		default:
			return false
	}
}

function canEstimateCard(departmentKey, key, to, { boot, lock, partnerBoot }) {
	if (!to) return false
	if (!isWorkspaceInLayout({ key, to }, lock)) return false
	if (!canOpenList(to, boot)) return false
	if (departmentKey === "sales" && Object.hasOwn(SALES_PORTAL_CARD_NAV_KEYS, key)) {
		return canEstimatePartnerCard(key, partnerBoot, boot)
	}
	// `/sales/reports` reviews Production Orders; don't optimistically count it for partner-only roles like Fabric User.
	if (departmentKey === "sales" && key === "reports") {
		return canReadDoctype("YRP Production Order", boot)
	}
	// Other non-DocType-gated utility cards (e.g. generic reports): only count when user is Admin/System Manager or another DocType is readable.
	if (!getListDoctype(to) && key === "reports") {
		const name = boot?.user?.name
		const roles = boot?.user?.roles || []
		return name === "Administrator" || roles.includes("System Manager")
	}
	return true
}

/** Predict synchronously whether `department` will show the module sidebar (>1 permitted card),
 * so desktop pages reserve the 52px/256px rail space on first paint with zero layout shift and
 * never leave an empty gap when a user or layout only has 0-1 cards. */
export function expectModuleSidebar(
	department,
	{
		boot = globalThis.window?.frappe?.boot,
		lock = lockedDepartment,
		partnerBoot = globalThis.window?.partnerBoot,
	} = {},
) {
	if (!department) return false

	// Customised department override or locked Layout Builder workspace with explicit sections.
	const override = getDepartmentWorkspace(department.key, boot)
	const sections = override?.sections || (lock && department.key === lock.key ? lock.sections : null)
	if (Array.isArray(sections)) {
		const pathsByDept = new Map()
		const resolvePath = (deptKey, cardKey) => {
			if (!pathsByDept.has(deptKey)) {
				const dept = departments.find((d) => d.key === deptKey)
				pathsByDept.set(deptKey, dept ? getWorkspacePaths(dept) : {})
			}
			return pathsByDept.get(deptKey)?.[cardKey]?.[0] || ""
		}
		let count = 0
		for (const section of sections) {
			for (const id of section.cards || []) {
				const sep = String(id || "").indexOf(":")
				if (sep < 1) continue
				const deptKey = id.slice(0, sep)
				const cardKey = id.slice(sep + 1)
				const to = resolvePath(deptKey, cardKey)
				if (!canEstimateCard(deptKey, cardKey, to, { boot, lock, partnerBoot })) continue
				count += 1
				if (count > 1) return true
			}
		}
		return false
	}

	const paths = getWorkspacePaths(department)
	let count = 0
	for (const [key, routePaths] of Object.entries(paths)) {
		if (!canEstimateCard(department.key, key, routePaths[0], { boot, lock, partnerBoot })) continue
		count += 1
		if (count > 1) return true
	}
	return false
}
