import { getLinkTitle } from "@/components/ui/link-search"
import { matchesFuzzy, normalize } from "./fuzzy"

export const INDICATOR_COLORS = ["gray", "blue", "orange", "yellow", "green", "red"]
const NUMERIC_TYPES = new Set(["currency", "float", "int", "percent"])
const LOCALE = "en-IN"
const DEFAULT_CURRENCY = "INR"

const integerFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
const currencyFormats = new Map()

export function parseDateValue(value) {
	if (value instanceof Date) return value
	if (typeof value !== "string") return new Date(value)

	const input = value.trim()
	const dayFirst = input.match(
		/^(\d{2})[-/](\d{2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
	)
	if (dayFirst) {
		const [, day, month, year, hours = "0", minutes = "0", seconds = "0"] = dayFirst
		return new Date(
			Number(year),
			Number(month) - 1,
			Number(day),
			Number(hours),
			Number(minutes),
			Number(seconds),
		)
	}

	if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
		return new Date(`${input}T00:00:00`)
	}

	// Frappe datetimes use a space between date and time. Normalising that
	// separator avoids browser-specific parsing differences, especially Safari.
	if (/^\d{4}-\d{2}-\d{2} /.test(input)) {
		return new Date(input.replace(" ", "T"))
	}

	return new Date(input)
}

export function formatDate(value) {
	if (!value) return ""
	if (value === "-" || value === "N/A") return "-"
	if (isDateTimeValue(value)) return formatDatetime(value)
	const date = parseDateValue(value)
	if (isNaN(date.getTime())) return String(value)
	const dd = String(date.getDate()).padStart(2, "0")
	const mm = String(date.getMonth() + 1).padStart(2, "0")
	return `${dd}-${mm}-${date.getFullYear()}`
}

export function formatDatetime(value) {
	if (!value) return ""
	if (value === "-") return "-"
	const date = parseDateValue(value)
	if (isNaN(date.getTime())) return String(value)
	const dd = String(date.getDate()).padStart(2, "0")
	const mm = String(date.getMonth() + 1).padStart(2, "0")
	let hours = date.getHours()
	const minutes = String(date.getMinutes()).padStart(2, "0")
	const seconds = String(date.getSeconds()).padStart(2, "0")
	const ampm = hours >= 12 ? "PM" : "AM"
	hours = String(hours % 12 || 12).padStart(2, "0")
	return `${dd}-${mm}-${date.getFullYear()} ${hours}:${minutes}:${seconds} ${ampm}`
}

export function isDateTimeValue(value) {
	if (typeof value !== "string") return false
	return /^(?:\d{4}-\d{2}-\d{2}|\d{2}[-/]\d{2}[-/]\d{4})[ T]\d{1,2}:\d{2}/.test(value.trim())
}

export function formatCurrency(value, currency = DEFAULT_CURRENCY) {
	const key = currency || DEFAULT_CURRENCY
	if (!currencyFormats.has(key)) {
		currencyFormats.set(
			key,
			new Intl.NumberFormat(LOCALE, { style: "currency", currency: key, maximumFractionDigits: 2 }),
		)
	}
	return currencyFormats.get(key).format(Number(value) || 0)
}

/** Indian grouping; fixed `decimals` when given, else up to two as the value needs. */
export function formatNumber(value, decimals) {
	const digits = decimals === undefined ? { maximumFractionDigits: 2 } : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }
	return (Number(value) || 0).toLocaleString(LOCALE, digits)
}

export function formatQuantity(value, decimals) {
	if (decimals !== undefined) return (Number(value) || 0).toLocaleString(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
	// Fusion matrices group the integer part without rounding or discarding decimal text.
	const text = String(value ?? 0)
	if (!Number.isFinite(Number(text))) return "0"
	const [integer, fraction] = text.split(".")
	return Number(integer).toLocaleString(LOCALE, { maximumFractionDigits: 0 }) + (fraction !== undefined ? `.${fraction}` : "")
}

const formatters = {
	link: (value, column) => getLinkTitle(column.doctype, value) || String(value),
	date: (value) => formatDate(value),
	datetime: (value) => formatDatetime(value),
	currency: (value, column, row) => formatCurrency(value, row[column.currencyField]),
	float: (value, column) => formatNumber(value, column.precision),
	int: (value) => integerFormat.format(Number(value) || 0),
	percent: (value, column) => `${formatNumber(value, column.precision)}%`,
}

export function formatCell(column, row) {
	const value = row[column.fieldname]
	if (column.format) return column.format(value, row)
	if (value === null || value === undefined || value === "") return ""
	if (column.labels) return column.labels[value] ?? String(value)
	const formatter = formatters[column.type]
	return formatter ? formatter(value, column, row) : String(value)
}

export function isNumeric(column) {
	return NUMERIC_TYPES.has(column.type)
}

const MIN_COLUMN_WIDTH = 48

/** Fusion's drag-resized column width: the start width plus the pointer travel, never under 48px. */
export function getResizedWidth(startWidth, travel) {
	return Math.max(MIN_COLUMN_WIDTH, Math.round(startWidth + travel))
}

export function getAlign(column) {
	return column.align ?? (isNumeric(column) ? "right" : "left")
}

export function getIndicatorColor(column, value) {
	const color = column.colors?.[value]
	return INDICATOR_COLORS.includes(color) ? color : "gray"
}

export function isCustomerColumn(column) {
	return column.type === "customer" || (column.type === "link" && column.doctype === "Customer")
}

export function getCustomerProps(column, row) {
	if (column.type === "customer") {
		const customer = row[column.customerField ?? "customer"]
		return { customer, label: row[column.fieldname] || customer }
	}
	return { customer: row[column.fieldname], label: row[column.secondaryField] || row[column.fieldname] }
}

/** Columns shown on a tab; `tabWidths` gives a tab its own width, as in Fusion's compact Invoiced view. */
export function getTabColumns(columns, tab) {
	return columns
		.filter((column) => !column.tabs || column.tabs.includes(tab))
		.map((column) => (column.tabWidths?.[tab] ? { ...column, width: column.tabWidths[tab] } : column))
}

export function sumRows(rows, fieldname) {
	return rows.reduce((total, row) => total + (Number(row[fieldname]) || 0), 0)
}

function formatTotal(total, rows) {
	const value = sumRows(rows, total.fieldname)
	return total.type === "currency" ? formatCurrency(value) : formatNumber(value)
}

/** Footer cell text per fieldname: the label under `labelColumn`, the sum under its own column when shown. */
export function getTotalCells(totals = [], columns, rows) {
	const visible = new Set(columns.map((column) => column.fieldname))
	const cells = {}
	for (const total of totals) {
		const value = formatTotal(total, rows)
		if (visible.has(total.fieldname)) {
			cells[total.labelColumn] = total.colon === false ? total.label : `${total.label}:`
			cells[total.fieldname] = value
		} else {
			cells[total.labelColumn] = `${total.label}: ${value}`
		}
	}
	return cells
}

export function getTotalsText(totals = [], rows) {
	return totals.map((total) => `${total.label}: ${formatTotal(total, rows)}`)
}

/** Fusion's fuzzy search over the loaded rows: each column's shown text, raw value and customer field. */
export function filterRows(rows, columns, text) {
	if (!normalize(text)) return rows
	return rows.filter((row) =>
		matchesFuzzy(
			columns.flatMap((column) => [formatCell(column, row), row[column.fieldname], column.customerField ? row[column.customerField] : null]),
			text,
		),
	)
}

/** Columns for an explicit `card` config; the eyebrow is the first of its fields shown on this tab.
 * A field that is not a column reads the raw value; a line whose column is not allowed is left out. */
export function getCardModel(card, columns, tabColumns) {
	const byName = Object.fromEntries(columns.map((column) => [column.fieldname, column]))
	const field = (fieldname) => byName[fieldname] ?? (fieldname && { fieldname, type: "data" })
	const visible = new Set(tabColumns.map((column) => column.fieldname))
	return {
		eyebrow: byName[card.eyebrow?.find((fieldname) => visible.has(fieldname))],
		title: field(card.title),
		status: byName[card.status],
		subtitle: field(card.subtitle),
		lines: (card.lines ?? [])
			.filter((line) => line.fields.every((fieldname) => byName[fieldname]))
			.map((line) => ({ ...line, columns: line.fields.map((fieldname) => byName[fieldname]) })),
		metrics: (card.metrics ?? []).map((metric) => ({ ...metric, column: field(metric.fieldname) })),
		footer: card.footer && { ...card.footer, column: byName[card.footer.fieldname] },
	}
}

export function getLineText(line, row) {
	const text = line.columns.map((column) => formatCell(column, row)).filter(Boolean).join(" · ")
	if (line.label) return `${line.label}: ${text || "—"}`
	return text || line.fallback || ""
}

export function getCardLayout(columns) {
	const visible = columns.filter((column) => column.mobile !== "hidden")
	const title = visible.find((column) => column.mobile === "title") ?? visible[0]
	const status = visible.find((column) => column.type === "status" && column !== title)
	return {
		title,
		status,
		subtitle: visible.filter((column) => column.mobile === "subtitle"),
		meta: visible.filter((column) => column.mobile === "meta" && column !== status),
	}
}

/** Fusion account report search matches one raw value or its displayed date, never fuzzy terms across cells. */
export function filterReportRows(rows, text) {
	const term = String(text ?? "").trim().toLocaleLowerCase()
	if (!term) return rows
	return rows.filter((row) => Object.values(row).some((value) => {
		if (value === null || value === undefined) return false
		if (String(value).toLocaleLowerCase().includes(term)) return true
		if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(value)) return false
		return formatDate(value).toLocaleLowerCase().includes(term)
	}))
}
