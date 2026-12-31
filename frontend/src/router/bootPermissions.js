import { callRead } from "../api/frappe.js"

const PERMISSION_KEYS = ["can_read", "can_create", "can_write", "can_submit", "can_cancel", "can_delete"]
let inflight = null

/** Hydrate full `/web` DocType permissions once when a user leaves a direct `/web/sales/<portal>` load for a non-Sales route. */
export async function ensureFullBootPermissions(boot = globalThis.window?.frappe?.boot, loader = null) {
	const user = boot?.user
	if (!user?._partial_perms) return false
	if (inflight) return inflight

	const fetchPerms = loader || (() => callRead("essdee_yrp.www.web.get_web_user_permissions"))
	inflight = Promise.resolve()
		.then(() => fetchPerms())
		.then((perms) => {
			if (!perms || typeof perms !== "object") return false
			for (const key of PERMISSION_KEYS) {
				if (Array.isArray(perms[key])) user[key] = perms[key]
			}
			delete user._partial_perms
			return true
		})
		.catch(() => false)
		.finally(() => {
			inflight = null
		})

	return inflight
}

export function resetBootPermissionsHydrationForTests() {
	inflight = null
}
