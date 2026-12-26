import { formatDate, formatNumber } from "@/components/list/format"
import { toViewColumns } from "@/components/report/view"

/** Capture every PPO row, including those outside the virtual table's viewport. */
export function createPpoCapture(result, rows, item) {
	const root = document.createElement("div")
	Object.assign(root.style, { position: "fixed", left: "-20000px", top: "0", width: "1600px", padding: "20px", boxSizing: "border-box", background: "#fff", color: "#111", font: "14px Arial, sans-serif" })
	const title = document.createElement("h2")
	title.textContent = `PPO Projection — ${item || ""}`
	root.append(title)
	function table(columns, data) {
		const element = document.createElement("table")
		Object.assign(element.style, { width: "100%", tableLayout: "fixed", borderCollapse: "collapse", marginBottom: "20px" })
		const totalWidth = columns.reduce((sum, column) => sum + (Number(column.width) || 100), 0)
		for (const [index, row] of [null, ...data].entries()) {
			const tr = document.createElement("tr")
			for (const column of columns) {
				const cell = document.createElement(index ? "td" : "th")
				const value = row?.[column.fieldname]
				cell.textContent = index ? (value == null ? column.empty ?? "" : column.type === "date" ? formatDate(value) : ["float", "int"].includes(column.type) ? formatNumber(value) : String(value)) : column.label
				Object.assign(cell.style, { width: `${100 * (Number(column.width) || 100) / totalWidth}%`, border: "1px solid #ddd", padding: "6px", overflowWrap: "break-word", textAlign: "left", background: index ? "#fff" : "#eee" })
				tr.append(cell)
			}
			element.append(tr)
		}
		root.append(element)
	}
	const ppos = result.chart?.ppos ?? []
	if (ppos.length) table([
		{ fieldname: "ppo", label: "PPO" },
		{ fieldname: "ppo_status", label: "PPO Status" },
		{ fieldname: "lot_link_status", label: "Lot Link" },
		{ fieldname: "linked_lots", label: "Linked Lots", width: 400 },
		{ fieldname: "lot_stages", label: "Lot / Work Order Status", width: 500 },
		{ fieldname: "projected", label: "Projected", type: "float" },
		{ fieldname: "achieved", label: "FG Inward", type: "float" },
		{ fieldname: "pending", label: "WIP", type: "float" },
	], ppos)
	table(toViewColumns(result.columns).map((column) => ({ ...column, label: column.lines?.filter(Boolean).join(" / ") || column.label })), rows)
	return root
}
