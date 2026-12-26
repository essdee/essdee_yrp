import { validateListConfig } from "@/components/list/query"
import { collectionFollowUpReport, partyOutstandingReport, partyWiseTotalSalesReport } from "./accounts"
import { accountsSurveyReport, salesComparisonReport } from "./agent"
import { customerPointsReport, retailerPointsReport } from "./agent-points"
import { customerwiseCancelledReport } from "./customerwise-cancelled"
import { customerwisePendingReport } from "./customerwise-pending"
import { customerwiseReceivedReport } from "./customerwise-received"
import { dailyCartonCountReport } from "./daily-carton-count"
import { datewiseItemPackedReport } from "./datewise-item-packed"
import { itemwiseCancelledReport } from "./itemwise-cancelled"
import { itemwisePendingReport } from "./itemwise-pending"
import { itemwiseReceivedReport } from "./itemwise-received"
import { orderDashboardReport } from "./order-dashboard"
import { orderSurveyReport } from "./order-survey"
import { packedItemDetailReport } from "./packed-item-detail"
import { datewiseItemReturnedReport, returnedItemDetailReport } from "./datewise-item-returned"
import { retailDemandReport } from "./retail-demand"
import { retailAllocationReport, salesRepPerformanceReport, salesRepVisitsReport } from "./sales-rep"
import { schemeReport } from "./scheme"
import { ppoReport, stockBalanceReport } from "./stock"
import { supplierLedgerReport, supplierOutstandingReport } from "./supplier"

/** A report runs on the server: it needs its identity, access and filters. */
export function validateReportConfig(report) {
	for (const key of ["key", "label", "access", "filters"]) {
		if (!report[key]) throw new Error(`${report.key ?? "report"}: missing "${key}"`)
	}
	if (report.source !== "server") throw new Error(`${report.key}: reports run on the server`)
	return validateListConfig(report)
}

/** The server must also let the user run the report (boot `reports`), so its tabs and drill-downs
 * stay hidden where the run would be refused. */
const withRunAccess = (report) => ({ ...report, access: [report.access, { report: report.key }] })

export const reports = [
	schemeReport,
	partyWiseTotalSalesReport,
	partyOutstandingReport,
	collectionFollowUpReport,
	supplierLedgerReport,
	supplierOutstandingReport,
	salesComparisonReport,
	accountsSurveyReport,
	customerPointsReport,
	retailerPointsReport,
	salesRepPerformanceReport,
	salesRepVisitsReport,
	retailDemandReport,
	retailAllocationReport,
	orderDashboardReport,
	itemwisePendingReport,
	itemwiseReceivedReport,
	itemwiseCancelledReport,
	orderSurveyReport,
	customerwisePendingReport,
	customerwiseReceivedReport,
	customerwiseCancelledReport,
	datewiseItemPackedReport,
	packedItemDetailReport,
	dailyCartonCountReport,
	stockBalanceReport,
	ppoReport,
	datewiseItemReturnedReport,
	returnedItemDetailReport,
].map(validateReportConfig).map(withRunAccess)
export const reportConfigs = Object.fromEntries(reports.map((report) => [report.key, report]))
