import { parseDateValue } from "@/components/list/format"
import { normalize } from "./search"

export const NULL_DAY = -2147483648
export const DAY_MS = 86_400_000
const NUMBER_TYPES = new Set(["int", "float", "currency", "percent", "check", "index"])

export function getKind(type) {
	if (NUMBER_TYPES.has(type)) return "number"
	if (type === "date") return "date"
	if (type === "datetime") return "datetime"
	return "text"
}

/** Day number for "yyyy-mm-dd" or "dd-mm-yyyy"; NULL_DAY when it is not a date. */
export function parseDay(value) {
	const text = String(value ?? "").trim()
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text)
	const local = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(text)
	if (!iso && !local) return NULL_DAY
	const [year, month, day] = iso ? [iso[1], iso[2], iso[3]] : [local[3], local[2], local[1]]
	return Date.UTC(Number(year), Number(month) - 1, Number(day)) / DAY_MS
}

export function formatDay(day) {
	return day === NULL_DAY ? null : new Date(day * DAY_MS).toISOString().slice(0, 10)
}

function parseTime(value) {
	if (value === null || value === undefined) return Number.NaN
	return parseDateValue(value)?.getTime() ?? Number.NaN
}

function formatTime(time) {
	return Number.isNaN(time) ? null : new Date(time).toISOString()
}

/** Accents dropped, lower case, digit runs zero-padded so "Size 9" sorts before "Size 10". */
export function naturalKey(value) {
	return String(value)
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/\d+/g, (digits) => digits.replace(/^0+(?=\d)/, "").padStart(15, "0"))
}

/** Natural sort rank per dictionary entry; entries with equal keys share a rank. */
export function getRanks(dictionary) {
	const keys = dictionary.map(naturalKey)
	const order = dictionary.map((_, code) => code).sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : 0))
	const ranks = new Int32Array(dictionary.length)
	let rank = 0
	order.forEach((code, position) => {
		if (position > 0 && keys[order[position - 1]] !== keys[code]) rank += 1
		ranks[code] = rank
	})
	return ranks
}

function createTextStore(length) {
	const codes = new Int32Array(length).fill(-1)
	const dictionary = []
	const index = new Map()
	return {
		codes,
		dictionary,
		set(row, value) {
			if (value === null || value === undefined) return
			let code = index.get(value)
			if (code === undefined) {
				code = dictionary.length
				dictionary.push(value)
				index.set(value, code)
			}
			codes[row] = code
		},
		get: (row) => (codes[row] < 0 ? null : dictionary[codes[row]]),
		isNull: (row) => codes[row] < 0,
		finish() {
			index.clear()
			this.ranks = getRanks(dictionary)
			this.normalized = dictionary.map(normalize)
		},
	}
}

function createNumberStore(length, ArrayType, parse, format, nullValue) {
	const values = new ArrayType(length).fill(nullValue)
	const isNull = Number.isNaN(nullValue) ? (row) => Number.isNaN(values[row]) : (row) => values[row] === nullValue
	return {
		values,
		set(row, value) {
			values[row] = value === null || value === undefined ? nullValue : parse(value)
		},
		get: (row) => (isNull(row) ? null : format(values[row])),
		isNull,
		finish() {},
	}
}

/** A typed column store: text as dictionary codes, numbers as Float64, dates as day numbers. */
export function createStore(column, length) {
	const kind = getKind(column.type)
	if (kind === "text") return { kind, column, ...createTextStore(length) }
	if (kind === "date") return { kind, column, ...createNumberStore(length, Int32Array, parseDay, formatDay, NULL_DAY) }
	if (kind === "datetime") return { kind, column, ...createNumberStore(length, Float64Array, parseTime, formatTime, Number.NaN) }
	return { kind, column, ...createNumberStore(length, Float64Array, Number, (value) => value, Number.NaN) }
}
