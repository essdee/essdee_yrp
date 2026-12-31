import { validateReportConfig, withReportDefaults } from "./defaults"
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

export { validateReportConfig }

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
].map(withReportDefaults)
export const reportConfigs = Object.fromEntries(reports.map((report) => [report.key, report]))
