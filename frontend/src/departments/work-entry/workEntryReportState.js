export const REPORT_KEYS = Object.freeze({
	cutting: Object.freeze({
		daily: "cutting-work-entry-daily",
		range: "cutting-work-entry-range",
	}),
	finishing: Object.freeze({
		daily: "finishing-work-entry-daily",
		range: "finishing-work-entry-range",
	}),
})

export function workEntryReportKeys(scope) {
	return REPORT_KEYS[scope === "cutting" ? "cutting" : "finishing"]
}

export function workEntryReportColumns(scope) {
	const base = [
		{ key: "employee", label: "Emp ID", align: "left" },
		{ key: "employee_name", label: "Name", align: "left" },
		{ key: "operation", label: "Operation", align: "left" },
	]
	if (scope === "cutting") {
		return [
			...base,
			{ key: "qty_by_uom", label: "Total Qty", align: "right", numeric: true },
			{ key: "total_value", label: "Total Salary", align: "right", numeric: true, currency: true },
		]
	}
	return [
		...base,
		{ key: "advance", label: "Advance", align: "right", numeric: true, currency: true },
		{ key: "salary_amount", label: "Salary Amount", align: "right", numeric: true, currency: true },
		{ key: "total_value", label: "Total Salary", align: "right", numeric: true, currency: true },
	]
}

export function addDaysIso(isoDate, days) {
	const [year, month, day] = String(isoDate || "").split("-").map(Number)
	if (!year || !month || !day) return ""
	const date = new Date(Date.UTC(year, month - 1, day + days))
	return date.toISOString().slice(0, 10)
}

/** Pay week runs Friday to Thursday; returns the latest Thursday on or before `today` (matching Payroll Process). */
export function lastPayWeekEnd(today = "") {
	const [year, month, day] = String(today || "").split("-").map(Number)
	if (!year || !month || !day) return ""
	const daysSinceThursday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 3) % 7
	return addDaysIso(today, -daysSinceThursday)
}

export function defaultSummaryWeekRange(today = "") {
	const toDate = lastPayWeekEnd(today)
	const fromDate = toDate ? addDaysIso(toDate, -6) : ""
	return { fromDate, toDate }
}

export function defaultWorkEntryReportFilters(today = "") {
	const { fromDate, toDate } = defaultSummaryWeekRange(today)
	return {
		summary: false,
		date: String(today || ""),
		fromDate,
		toDate,
		employee: "",
	}
}

export function normalizeSingleEmployeeId(employee) {
	if (!employee) return ""
	if (Array.isArray(employee)) {
		return normalizeSingleEmployeeId(employee[0])
	}
	if (typeof employee === "object") {
		return String(employee.name ?? employee.employee ?? employee.value ?? "").trim()
	}
	return String(employee).trim()
}

export function formatWorkEntryReportEmployeeOption(raw) {
	if (!raw) return null
	if (typeof raw === "string") {
		const id = raw.trim()
		return id ? { name: id, label: id, employee_name: id, description: "", hideName: true } : null
	}
	const name = String(raw.name ?? raw.employee ?? "").trim()
	if (!name) return null
	const empName = String(raw.employee_name ?? "").trim()
	let label = String(raw.label ?? "").trim()
	if (!label) {
		const suffix = `(${name})`
		const cleanEmpName = empName.endsWith(suffix)
			? empName.slice(0, -suffix.length).trim()
			: empName
		label = cleanEmpName && cleanEmpName !== name ? `${cleanEmpName} (${name})` : name
	}
	const description = String(raw.description ?? raw.designation ?? "").trim()
	return {
		name,
		label,
		employee_name: empName || name,
		description: description === label ? "" : description,
		hideName: true,
	}
}

export function validateWorkEntryReportFilters(summaryMode, filters = {}) {
	const date = String(filters.date || "").trim()
	const fromDate = String(filters.fromDate || "").trim()
	const toDate = String(filters.toDate || "").trim()
	const employee = normalizeSingleEmployeeId(filters.employee)

	if (!summaryMode) {
		return date ? "" : "Date is required."
	}
	if (fromDate && toDate && fromDate > toDate) {
		return "From Date cannot be after To Date."
	}
	if (!fromDate && !toDate && !employee) {
		return "Select From Date and To Date, or select an Employee."
	}
	return ""
}

export function buildWorkEntryReportRequest(summaryMode, filters = {}) {
	const employee = normalizeSingleEmployeeId(filters.employee)
	if (!summaryMode) {
		return {
			date: String(filters.date || "").trim(),
			employee,
		}
	}
	return {
		from_date: String(filters.fromDate || "").trim(),
		to_date: String(filters.toDate || "").trim(),
		employee,
	}
}

export function restoreWorkEntryReportFormState(request = {}, isSummary = false, today = "") {
	const req = request && typeof request === "object" ? request : {}
	const summary = Boolean(isSummary)
	const defaults = defaultWorkEntryReportFilters(today)
	return {
		summary,
		filters: {
			summary,
			date: String(req.date || defaults.date).trim(),
			fromDate: String(req.from_date ?? req.fromDate ?? defaults.fromDate).trim(),
			toDate: String(req.to_date ?? req.toDate ?? defaults.toDate).trim(),
			employee: normalizeSingleEmployeeId(req.employee ?? req.employees),
		},
	}
}

function toFiniteNumber(value) {
	const n = Number(value)
	return Number.isFinite(n) ? n : 0
}

function roundCurrency(value) {
	return Math.round((toFiniteNumber(value) + Number.EPSILON) * 100) / 100
}

function formatQtyNumber(value) {
	const num = roundCurrency(value)
	return num.toLocaleString("en-IN", { maximumFractionDigits: 2 })
}

export function formatCuttingQtyLabel(pcsQty = 0, dozenQty = 0, fallbackLabel = "") {
	const pcs = roundCurrency(pcsQty)
	const dozen = roundCurrency(dozenQty)
	const parts = []
	if (pcs > 0) parts.push(`${formatQtyNumber(pcs)} Pcs`)
	if (dozen > 0) parts.push(`${formatQtyNumber(dozen)} Dozen`)
	if (parts.length) return parts.join(" · ")
	const trimmedFallback = String(fallbackLabel || "").trim()
	return trimmedFallback || "0"
}

function resolveCuttingUomQuantities(row) {
	const hasExplicit = row.pcs_qty !== undefined || row.dozen_qty !== undefined
	if (hasExplicit) {
		const pcsQty = roundCurrency(row.pcs_qty)
		const dozenQty = roundCurrency(row.dozen_qty)
		return {
			pcsQty,
			dozenQty,
			qtyByUom: formatCuttingQtyLabel(pcsQty, dozenQty, row.qty_by_uom),
		}
	}
	const rawLabel = String(row.qty_by_uom || "").trim()
	let pcsQty = 0
	let dozenQty = 0
	if (rawLabel) {
		for (const segment of rawLabel.split("·")) {
			const match = /^\s*([\d,]+(?:\.\d+)?)\s*(Pcs|Dozen)\s*$/i.exec(segment)
			if (!match) continue
			const amount = roundCurrency(Number(match[1].replaceAll(",", "")))
			if (match[2].toLowerCase() === "dozen") dozenQty = roundCurrency(dozenQty + amount)
			else pcsQty = roundCurrency(pcsQty + amount)
		}
	} else if (toFiniteNumber(row.total_qty) > 0) {
		pcsQty = roundCurrency(row.total_qty)
	}
	return {
		pcsQty,
		dozenQty,
		qtyByUom: formatCuttingQtyLabel(pcsQty, dozenQty, rawLabel),
	}
}

function normalizeReportRow(row, scope = "finishing", fallbackDate = "") {
	const isCutting = scope === "cutting"
	const employee = String(row.employee || "").trim()
	const employeeName = String(row.employee_name || employee).trim()
	const advance = isCutting ? 0 : roundCurrency(row.advance)
	const hasSalary = row.salary_amount !== undefined && row.salary_amount !== null
	const salaryAmount = hasSalary ? roundCurrency(row.salary_amount) : roundCurrency(row.total_value)
	const totalValue = isCutting
		? salaryAmount
		: hasSalary
			? roundCurrency(row.total_value)
			: roundCurrency(salaryAmount - advance)
	const cutQty = isCutting
		? resolveCuttingUomQuantities(row)
		: { pcsQty: 0, dozenQty: 0, qtyByUom: String(row.qty_by_uom || "").trim() }

	return {
		date: String(row.date || fallbackDate).trim(),
		employee,
		employee_name: employeeName || employee,
		operation: String(row.operation || (isCutting ? "Cutting" : "—")).trim() || (isCutting ? "Cutting" : "—"),
		day_count: Math.max(Number(row.day_count) || 0, 0),
		advance,
		total_qty: roundCurrency(row.total_qty),
		pcs_qty: cutQty.pcsQty,
		dozen_qty: cutQty.dozenQty,
		qty_by_uom: cutQty.qtyByUom,
		pcs_salary: isCutting ? roundCurrency(row.pcs_salary) : 0,
		dozen_salary: isCutting ? roundCurrency(row.dozen_salary) : 0,
		salary_amount: salaryAmount,
		total_value: totalValue,
		work_entries: Array.isArray(row.work_entries)
			? row.work_entries.map((w) => String(w || "").trim()).filter(Boolean)
			: [],
	}
}

export function extractWorkEntryReportDays(envelope, scope = "finishing") {
	if (!envelope || typeof envelope !== "object") return []
	const rawDays = Array.isArray(envelope.days)
		? envelope.days
		: Array.isArray(envelope.payload?.days)
			? envelope.payload.days
			: []

	return rawDays
		.filter((day) => day && typeof day === "object")
		.map((day) => {
			const date = String(day.date || "").trim()
			const rawRows = Array.isArray(day.rows) ? day.rows : []
			const rows = rawRows
				.filter((row) => row && typeof row === "object")
				.map((row) => normalizeReportRow(row, scope, date))
			return {
				date,
				rows,
			}
		})
}

export function extractWorkEntryReportSummaryRows(envelope, scope = "finishing") {
	if (!envelope || typeof envelope !== "object") return []
	const rawSummary = Array.isArray(envelope.summary_rows)
		? envelope.summary_rows
		: Array.isArray(envelope.payload?.summary_rows)
			? envelope.payload.summary_rows
			: null

	if (rawSummary) {
		return rawSummary
			.filter((row) => row && typeof row === "object")
			.map((row) => normalizeReportRow(row, scope))
	}

	const isCutting = scope === "cutting"
	const days = extractWorkEntryReportDays(envelope, scope)
	const byEmp = new Map()
	for (const day of days) {
		for (const row of day.rows) {
			const emp = row.employee
			let acc = byEmp.get(emp)
			if (!acc) {
				acc = {
					employee: emp,
					employee_name: row.employee_name || emp,
					operations: new Set(),
					dates: new Set(),
					advance: 0,
					total_qty: 0,
					pcs_qty: 0,
					dozen_qty: 0,
					pcs_salary: 0,
					dozen_salary: 0,
					salary_amount: 0,
					total_value: 0,
					work_entries: [],
				}
				byEmp.set(emp, acc)
			}
			if (acc.employee_name === emp && row.employee_name && row.employee_name !== emp) {
				acc.employee_name = row.employee_name
			}
			for (const op of String(row.operation || "").split(",")) {
				const trimmed = op.trim()
				if (trimmed && trimmed !== "—") acc.operations.add(trimmed)
			}
			if (day.date) acc.dates.add(day.date)
			acc.advance += toFiniteNumber(row.advance)
			acc.total_qty += toFiniteNumber(row.total_qty)
			acc.pcs_qty += toFiniteNumber(row.pcs_qty)
			acc.dozen_qty += toFiniteNumber(row.dozen_qty)
			acc.pcs_salary += toFiniteNumber(row.pcs_salary)
			acc.dozen_salary += toFiniteNumber(row.dozen_salary)
			acc.salary_amount += toFiniteNumber(row.salary_amount)
			acc.total_value += toFiniteNumber(row.total_value)
			for (const we of row.work_entries) {
				if (!acc.work_entries.includes(we)) acc.work_entries.push(we)
			}
		}
	}

	return [...byEmp.keys()].sort().map((emp) => {
		const acc = byEmp.get(emp)
		const pcsQty = roundCurrency(acc.pcs_qty)
		const dozenQty = roundCurrency(acc.dozen_qty)
		const salaryAmount = roundCurrency(acc.salary_amount)
		const advance = isCutting ? 0 : roundCurrency(acc.advance)
		const totalValue = isCutting ? salaryAmount : roundCurrency(salaryAmount - advance)
		return {
			date: "",
			employee: acc.employee,
			employee_name: acc.employee_name,
			operation: [...acc.operations].join(", ") || (isCutting ? "Cutting" : "—"),
			day_count: acc.dates.size,
			advance,
			total_qty: roundCurrency(acc.total_qty),
			pcs_qty: pcsQty,
			dozen_qty: dozenQty,
			qty_by_uom: isCutting ? formatCuttingQtyLabel(pcsQty, dozenQty) : "",
			pcs_salary: isCutting ? roundCurrency(acc.pcs_salary) : 0,
			dozen_salary: isCutting ? roundCurrency(acc.dozen_salary) : 0,
			salary_amount: salaryAmount,
			total_value: totalValue,
			work_entries: acc.work_entries,
		}
	})
}

export function computeWorkEntryReportMetrics(days = [], scope = "finishing", summaryRows = null) {
	const isCutting = scope === "cutting"
	const sourceRows = Array.isArray(summaryRows) && summaryRows.length
		? summaryRows
		: (days || []).flatMap((day) => day?.rows || [])

	let totalQty = 0
	let pcsQty = 0
	let dozenQty = 0
	let pcsSalary = 0
	let dozenSalary = 0
	let salaryAmount = 0
	let totalAdvance = 0
	let netTotalSalary = 0

	for (const row of sourceRows) {
		if (!row) continue
		totalQty += toFiniteNumber(row.total_qty)
		pcsQty += toFiniteNumber(row.pcs_qty)
		dozenQty += toFiniteNumber(row.dozen_qty)
		pcsSalary += toFiniteNumber(row.pcs_salary)
		dozenSalary += toFiniteNumber(row.dozen_salary)
		salaryAmount += toFiniteNumber(row.salary_amount)
		if (!isCutting) totalAdvance += toFiniteNumber(row.advance)
		netTotalSalary += toFiniteNumber(row.total_value)
	}

	const roundedPcs = roundCurrency(pcsQty)
	const roundedDozen = roundCurrency(dozenQty)
	const roundedSalaryAmount = roundCurrency(salaryAmount)
	const roundedAdvance = isCutting ? 0 : roundCurrency(totalAdvance)
	const roundedTotalSalary = isCutting ? roundedSalaryAmount : roundCurrency(netTotalSalary)

	return {
		totalQty: roundCurrency(totalQty),
		pcsQty: roundedPcs,
		dozenQty: roundedDozen,
		qtyByUom: isCutting ? formatCuttingQtyLabel(roundedPcs, roundedDozen) : "",
		pcsSalary: isCutting ? roundCurrency(pcsSalary) : 0,
		dozenSalary: isCutting ? roundCurrency(dozenSalary) : 0,
		salaryAmount: roundedSalaryAmount,
		totalAdvance: roundedAdvance,
		totalSalary: roundedTotalSalary,
		total: roundedTotalSalary,
	}
}
