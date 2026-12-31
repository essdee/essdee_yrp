import { formatCurrency, formatDate, formatNumber } from "@/components/list/format"

export const formatPeriod = (doc) => `${formatDate(doc.from_date)} to ${formatDate(doc.to_date)}`
export const formatPercent = (value) => `${formatNumber(value)}%`
const field = (label, value) => ({ label, value: formatCurrency(value) })
const round = (value) => Math.round((Number(value) || 0) * 100) / 100

/** The statement's Sales Partners by name, e.g. for its title. */
export const getPartnerNames = (doc) => doc.sales_partners.map((row) => row.partner_name || row.sales_partner).join(", ")

/** The customers under each of the statement's Sales Partners, with the partner's commission as the group total. */
export function getCustomerGroups(doc) {
	return doc.sales_partners
		.map((partner) => {
			const rows = doc.customers.filter((row) => row.sales_partner === partner.sales_partner)
			const total = rows.reduce((sum, row) => sum + (Number(row.commission_amount) || 0), 0)
			return { key: partner.sales_partner, name: partner.partner_name || partner.sales_partner, total: formatCurrency(round(total)), rows }
		})
		.filter((group) => group.rows.length)
}

/** How the actual sale is worked out, in the order it is calculated. */
export function getWorkingFields(doc) {
	return [
		field("Sales Invoice Total", doc.invoice_total),
		field("Returns/Credit Note", doc.return_total),
		field("Taxes and Charges", doc.tax_amount),
		field("Journal Credit Notes", doc.journal_credit),
		field("Journal Debit Notes", doc.journal_debit),
		field("Excluded Journal Amount", doc.excluded_amount),
		field("Actual Sale", doc.actual_sale),
	]
}

/** What Purchase Invoices have yet to settle of the Sales Partner's commission. */
export const getBalance = (doc) => round(doc.total_commission - doc.settled_amount)

/** The Sales Partner's commission as a whole. */
export function getCommissionTiles(doc) {
	return [
		{ key: "total", label: "Total Commission", value: formatCurrency(doc.total_commission) },
		{ key: "settled", label: "Settled", value: formatCurrency(doc.settled_amount) },
		{ key: "balance", label: "Balance", value: formatCurrency(getBalance(doc)) },
	]
}

/** `format` receives the row second, which `formatCurrency` would read as a currency code. */
const money = (fieldname, label) => ({ fieldname, label, align: "right", format: (value) => formatCurrency(value) })

export const CUSTOMER_COLUMNS = [
	{ fieldname: "customer_name", label: "Customer", format: (value, row) => value || row.customer },
	{ fieldname: "supplier_name", label: "Sales Agent", format: (value, row) => value || row.supplier || "-" },
	money("actual_sale", "Actual Sale"),
	{ fieldname: "commission_rate", label: "Rate", align: "right", format: (value) => formatPercent(value) },
	money("commission_amount", "Commission"),
]

export const INVOICE_COLUMNS = [
	{ fieldname: "posting_date", label: "Date", format: (value) => formatDate(value) },
	{ fieldname: "name", label: "Purchase Invoice", href: (row) => row.url },
	{ fieldname: "supplier_name", label: "Sales Agent", format: (value, row) => value || row.supplier },
	money("base_grand_total", "Invoice Total"),
	money("base_net_total", "Before Tax"),
	money("returned_amount", "Returned (Before Tax)"),
]

/** Amounts are shown unsigned; the Type column says which way each one counts. */
const unsigned = (fieldname, label) => ({ fieldname, label, align: "right", format: (value) => formatCurrency(Math.abs(Number(value) || 0)) })
const VOUCHER_START = [
	{ fieldname: "posting_date", label: "Date", format: (value) => formatDate(value) },
	{ fieldname: "voucher_no", label: "Voucher", href: (row) => row.url },
	{ fieldname: "customer_name", label: "Customer" },
]

/** The two voucher lists of a statement; `amount` of a journal line is the part counted in the sale. */
export const VOUCHER_LISTS = [
	{
		key: "invoices",
		voucherType: "Sales Invoice",
		title: "Sales Invoices",
		emptyText: "No Sales Invoice in this period",
		columns: [...VOUCHER_START, { fieldname: "grand_total", label: "Type", format: (value) => (value < 0 ? "Return" : "Sale") }, unsigned("grand_total", "Amount"), unsigned("tax_amount", "Taxes and Charges")],
	},
	{
		key: "journals",
		voucherType: "Journal Entry",
		title: "Journal Entries",
		emptyText: "No journal entry is counted in this period",
		columns: [...VOUCHER_START, { fieldname: "amount", label: "Type", format: (value) => (value < 0 ? "Credit Note" : "Debit Note") }, { fieldname: "accounts", label: "Against", format: (value) => value || "-" }, unsigned("amount", "Amount")],
	},
]

export const getCell = (column, row) => (column.format ? column.format(row[column.fieldname], row) : (row[column.fieldname] ?? ""))

/** `{ supplier: allocated amount }`, the form the sales agents are edited in. */
export const fromAgents = (doc) => Object.fromEntries(doc.agents.map((row) => [row.supplier, row.allocated_amount]))
export const getAllocated = (form) => round(Object.values(form).reduce((total, amount) => total + (Number(amount) || 0), 0))
export const getUnallocated = (doc, form) => round(doc.total_commission - getAllocated(form))
export const getAgentBalance = (row, form) => round((form[row.supplier] ?? row.allocated_amount) - row.settled_amount)

/** Only the sales agents whose amount changed. */
export function getAllocationChanges(doc, form) {
	return Object.fromEntries(doc.agents.filter((row) => round(form[row.supplier]) !== round(row.allocated_amount)).map((row) => [row.supplier, round(form[row.supplier])]))
}

/** Why the allocation cannot be saved; empty when it can. */
export function getAllocationError(doc, form) {
	if (Object.values(form).some((amount) => amount === "" || amount === null || Number.isNaN(Number(amount)))) return "Enter an amount for every sales agent"
	if (Object.values(form).some((amount) => Number(amount) < 0)) return "An amount cannot be negative"
	const settled = doc.agents.find((row) => round(form[row.supplier]) < round(row.settled_amount))
	if (settled) return `${settled.supplier_name || settled.supplier} cannot go below the ${formatCurrency(settled.settled_amount)} already settled`
	const excess = round(getAllocated(form) - Math.max(doc.total_commission, 0))
	return excess > 0 ? `Sales agents are allocated ${formatCurrency(excess)} more than the total commission` : ""
}

/** Today in the browser's own time zone, as an ISO date. */
export function getToday(now = new Date()) {
	return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-")
}

/** Why a period cannot be calculated; empty when it can. Days still to come have no sales yet. */
export function getPeriodError(period, today = getToday()) {
	if (!period.from_date || !period.to_date) return "Select the from and to dates"
	if (period.from_date > period.to_date) return "From Date cannot be after To Date"
	return period.to_date > today ? "To Date cannot be after today" : ""
}

/** Link options of the Sales Agent field: only the statement's own sales agents, matched by name or ID. */
export function searchAgents(doc, text = "") {
	const typed = text.trim().toLowerCase()
	return doc.agents
		.filter((row) => `${row.supplier} ${row.supplier_name ?? ""}`.toLowerCase().includes(typed))
		.map((row) => ({ value: row.supplier, label: row.supplier_name || row.supplier, description: row.supplier }))
}

/** The before-tax total of the chosen invoices per sales agent, against what each is still owed. */
export function getSelectionError(doc, invoices, selected) {
	const totals = {}
	for (const invoice of invoices.filter((row) => selected.includes(row.name))) totals[invoice.supplier] = round((totals[invoice.supplier] ?? 0) + invoice.base_net_total)
	const over = doc.agents.find((row) => (totals[row.supplier] ?? 0) > round(row.allocated_amount - row.settled_amount))
	if (!over) return ""
	return `${over.supplier_name || over.supplier} has ${formatCurrency(round(over.allocated_amount - over.settled_amount))} left to settle; the selected invoices are ${formatCurrency(totals[over.supplier])}`
}
