import { validateListConfig } from "@/components/list/query"

const cache = new WeakMap()

/** A report runs on the server: it needs its identity, access and filters. */
export function validateReportConfig(report) {
	for (const key of ["key", "label", "access", "filters"]) {
		if (!report[key]) throw new Error(`${report.key ?? "report"}: missing "${key}"`)
	}
	if (report.source !== "server") throw new Error(`${report.key}: reports run on the server`)
	return validateListConfig(report)
}

/** The server must also let the user run the report (boot `reports`), so its tabs and drill-downs
 * stay hidden where the run would be refused. Memoized so direct and barrel imports share identity. */
export function withReportDefaults(report) {
	if (cache.has(report)) return cache.get(report)
	const validated = validateReportConfig(report)
	const resolved = { ...validated, access: [validated.access, { report: validated.key }] }
	cache.set(report, resolved)
	return resolved
}
