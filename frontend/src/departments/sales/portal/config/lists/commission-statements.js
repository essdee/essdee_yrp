import { commissionStatementsApi } from "@/api/agent"
import { statusColors } from "@/config/status"

const DOCTYPE = "EYP Commission Statement"
const SETTLEMENT = statusColors["EYP Commission Settlement"]

/** Agent > Commission: the commission statements of one or more Sales Partners, latest created first. */
export const commissionStatementsList = {
	key: "commission-statements",
	doctype: DOCTYPE,
	label: "Commission",
	singular: "Commission Statement",
	access: { policy: "components.agentTabs.commission" },
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...commissionStatementsApi }],
	pageLengths: [50],
	countUpperBound: 0,
	emptyText: "No commission statements found",
	live: true,
	filterDrawer: true,
	filterTitle: "Commission Filters",
	rowRoute: (row) => ({ name: "commission-statement", params: { name: row.name } }),
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", align: "center", width: 70 },
		{ fieldname: "name", label: "Statement", type: "data", width: 130 },
		{ fieldname: "partner_names", label: "Sales Partners", type: "data", width: 280 },
		{ fieldname: "from_date", label: "From", type: "date", width: 120, align: "center", sortable: true },
		{ fieldname: "to_date", label: "To", type: "date", width: 120, align: "center" },
		{ fieldname: "actual_sale", label: "Actual Sale", type: "currency", width: 160, align: "right" },
		{ fieldname: "total_commission", label: "Commission", type: "currency", width: 160, align: "right", sortable: true },
		{ fieldname: "settled_amount", label: "Settled", type: "currency", width: 150, align: "right" },
		{ fieldname: "status", label: "Status", type: "status", width: 120, align: "center", colors: statusColors[DOCTYPE] },
		{ fieldname: "settlement_status", label: "Settlement", type: "status", width: 140, align: "center", colors: SETTLEMENT },
	],
	card: {
		title: "partner_names",
		lines: [
			{ label: "Status", fields: ["status"] },
			{ label: "Period", fields: ["from_date", "to_date"] },
			{ label: "Commission", fields: ["total_commission"] },
		],
	},
	filters: [
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
		{ fieldname: "status", label: "Status", type: "select", options: Object.keys(statusColors[DOCTYPE]) },
		{ fieldname: "settlement_status", label: "Settlement", type: "select", options: Object.keys(SETTLEMENT) },
	],
}
