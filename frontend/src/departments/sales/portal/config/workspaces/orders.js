import { defineAsyncComponent } from "vue"
import { withListDefaults } from "@/config/lists/defaults"
import { ordersList } from "@/config/lists/orders"
import { paymentCommitments } from "@/config/lists/payment-commitments"
import { withReportDefaults } from "@/config/reports/defaults"
import { itemwiseCancelledReport } from "@/config/reports/itemwise-cancelled"
import { itemwisePendingReport } from "@/config/reports/itemwise-pending"
import { itemwiseReceivedReport } from "@/config/reports/itemwise-received"
import { orderDashboardReport } from "@/config/reports/order-dashboard"
import { orderSurveyReport } from "@/config/reports/order-survey"
import { useBootStore } from "@/stores/boot"

const orders = withListDefaults(ordersList)
const operations = { policy: "components.orderTabs.operations" }
const listTab = (key, label, extra = {}) => ({
	key,
	label,
	type: "list",
	list: orders,
	fixedTab: key,
	access: [operations, orders.access],
	detailPath: ":name",
	detailAccess: [{ policy: "routePolicies.orderDetail" }, orders.access],
	...extra,
})

const dashboard = withReportDefaults(orderDashboardReport)
const pendingItems = withReportDefaults(itemwisePendingReport)
const receivedItems = withReportDefaults(itemwiseReceivedReport)
const cancelledItems = withReportDefaults(itemwiseCancelledReport)
const survey = withReportDefaults(orderSurveyReport)
/** Fusion lands internal users on Pending Orders and everyone else on the Dashboard. */
const isInternal = () => useBootStore().isInternal

/** Orders: Dashboard, the Draft, Pending and All lists (Fusion operations tabs), the Fusion report tabs in order, then Payment Commitment. */
export const ordersWorkspace = {
	key: "orders",
	path: "orders",
	label: "Orders",
	frame: { tabSize: "lg", contentInset: "lg" },
	title: "Orders",
	subtitle: orders.description,
	description: "Create and track orders",
	icon: "orders",
	gate: { policy: "pages.orders" },
	navAccess: { policy: "navigation.orders" },
	selectionActions: () => import("@/components/orders/OrderBulkCancel.vue"),
	actions: [
		{ key: "create", label: "Create order", icon: "plus", to: { name: "order-new" }, access: { policy: "components.orderActions.create" } },
	],
	tabs: [
		{ key: "dashboard", label: "Dashboard", type: "report", report: dashboard, access: [operations, dashboard.access] },
		listTab("draft", "Draft"),
		listTab("pending", "Pending Orders", { default: isInternal, preloadCount: true }),
		listTab("all", "All Orders"),
		{
			key: "pending_item_report",
			label: "Itemwise Pending Report",
			type: "report",
			report: pendingItems,
			access: [{ policy: "components.orderTabs.pendingItemReport" }, pendingItems.access],
		},
		{
			key: "received_report",
			label: "Itemwise Orders Received",
			type: "report",
			report: receivedItems,
			access: [{ policy: "components.orderTabs.itemwiseReports" }, receivedItems.access],
		},
		{
			key: "cancelled_report",
			label: "Itemwise Orders Cancelled",
			type: "report",
			report: cancelledItems,
			access: [{ policy: "components.orderTabs.itemwiseReports" }, cancelledItems.access],
		},
		{
			key: "order_survey",
			label: "Order Survey Report",
			type: "report",
			report: survey,
			access: [{ policy: "components.orderTabs.orderSurvey" }, survey.access],
		},
		{ key: "payment_commitment", list: paymentCommitments, label: "Payment Commitment", type: "component", component: defineAsyncComponent(() => import("@/components/orders/PaymentCommitmentList.vue")), access: { policy: "components.orderTabs.paymentCommitment" } },
	],
}
