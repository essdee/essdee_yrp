import { processAuditsApi } from "@/api/audit"
import { formatPeriod } from "@/components/audit/process"
import { statusColors } from "@/config/status"

const STATUS_COLORS = statusColors["EYP Process Audit"]

/** Audit > Process: one audit of a process in a department over a period, newest first; a row opens its findings. */
export const processAuditsList = {
	key: "process-audits",
	doctype: "EYP Process Audit",
	label: "Process Audits",
	singular: "Process Audit",
	access: { doctype: "EYP Process Audit", ptype: "read" },
	sort: { fieldname: "from_date", order: "desc" },
	tabs: [{ key: "all", label: "All", ...processAuditsApi }],
	pageLengths: [20],
	refresh: true,
	live: true,
	tableOnMobile: false,
	/** Five field cards so phones also show the findings count. */
	mobileFields: 5,
	filterDrawer: true,
	filterTitle: "Filters",
	emptyText: "No process audits found",
	columns: [
		{ fieldname: "process", label: "Process", type: "data", link: true, width: 200 },
		{ fieldname: "department", label: "Department", type: "data", width: 180 },
		{ fieldname: "from_date", label: "Period", type: "data", width: 200, format: (value, row) => formatPeriod(value, row.to_date) },
		{ fieldname: "status", label: "Status", type: "status", width: 120, colors: STATUS_COLORS },
		{ fieldname: "findings_count", label: "Findings", type: "data", width: 100, align: "right", format: (value) => String(value ?? 0) },
	],
	filters: [
		{ fieldname: "process", label: "Process", type: "link", doctype: "EYP Audit Process" },
		{ fieldname: "department", label: "Department", type: "link", doctype: "Department" },
		{ fieldname: "status", label: "Status", type: "select", placeholder: "Select…", options: Object.keys(STATUS_COLORS) },
	],
	detail: { component: () => import("@/components/audit/ProcessAuditDetailDialog.vue") },
}
