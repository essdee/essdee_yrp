import { paymentCommitmentsApi } from "@/api/orders"
import { orderExportColumns } from "@/components/orders/export"

export const paymentCommitments = {
	key: "payment-commitments", doctype: "Agent Payment Commitment", label: "Payment Commitments", rowKey: "name",
	/** Fusion renders the first 200 commitments without a pager; its ERP endpoint caps the requested million rows. */
	tabs: [{
		key: "all", label: "All", ...paymentCommitmentsApi, unpaged: true,
		api: (args, options) => paymentCommitmentsApi.api({ ...args, start: 0, page_length: 200 }, options),
	}], pageLengths: [200],
	searchRows: (rows, query) => {
		const term = query.trim().toLowerCase()
		return rows.filter((row) => !term || JSON.stringify(row).toLowerCase().includes(term))
	},
	sort: { fieldname: "creation", order: "desc" }, refresh: true, searchPlaceholder: "Search loaded commitments",
	filterDrawer: true, filterTitle: "Payment Commitment Filters", tableOnMobile: false,
	rowRoute: () => ({ name: "orders" }),
	export: {
		access: { policy: "components.reportExportActions.legacy" },
		title: () => "Payment Commitments", formats: ["xlsx", "pdf"], backgroundReport: "payment-commitment-export",
		get columns() { return orderExportColumns(paymentCommitments.columns, true) },
	},
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", width: 55 },
		{ fieldname: "customer", label: "Customer", type: "customer", width: 190, mobile: "title" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "data", width: 190, mobile: "subtitle" },
		{ fieldname: "commitment_date", label: "Commitment Date", type: "date", width: 125, mobile: "meta" },
		{ fieldname: "commitment_amount", label: "Amount", type: "currency", width: 125, mobile: "meta" },
		{ fieldname: "processed_amount", label: "Processed", type: "currency", width: 125, mobile: "meta" },
		{ fieldname: "commitment_status", label: "Status", type: "status", width: 100, mobile: "meta", colors: { Pending: "orange", Partial: "blue", Fulfilled: "green", Failed: "red" } },
		{ fieldname: "last_payment_date", label: "Last Payment", type: "date", width: 125 },
		{ fieldname: "order", label: "Order", type: "data", width: 130, mobile: "meta" },
		{ fieldname: "creation", label: "Created", type: "date", width: 130 },
	],
	filters: [
		{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
		{ fieldname: "commitment_status", label: "Status", type: "select", options: ["Pending", "Partial", "Fulfilled", "Failed"] },
		{ fieldname: "commitment_date", label: "Commitment Date", type: "date-range", allowReversedRange: true },
	],
}
