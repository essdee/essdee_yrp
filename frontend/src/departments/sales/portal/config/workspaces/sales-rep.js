import { defineAsyncComponent } from "vue"
import { withListDefaults } from "@/config/lists/defaults"
import { salesmanProductsList } from "@/config/lists/salesman-products"
import { withReportDefaults } from "@/config/reports/defaults"
import { salesRepPerformanceReport, salesRepVisitsReport } from "@/config/reports/sales-rep"

const page = { policy: "pages.salesRepresentative" }
const personRead = { doctype: "Sales Person", ptype: "read" }
const performance = withReportDefaults(salesRepPerformanceReport)
const visits = withReportDefaults(salesRepVisitsReport)
const products = withListDefaults(salesmanProductsList)
/** Summary, Visit Details and Sales Person share Fusion's one filter state, so their filters stay on tab switch. */
const FILTER_GROUP = "sales-rep"
const SalesPersonFormDialog = () => import("@/components/sales-rep/SalesPersonFormDialog.vue")
const SalesmanProductDialog = () => import("@/components/sales-rep/SalesmanProductDialog.vue")

/** Fusion Sales Representative operations. */
export const salesRepWorkspace = {
	key: "sales-representative",
	path: "sales-representative",
	label: "Sales Representative",
	frame: { contentInset: "lg" },
	title: "Sales Representative",
	subtitle: "Attendance, field visits, performance and product tracking",
	description: "Attendance, visits and products",
	icon: "userCheck",
	gate: page,
	actions: [
		{ key: "new-salesman-product", tab: "salesman_products", label: "Create", icon: "plus", to: { name: "salesman-product-new", query: { tab: "salesman_products" } }, access: { policy: "components.salesmanProductActions.create" } },
		{ key: "new-sales-person", tab: "sales_person", label: "New Sales Person", icon: "plus", to: { name: "sales-person-new" }, access: { policy: "components.salesPersonActions.create" } },
	],
	routes: [
		{ path: "salesman_products/new", name: "salesman-product-new", component: SalesmanProductDialog, meta: { access: { policy: "components.salesmanProductActions.create" } } },
		{ path: "sales-person/new", name: "sales-person-new", component: SalesPersonFormDialog, meta: { access: { policy: "components.salesPersonActions.create" } } },
		{ path: "sales-person/:name/edit", name: "sales-person-edit", component: SalesPersonFormDialog, meta: { access: { policy: "components.salesPersonActions.manage" } } },
	],
	tabs: [
		{
			key: "summary",
			label: "Summary",
			type: "report",
			report: { ...performance, view: () => import("@/components/sales-rep/SalesRepSummary.vue") },
			access: [page, performance.access],
			filterGroup: FILTER_GROUP,
			default: true,
		},
		{ key: "attendance", label: "Attendance", type: "component", component: defineAsyncComponent(() => import("@/components/sales-rep/AttendanceView.vue")), access: [page, personRead] },
		{ key: "attendance_report", label: "Attendance Report", type: "component", component: defineAsyncComponent(() => import("@/components/sales-rep/AttendanceView.vue")), access: [page, personRead, { policy: "components.attendanceReport.view" }] },
		{ key: "daily_summary", label: "Daily Summary", type: "component", component: defineAsyncComponent(() => import("@/components/sales-rep/DailyWorkingSummary.vue")), access: [page, { policy: "components.dailyWorkingSummary.view" }] },
		{ key: "visit_details", label: "Visit Details", type: "report", report: visits, access: [page, visits.access], filterGroup: FILTER_GROUP },
		{ key: "sales_person", label: "Sales Person", type: "report", report: performance, access: [page, performance.access], filterGroup: FILTER_GROUP },
		{ key: "salesman_products", label: "Salesman Products", type: "list", list: products, fixedTab: "all", badge: "records", access: products.access },
	],
}
