/** Pure, zero-framework evaluator for serialized partner access rules. Fails closed on unknown rules. */
export function evaluatePortalAccessFromBoot(access, bootState, workspacesAccess) {
	if (access === undefined) return true
	if (Array.isArray(access)) return access.every((item) => evaluatePortalAccessFromBoot(item, bootState, workspacesAccess))
	if (!access || typeof access !== "object") return false
	if (access.allow === true) return true
	if (!bootState) return false
	if ("workspace" in access) {
		const ws = workspacesAccess?.[access.workspace]
		if (!ws) return false
		return (
			evaluatePortalAccessFromBoot(ws.gate, bootState, workspacesAccess) &&
			ws.tabAccesses.some((tabAccess) => evaluatePortalAccessFromBoot(tabAccess, bootState, workspacesAccess))
		)
	}
	if ("fn" in access) {
		if (access.fn === "canOpenRelay") return Boolean(bootState.canOpenRelay)
		if (access.fn === "isInternal") return Boolean(bootState.isInternal)
		return false
	}
	if ("policy" in access) return Array.isArray(bootState.policy) && bootState.policy.includes(access.policy)
	if ("report" in access) return Array.isArray(bootState.reports) && bootState.reports.includes(access.report)
	if ("doctype" in access) {
		const ptype = access.ptype || "read"
		return Boolean(bootState.permissions?.[access.doctype]?.[ptype])
	}
	return false
}
