/** Fusion `utils/fuzzySearch.js` normalisation: accents dropped, lower case, anything but letters and digits is a space. */
export function normalize(value) {
	return String(value ?? "")
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLocaleLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

export function getTerms(query) {
	return normalize(query).split(" ").filter(Boolean)
}

/** Fusion `matchesFuzzyQuery` for one term and one value: contained, or its letters in order inside one word. */
export function matchesTerm(text, term) {
	if (text.includes(term)) return true
	let matched = 0
	for (let position = 0; position < text.length; position += 1) {
		const character = text[position]
		if (character === " ") matched = 0
		else if (character === term[matched] && ++matched === term.length) return true
	}
	return false
}

/** Per store, a row test for one term: text checks each dictionary entry once, dates each distinct day once. */
function getTermMatcher(store, term) {
	if (store.kind === "text") {
		const hits = Uint8Array.from(store.normalized, (text) => (matchesTerm(text, term) ? 1 : 0))
		return (row) => store.codes[row] >= 0 && hits[store.codes[row]] === 1
	}
	if (store.kind === "number") {
		if (!/^\d+$/.test(term)) return null
		return (row) => !store.isNull(row) && matchesTerm(getNumberText(store.values[row]), term)
	}
	const days = new Map()
	return (row) => {
		if (store.isNull(row)) return false
		const value = store.values[row]
		if (!days.has(value)) days.set(value, matchesTerm(normalize(getDateText(store.get(row))), term))
		return days.get(value)
	}
}

/** A number as Fusion's normalised text: digit runs separated by spaces ("12.5" -> "12 5"). */
function getNumberText(value) {
	const text = String(value)
	return /^\d+$/.test(text) ? text : text.replace(/[^0-9]+/g, " ").trim()
}

/** Dates match both as stored (yyyy-mm-dd) and as shown (dd-mm-yyyy). */
function getDateText(text) {
	const [date, time = ""] = text.replace("T", " ").replace(/Z$/, "").split(" ")
	return `${date} ${date.split("-").reverse().join("-")} ${time}`
}

/** Rows of `source` where every term matches some searchable column (Fusion: AND over terms). */
export function searchRows(source, stores, query) {
	const terms = getTerms(query)
	if (!terms.length) return source
	const matchers = terms.map((term) => stores.map((store) => getTermMatcher(store, term)).filter(Boolean))
	const result = new Uint32Array(source.length)
	let length = 0
	for (const row of source) {
		if (matchers.every((columns) => columns.some((matches) => matches(row)))) result[length++] = row
	}
	return result.slice(0, length)
}
