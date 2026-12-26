import { parseDateValue } from "@/components/list/format"
import { NULL_DAY, parseDay } from "./columns"

const isNumber = (value) => value.trim() !== "" && !Number.isNaN(Number(value))

/** Frappe datatable's column filter syntax: `>5`, `<5`, `=5`, `!=5`, `5:10`, a bare number, else contains. */
export function parseFilter(keyword) {
	const text = String(keyword ?? "").trim()
	if (!text) return null
	const range = text.split(":")
	if (range.length === 2 && range.every((part) => isNumber(part) || parseDay(part) !== NULL_DAY))
		return { type: "range", values: range.map((part) => part.trim()) }
	const operator = /^(!=|>|<|=)\s*(.+)$/.exec(text)
	if (operator) return { type: operator[1], value: operator[2].trim() }
	if (isNumber(text)) return { type: "number", value: text }
	return { type: "contains", value: text.toLowerCase() }
}

function compareWith(filter, toValue) {
	const value = filter.value === undefined ? null : toValue(filter.value)
	switch (filter.type) {
		case ">":
			return (cell) => cell > value
		case "<":
			return (cell) => cell < value
		case "=":
			return (cell) => cell === value
		case "!=":
			return (cell) => cell !== value
		case "range": {
			const [low, high] = filter.values.map(toValue)
			return (cell) => cell >= low && cell <= high
		}
		default:
			return null
	}
}

/** Row test for a number column. Contains and bare numbers also match the plain text of the value. */
function numberTest(store, filter) {
	const values = store.values
	if (filter.type === "contains") return (row) => !store.isNull(row) && String(values[row]).includes(filter.value)
	if (filter.type === "number") {
		const number = Number(filter.value)
		return (row) => !store.isNull(row) && (values[row] === number || String(values[row]).includes(filter.value))
	}
	const test = compareWith(filter, Number)
	return (row) => !store.isNull(row) && test(values[row])
}

function dateTest(store, filter) {
	const values = store.values
	if (filter.type === "contains" || filter.type === "number") {
		return (row) => {
			const text = store.get(row)
			return text !== null && (text.includes(filter.value) || text.split("-").reverse().join("-").includes(filter.value))
		}
	}
	const test = compareWith(filter, store.kind === "date" ? parseDay : (value) => parseDateValue(value)?.getTime() ?? Number.NaN)
	return (row) => !store.isNull(row) && test(values[row])
}

const toCompareValue = (text) => (isNumber(text) ? Number(text) : text.toLowerCase())

/** Text is checked once per dictionary entry; numbers in text compare as numbers, like the datatable. */
function textTest(store, filter) {
	const isContains = filter.type === "contains" || filter.type === "number"
	const needle = filter.value?.toLowerCase()
	const compare = isContains ? null : compareWith(filter, toCompareValue)
	const matches = (text) => (isContains ? text.toLowerCase().includes(needle) : compare(toCompareValue(text)))
	const hits = Uint8Array.from(store.dictionary, (text) => (matches(text) ? 1 : 0))
	const codes = store.codes
	return (row) => codes[row] >= 0 && hits[codes[row]] === 1
}

/** A number column takes the number as shown, so "1,20,000" filters 120000. */
export function getRowTest(store, keyword) {
	const filter = parseFilter(store.kind === "number" ? String(keyword ?? "").replaceAll(",", "") : keyword)
	if (!filter) return null
	if (store.kind === "number") return numberTest(store, filter)
	if (store.kind === "date" || store.kind === "datetime") return dateTest(store, filter)
	return textTest(store, filter)
}
