import { allOrdersApi, draftOrdersApi, pendingOrdersApi, searchTransports } from "@/api/orders"
import { prefetchCustomerSummary } from "@/components/customer/summary"
import { orderExportColumns } from "@/components/orders/export"
import { statusColors } from "@/config/status"
import { useBootStore } from "@/stores/boot"

const DOCTYPE = "YRP Sales Order"

/** Orders: Fusion OrderListTab, one backend list API and count twin per tab; Draft and All Orders load bounded pages. */
export const ordersList = {
	key: "orders",
	path: "orders",
	doctype: DOCTYPE,
	label: "Orders",
	singular: "Order",
	description: "Monitor drafts, fulfilment progress and item-level order activity",
	icon: "orders",
	/** Fusion OrderListTab: XLSX and PDF of the loaded rows, "Orders Pending" or "Orders". */
	export: {
		access: { policy: "components.reportExportActions.legacy" },
		title: (tab) => (tab === "pending" ? "Orders Pending" : "Orders"),
		formats: ["xlsx", "pdf"],
		backgroundReport: "order-list-export",
		get columns() { return orderExportColumns(ordersList.columns, useBootStore().isInternal) },
	},
	pageLengths: [200],
	searchPlaceholder: "Search loaded orders",
	/** Fusion shows exact order counts ("All Orders 57775"). */
	countUpperBound: 0,
	serverSearch: false,
	searchAllValues: true,
	preserveIndex: true,
	preserveSelectionOnReload: true,
	filterDrawer: true,
	filterTitle: "Order Filters",
	refresh: true,
	tableOnMobile: false,
	mobileFields: true,
	sort: { fieldname: "modified", order: "desc" },
	/** Fusion: Pending Orders rows get checkboxes for the bulk cancel request. */
	selectable: (tab) => tab === "pending" && useBootStore().policy.includes("components.orderActions.bulkCancel"),
	tabs: [
		{ key: "draft", label: "Draft", ...draftOrdersApi },
		/** Every pending order at once (owner, 2026-10-15): no paginator; search runs over the whole set. */
		{ key: "pending", label: "Pending Orders", default: true, unpaged: true, ...pendingOrdersApi },
		{ key: "all", label: "All Orders", ...allOrdersApi },
	],
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", align: "left", width: 55, mobile: "hidden" },
		{
			fieldname: "name",
			label: "Order",
			type: "data",
			link: true,
			subtitle: (row) => (Number(row.order_sheet_no) ? `Sheet ${row.order_sheet_no}` : ""),
			width: 150,
			mobile: "title",
		},
		{ fieldname: "transaction_date", label: "Order Date", type: "date", width: 110, mobile: "meta" },
		{ fieldname: "creation", label: "Entry Date", type: "datetime", width: 145, mobile: "hidden" },
		{ fieldname: "customer", label: "Customer", type: "customer", customerField: "customer", width: 260, mobile: "subtitle" },
		{ fieldname: "city", label: "City", type: "data", width: 120, mobile: "subtitle" },
		{ fieldname: "selling_price_list", label: "Price List", type: "data", width: 220, mobile: "hidden" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "data", width: 210, mobile: "subtitle" },
		{ fieldname: "order_type", label: "Order Type", type: "select", width: 110, mobile: "meta" },
		{
			fieldname: "essdee_status",
			label: "Status",
			type: "status",
			width: 100,
			mobile: "meta",
			colors: statusColors[DOCTYPE],
		},
		/** Fusion: the commitment level column is for internal users only. */
		{ fieldname: "commitment_level_label", label: "Level", type: "data", width: 70, mobile: "hidden", access: () => useBootStore().isInternal },
		{ fieldname: "comments", label: "Comments", type: "data", width: 180, mobile: "hidden" },
	],
	filters: [
		{ fieldname: "name", label: "Order", type: "link", selectOnTab: true, doctype: DOCTYPE },
		{ fieldname: "customer", label: "Customer", type: "link", selectOnTab: true, doctype: "Customer" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", selectOnTab: true, doctype: "Sales Partner" },
		{ fieldname: "order_type", label: "Order Type", type: "select", options: ["Primary", "Secondary"], placeholder: "All" },
		{ fieldname: "selling_price_list", label: "Price List", type: "link", selectOnTab: true, doctype: "Price List" },
		{ fieldname: "transport", label: "Transport", type: "link", selectOnTab: true, doctype: "SD Transport", search: searchTransports },
		{
			fieldname: "creation", label: "Date", type: "date-range", rangeLabels: ["From Date", "To Date"], allowReversedRange: true,
			// Fusion compares creation directly to each date, including midnight as the upper bound.
			toFilters: ([from, to]) => [from && ["creation", ">=", from], to && ["creation", "<=", to]].filter(Boolean),
		},
	],
	detail: { component: () => import("@/components/detail/orders/OrderDetailDialog.vue") },
	prefetch: (row) => prefetchCustomerSummary(row.customer),
}
