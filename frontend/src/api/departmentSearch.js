import { callRead } from "./frappe.js"

/** Department capability payloads, keyed by source. Pass `departments` to fetch only specific capability sources. */
export function getDepartmentCapabilities(departments = null) {
	const params = Array.isArray(departments) && departments.length ? { departments: JSON.stringify(departments) } : {}
	return callRead("essdee_yrp.web_search.get_department_capabilities", params)
}
