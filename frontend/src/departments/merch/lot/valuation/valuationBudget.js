import { formatDisplayDate } from "../../../../utils/dateFormat.js"
import { formatMoney, formatQty, isZero } from "./lotValuation.js"

/** True when a saved valuation result includes a usable budget_actuals payload with split Trims and Packing materials. */
export function hasBudgetActuals(result) {
	const actuals = result?.budget_actuals
	if (!actuals?.available || !Array.isArray(actuals.lines)) return false
	const keys = new Set(actuals.lines.map((line) => line.key))
	return keys.has("trims") && keys.has("packing_materials")
}

/** Header metadata for the active Cutting Qty sheet, or null when no sheet is linked. */
export function budgetSheetMeta(budget) {
	const sheet = budget?.sheet
	if (!sheet) return null
	return {
		name: sheet.name,
		type: sheet.lot_costing_type || "Cutting Qty",
		cutQty: Number(sheet.total_qty) || 0,
		date: formatDisplayDate(sheet.creation),
	}
}

/** Build display rows (Cloth, CMT, Trims, Packing materials, optional Not assigned), Total, and stage/footnote metadata. */
export function budgetTableData(budgetActuals, budget) {
	const isPacking = budgetActuals?.is_packing !== false
	const stage = budgetActuals?.stage || "Packing"
	const qty = budgetActuals?.qty != null && Number(budgetActuals.qty) > 0 ? Number(budgetActuals.qty) : null
	const rawQty = Number(budgetActuals?.raw_qty ?? budgetActuals?.qty) || 0
	const sheet = budget?.sheet || null
	const budgetLines = budget?.lines || null
	const rawLines = budgetActuals?.lines || []

	const notAssignedLine = rawLines.find((line) => line.key === "not_assigned")
	const notAssignedTotal = Number(notAssignedLine?.total) || 0
	const notAssignedPerPc = qty != null ? notAssignedTotal / qty : null
	const hasNotAssigned = !isZero(notAssignedTotal)

	const rows = rawLines
		.filter((line) => line.key !== "not_assigned" || !isZero(line.total))
		.map((line) => buildRow(line, qty, sheet, budgetLines, isPacking, notAssignedPerPc))

	const totalActual = Number(budgetActuals?.ledger_value) || rows.reduce((sum, row) => sum + row.actualTotal, 0)
	const totalActualPerPc = qty != null ? totalActual / qty : null
	const totalBudgetPerPc = budgetLines?.total ?? null

	return {
		isPacking,
		stage,
		qty,
		rawQty,
		pieceBasis: budgetActuals?.piece_basis || "",
		pieceReason: budgetActuals?.piece_reason || "",
		hasNotAssigned,
		notAssignedNote: buildNotAssignedNote(notAssignedTotal, notAssignedPerPc),
		rows,
		total: buildTotalRow(totalActual, totalActualPerPc, totalBudgetPerPc, isPacking),
	}
}

function buildNotAssignedNote(notAssignedTotal, notAssignedPerPc) {
	if (isZero(notAssignedTotal)) return ""
	if (notAssignedPerPc != null) {
		return `${formatMoney(notAssignedPerPc)} per piece could not be traced to a cost line, so Cloth, CMT, Trims or Packing materials may be higher than shown. The Total is correct.`
	}
	return `${formatMoney(notAssignedTotal)} could not be traced to a cost line, so Cloth, CMT, Trims or Packing materials may be higher than shown. The Total is correct.`
}

function buildRow(line, qty, sheet, budgetLines, isPacking, notAssignedPerPc) {
	const isNotAssigned = line.key === "not_assigned"
	const actualTotal = Number(line.total) || 0
	const actualPerPc = qty != null ? actualTotal / qty : null
	const budgetPerPc = !isNotAssigned && budgetLines && budgetLines[line.key] != null ? Number(budgetLines[line.key]) : null
	const { diff, diffPct } = computeDiff(actualPerPc, budgetPerPc, isNotAssigned)
	const items = (line.items || []).map((item) => {
		const total = Number(item.total) || 0
		return {
			name: item.name,
			note: item.note || "",
			total,
			perPc: qty != null ? total / qty : null,
		}
	})

	return {
		key: line.key,
		label: line.label,
		subnote: line.subnote || "",
		isNotAssigned,
		isTotal: false,
		budgetPerPc,
		actualPerPc,
		actualTotal,
		diff,
		diffPct,
		diffDisplay: formatBudgetDiff(
			{ budgetPerPc, actualPerPc, diff, diffPct, isNotAssigned, isTotal: false },
			{ isPacking, notAssignedPerPc: notAssignedPerPc || 0 }
		),
		budgetBasis: lineBudgetBasis(line.key, sheet, budgetLines),
		items,
	}
}

function buildTotalRow(actualTotal, actualPerPc, budgetPerPc, isPacking) {
	const { diff, diffPct } = computeDiff(actualPerPc, budgetPerPc, false)
	return {
		key: "total",
		label: "Total",
		isNotAssigned: false,
		isTotal: true,
		budgetPerPc,
		actualPerPc,
		actualTotal,
		diff,
		diffPct,
		diffDisplay: formatBudgetDiff(
			{ budgetPerPc, actualPerPc, diff, diffPct, isNotAssigned: false, isTotal: true },
			{ isPacking, notAssignedPerPc: 0 }
		),
	}
}

function computeDiff(actualPerPc, budgetPerPc, isNotAssigned) {
	if (isNotAssigned || budgetPerPc == null || actualPerPc == null) return { diff: null, diffPct: null }
	const diff = actualPerPc - budgetPerPc
	const diffPct = isZero(budgetPerPc) ? null : (diff / budgetPerPc) * 100
	return { diff, diffPct }
}

/** Format diff in Rs, % and over/saved/left/not clear word; Not assigned and missing values never get a label. */
export function formatBudgetDiff(row, { isPacking = true, notAssignedPerPc = 0 } = {}) {
	if (!row || row.isNotAssigned || row.budgetPerPc == null || row.diff == null) {
		return { text: "—", pct: "", word: "", tone: "neutral" }
	}
	if (isZero(row.diff)) {
		return { text: formatMoney(0), pct: row.diffPct != null ? "(0.0%)" : "", word: "", tone: "neutral" }
	}
	const over = row.diff > 0
	const sign = over ? "+" : "−"
	const pct = row.diffPct != null ? `(${sign}${Math.abs(row.diffPct).toFixed(1)}%)` : ""
	if (over) {
		return { text: `${sign}${formatMoney(Math.abs(row.diff))}`, pct, word: "over", tone: "over" }
	}
	const underCoveredByUnassigned =
		!row.isTotal && !isZero(notAssignedPerPc) && Math.abs(row.diff) <= Number(notAssignedPerPc) + 1e-6
	if (underCoveredByUnassigned) {
		return { text: `${sign}${formatMoney(Math.abs(row.diff))}`, pct, word: "not clear", tone: "neutral" }
	}
	return {
		text: `${sign}${formatMoney(Math.abs(row.diff))}`,
		pct,
		word: isPacking ? "saved" : "left",
		tone: isPacking ? "saved" : "left",
	}
}

function lineBudgetBasis(key, sheet, budgetLines) {
	if (key === "not_assigned") {
		return "No budget line — these costs could not be placed in Cloth, CMT, Trims, or Packing materials."
	}
	if (!sheet) return "Budget not fixed — showing actual costs only."
	if (key === "cloth") {
		if (!(Number(sheet.total_qty) > 0)) {
			return `Budget: sheet ${sheet.name} has 0 cut qty, so per-piece cloth budget cannot be calculated.`
		}
		return `Budget: ${formatMoney(sheet.total_cloth_value)} ÷ ${formatQty(sheet.total_qty)} cut pcs = ${formatMoney(budgetLines.cloth)}/pc (sheet ${sheet.name}).`
	}
	if (key === "cmt") {
		const moved = Number(budgetLines?.print_in_trims) || 0
		if (!isZero(moved)) {
			const baseCmt = Number(budgetLines?.base_cmt ?? sheet.total_cmt) || 0
			const names = (budgetLines?.print_rows || [])
				.map((row) => row.name)
				.filter(Boolean)
				.join(", ")
			const namesPart = names ? ` (${names}, entered under trims)` : " (entered under trims)"
			return `Budget: CMT ${formatMoney(baseCmt)} + printing ${formatMoney(moved)}${namesPart} = ${formatMoney(budgetLines.cmt)}/pc (sheet ${sheet.name}).`
		}
		return `Budget: ${formatMoney(sheet.total_cmt)}/pc (sheet ${sheet.name}).`
	}
	if (key === "trims") {
		const moved = Number(budgetLines?.print_in_trims) || 0
		const trimsPart =
			budgetLines?.trims != null ? Number(budgetLines.trims) : (Number(sheet.trims_total) || 0) - moved
		if (!isZero(moved)) {
			return `Budget: trims ${formatMoney(sheet.trims_total)} − printing ${formatMoney(moved)} moved to CMT = ${formatMoney(trimsPart)}/pc (sheet ${sheet.name}).`
		}
		return `Budget: ${formatMoney(trimsPart)}/pc (sheet ${sheet.name}).`
	}
	if (key === "packing_materials") {
		const packingPart =
			budgetLines?.packing_materials != null
				? Number(budgetLines.packing_materials)
				: Number(sheet.packing_materials_total) || 0
		return `Budget: ${formatMoney(packingPart)}/pc (sheet ${sheet.name}).`
	}
	return ""
}
