import { PORTAL_WORKSPACES_ACCESS } from "virtual:sales-portal-access"
import { can, canRunReport, hasPermission } from "@/permissions"
import { useBootStore } from "@/stores/boot"

/** Evaluate a serialized partner access rule extracted from the partner route/workspace definitions. Fails closed on unknown rules. */
export function evaluatePortalAccess(access) {
	if (access === undefined) return true
	if (Array.isArray(access)) return access.every(evaluatePortalAccess)
	if (!access || typeof access !== "object") return false
	if (access.allow === true) return true
	if ("workspace" in access) {
		const ws = PORTAL_WORKSPACES_ACCESS[access.workspace]
		if (!ws) return false
		return evaluatePortalAccess(ws.gate) && ws.tabAccesses.some(evaluatePortalAccess)
	}
	if ("fn" in access) {
		if (access.fn === "canOpenRelay") return Boolean(useBootStore().canOpenRelay)
		if (access.fn === "isInternal") return Boolean(useBootStore().isInternal)
		return false
	}
	if ("policy" in access) return can(access.policy)
	if ("report" in access) return canRunReport(access.report)
	if ("doctype" in access) return hasPermission(access)
	return false
}
