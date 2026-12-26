import {
	allReturnGoodsApi,
	approvedReturnGoodsApi,
	creditNoteReturnGoodsApi,
	draftReturnGoodsApi,
	pendingApprovalReturnGoodsApi,
	processedReturnGoodsApi,
	rejectedReturnGoodsApi,
	verifiedReturnGoodsApi,
} from "@/api/return-goods"
import { statusColors } from "@/config/status"

/** Fusion ReturnGoodsListView status tabs; each reads its own backend list API and count twin. */
export const RETURN_GOODS_TABS = [
	{ key: "draft", label: "Draft", default: true, ...draftReturnGoodsApi },
	{ key: "verified", label: "Verified", ...verifiedReturnGoodsApi },
	{ key: "credit_note", label: "Credit Note", ...creditNoteReturnGoodsApi },
	{ key: "pending_approval", label: "Pending Approval", ...pendingApprovalReturnGoodsApi },
	{ key: "approved", label: "Approved", ...approvedReturnGoodsApi },
	{ key: "rejected", label: "Rejected", ...rejectedReturnGoodsApi },
	{ key: "processed", label: "Processed", ...processedReturnGoodsApi },
	{ key: "all", label: "All", ...allReturnGoodsApi },
]

/** Fusion /return_goods/credit_note/:rg opens the detail with this `action`, a key list filters ignore. */
export { CREDIT_NOTE_ACTION } from "./return-goods-action.js"

/** Fusion getReturnGoodsTabKeyForStatus: the tab a status belongs to (historical CN states included). */
export function getTabForStatus(status) {
	const tabs = {
		Draft: "draft",
		Verified: "verified",
		"CN Created": "credit_note",
		"Pending For Approval": "pending_approval",
		Approved: "approved",
		"CN Approved": "approved",
		Rejected: "rejected",
		"CN Rejected": "rejected",
		Processed: "processed",
	}
	return tabs[status] ?? "all"
}

const dash = (value) => value || "-"

/** EYP Return Goods: Fusion ReturnGoodsTab, newest first, 200 a page, footer "N of M" and the Cartons total. */
export const returnGoodsList = {
	key: "return-goods",
	doctype: "EYP Return Goods",
	label: "Return Goods",
	singular: "Return Goods",
	description: "Track product returns, verification and item-level adjustments",
	access: [{ policy: "pages.returnGoods" }, { doctype: "EYP Return Goods", ptype: "read" }],
	sort: { fieldname: "creation", order: "desc" },
	tabs: RETURN_GOODS_TABS,
	pageLengths: [200],
	refresh: true,
	tableOnMobile: false,
	mobileFields: true,
	filterDrawer: true,
	filterTitle: "Filters",
	searchPlaceholder: "Search loaded return goods",
	emptyText: "No return goods found",
	totals: [{ fieldname: "no_of_cartons", label: "", labelColumn: "name", colon: false }],
	footerCount: "name",
	columns: [
		{ fieldname: "name", label: "ID", type: "data", link: true, width: 140, sortable: true },
		{ fieldname: "received_date", label: "Received Date", type: "datetime", width: 200, align: "right", sortable: true },
		{ fieldname: "customer_name", label: "Customer", type: "customer", customerField: "customer", width: 290 },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "data", width: 240, align: "right", format: dash },
		{ fieldname: "city", label: "City", type: "data", width: 100, format: dash },
		{ fieldname: "warehouse", label: "Warehouse", type: "link", doctype: "Warehouse", width: 200 },
		{ fieldname: "lr_number", label: "LR Number", type: "data", width: 140, format: dash },
		{ fieldname: "lr_date", label: "LR Date", type: "date", width: 120, sortable: true },
		{ fieldname: "type", label: "Type", type: "status", width: 100, colors: statusColors["Return Goods Type"] },
		{ fieldname: "total_boxes", label: "Boxes", type: "int", width: 70 },
		{ fieldname: "total_pieces", label: "Pieces", type: "int", width: 70 },
		{ fieldname: "no_of_cartons", label: "Cartons", type: "int", width: 80 },
		{ fieldname: "status", label: "Status", type: "status", width: 150, colors: statusColors["EYP Return Goods"] },
	],
	filters: [
		{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer" },
		{ fieldname: "name", label: "Return Goods", type: "link", doctype: "EYP Return Goods" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
		{ fieldname: "comments", label: "Comments", type: "data" },
		{ fieldname: "transport", label: "Transport", type: "link", doctype: "SD Transport" },
		{ fieldname: "credit_note", label: "Credit Note", type: "data" },
		{ fieldname: "warehouse", label: "Warehouse", type: "link", doctype: "Warehouse" },
		{
			fieldname: "creation", label: "Date", type: "date-range", rangeLabels: ["From Date", "To Date"], allowReversedRange: true,
			// Fusion compares creation directly to the selected dates, including midnight as the upper bound.
			toFilters: ([from, to]) => [from && ["creation", ">=", from], to && ["creation", "<=", to]].filter(Boolean),
		},
	],
	detail: { component: () => import("@/components/return-goods/ReturnGoodsDetailDialog.vue") },
}
