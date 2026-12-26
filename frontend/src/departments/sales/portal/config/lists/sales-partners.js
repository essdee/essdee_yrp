import { salesPartnersApi } from "@/api/masters"
import { formatNumber } from "@/components/list/format"

const dash = (value) => value || "-"

/** Masters > Sales Partners: standard ERPNext Sales Partner, read through the masters list API and its count twin. */
export const salesPartnersList = {
	key: "sales-partners",
	serverSearch: true,
	doctype: "Sales Partner",
	label: "Sales Partners",
	singular: "Sales Partner",
	access: { policy: "components.masterTabs.salesPartners" },
	sort: { fieldname: "partner_name", order: "asc" },
	tabs: [{ key: "all", label: "All", ...salesPartnersApi }],
	pageLengths: [50],
	countUpperBound: 0,
	searchPlaceholder: "Search sales partners",
	emptyText: "No sales partners found",
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", align: "center", width: 70 },
		{ fieldname: "partner_name", label: "Sales Partner", type: "data", width: 320 },
		{ fieldname: "partner_type", label: "Type", type: "data", width: 140, format: dash },
		{ fieldname: "territory", label: "Territory", type: "data", width: 160, format: dash },
		{ fieldname: "custom_default_price_list", label: "Price List", type: "data", width: 200, format: dash },
		{ fieldname: "commission_rate", label: "Commission %", type: "float", width: 130, align: "right", format: (value) => formatNumber(value) },
	],
	card: {
		title: "partner_name",
		lines: [
			{ label: "Territory", fields: ["territory"] },
			{ label: "Price List", fields: ["custom_default_price_list"] },
		],
	},
	filters: [],
	detail: { component: () => import("@/components/masters/sales-partners/SalesPartnerDetailDialog.vue") },
}
