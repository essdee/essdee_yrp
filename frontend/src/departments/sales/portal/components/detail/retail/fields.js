import { getStatusColor } from "@/config/status"
import { SUMMARY_STATUS, getSalesPersonLabel } from "./retail"

const ORDER_DOCTYPE = "YRP Retail Order"
const SUMMARY_DOCTYPE = "YRP Retail Order Summary"

/** Legacy order fields: Retailer, Customer, Sales Partner, Sales Person, Order Type, Date, Summary Ref, Comments. */
export function getRetailOrderFields(doc, names, summaryRoute) {
	return [
		{ label: "Retailer", value: names.retailer_name || doc.retailer, strong: true },
		{ label: "Customer", type: "customer", value: doc.customer, customerLabel: names.customer_name },
		{ label: "Sales Partner", value: names.sales_partner },
		{ label: "Sales Person", value: getSalesPersonLabel({ ...names, sales_person: doc.sales_person }) },
		{ label: "Order Type", value: doc.order_type },
		{ label: "Date", type: "datetime", value: doc.creation },
		{ label: "Summary Ref", value: doc.summary, to: doc.summary && summaryRoute(doc.summary) },
		{ label: "Form Status", value: doc.form_status },
		...(doc.notes ? [{ label: "Comments", value: doc.notes, wide: true }] : []),
	]
}

export function getRetailOrderBadge(doc) {
	return { label: doc.state, color: getStatusColor(ORDER_DOCTYPE, doc.state) }
}

/** Legacy summary header: Distributor, Start Date, End Date and Status. */
export function getRetailSummaryFields(doc, names) {
	const status = SUMMARY_STATUS[doc.docstatus]
	return [
		{ label: "Distributor", type: "customer", value: doc.customer, customerLabel: names.customer_name },
		{ label: "Start Date", type: "date", value: doc.from_date },
		{ label: "End Date", type: "date", value: doc.to_date },
		{ label: "Status", type: "status", value: status, color: getStatusColor(SUMMARY_DOCTYPE, doc.docstatus) },
	]
}

/** Fusion retail order quantities per size: the order and the part the dealer supplies from own stock. */
export const ORDER_QUANTITY_SETS = [
	{ key: "qty", label: "Order Qty" },
	{ key: "dealer_qty", label: "Dealer Stock", hideEmpty: true },
	{ key: "summarized_quantity", label: "Summarized", hideEmpty: true },
]

/** Summary demand per size: requested, supplied from dealer stock, left for the company and ordered. */
export const SUMMARY_QUANTITY_SETS = [
	{ key: "qty", label: "Requested" },
	{ key: "customer_stock", label: "Dealer Stock" },
	{ key: "company", label: "Company Qty" },
	{ key: "ordered", label: "Ordered", hideEmpty: true },
]

/** The summary's per order lines: the order and retailer before the sizes, the dealer quantity after. */
export const SUMMARY_ORDER_COLUMNS = [
	{ key: "retail_order", label: "Retail Order" },
	{ key: "retailer", label: "Retailer" },
]
export const SUMMARY_ORDER_TRAILING = [{ key: "dealer_qty", label: "Dealer Qty", hideZero: true }]
