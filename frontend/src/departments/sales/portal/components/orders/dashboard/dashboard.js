/** The six tiles in order, each with its tone and flow-bar colour; Ordered is the sum of the rest. */
export const DASHBOARD_CARDS = [
	{ key: "ordered", label: "Ordered", tone: "text-ink-gray-9" },
	{ key: "invoiced", label: "Invoiced", tone: "text-ink-green-3", color: "bg-surface-green-3" },
	{ key: "in_packing", label: "In Packing", tone: "text-ink-blue-3", color: "bg-surface-blue-3" },
	{ key: "packed", label: "Packed", tone: "text-ink-gray-7", color: "bg-surface-gray-6" },
	{ key: "pending", label: "Pending", tone: "text-ink-amber-3", color: "bg-surface-amber-3" },
	{ key: "cancelled", label: "Cancelled", tone: "text-ink-red-3", color: "bg-surface-red-5" },
]

const FLOW = DASHBOARD_CARDS.slice(1)

/** The report's summary as `{ ordered, invoiced, in_packing, packed, pending, cancelled }`. */
export function getTotals(summary = []) {
	const totals = Object.fromEntries(DASHBOARD_CARDS.map((card) => [card.key, 0]))
	for (const entry of summary) totals[entry.key] = Number(entry.value) || 0
	return totals
}

/** Order Flow: each tile after Ordered as a share of the larger of ordered and their sum. */
export function getFlowSegments(totals) {
	const breakdown = FLOW.reduce((sum, segment) => sum + totals[segment.key], 0)
	const denominator = Math.max(totals.ordered, breakdown, 1)
	return FLOW.map(({ key, label, color }) => ({ key, label, color, value: totals[key], percentage: (totals[key] / denominator) * 100 }))
}

/** Fusion's Categorization Summary lists, in order: the report section, title and what a row names. */
export const CATEGORY_GROUPS = [
	{ key: "stock_not_available", label: "Stock Not Available", entityLabel: "Item" },
	{ key: "outdated_stock_not_available", label: "Outdated Stock Not Available", entityLabel: "Item" },
	{ key: "late_payment", label: "Late Payment", entityLabel: "Customer" },
	{ key: "outdated_late_payment", label: "Outdated Late Payment", entityLabel: "Customer" },
	{ key: "hold_by_agent", label: "Hold By Agent", entityLabel: "Customer" },
	{ key: "hold_by_party", label: "Hold By Party", entityLabel: "Customer" },
]

/** One report chunk `{ n, c }` as row objects; a column is a list or dictionary encoded `{ i, d }`. */
export function toRows({ n, c }) {
	const columns = Object.entries(c).map(([field, column]) => [field, Array.isArray(column) ? column : column.i.map((id) => (id < 0 ? null : column.d[id]))])
	return Array.from({ length: n }, (_, index) => Object.fromEntries(columns.map(([field, values]) => [field, values[index]])))
}

/** Order Categorisation rows as Fusion's Category Comparison bars and the six summary lists. */
export function getCategorisation(rows = []) {
	const comparison = rows.filter((row) => row.section === "comparison").map((row) => ({ label: row.label, all: Number(row.all_boxes) || 0, selected: Number(row.boxes) || 0 }))
	const groups = CATEGORY_GROUPS.map((group) => ({
		...group,
		rows: rows.filter((row) => row.section === group.key).map((row) => ({ name: row.name, label: row.label || row.name, quantity: Number(row.boxes) || 0 })),
	}))
	const max = Math.max(1, ...comparison.flatMap((row) => [row.all, row.selected]))
	return { comparison, groups, max }
}
