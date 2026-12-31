import { PORTAL_WORKSPACES_ACCESS } from "virtual:sales-portal-access"
import { useBootStore } from "@/stores/boot"
import { evaluatePortalAccessFromBoot } from "./portalAccessEvalCore.js"

/** Evaluate a serialized partner access rule extracted from the partner route/workspace definitions. Fails closed on unknown rules. */
export function evaluatePortalAccess(access) {
	return evaluatePortalAccessFromBoot(access, useBootStore(), PORTAL_WORKSPACES_ACCESS)
}
