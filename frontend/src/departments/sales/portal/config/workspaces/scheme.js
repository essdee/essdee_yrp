import { withReportDefaults } from "@/config/reports/defaults"
import { schemeReport } from "@/config/reports/scheme"

const report = withReportDefaults(schemeReport)

/** Fusion /scheme: one screen, the customer-wise scheme eligibility report. */
export const schemeWorkspace = {
	key: "scheme",
	path: "scheme",
	label: "Scheme",
	title: "Scheme",
	subtitle: "Customer-wise scheme eligibility and performance",
	description: "Partner schemes and eligibility",
	icon: "tag",
	gate: { policy: "pages.scheme" },
	tabless: true,
	tabs: [{ key: "report", label: "Scheme", type: "report", report, access: report.access, default: true }],
}
