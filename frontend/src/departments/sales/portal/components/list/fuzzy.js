/** Fusion `utils/fuzzySearch.js`: accents dropped, lower case, anything but letters and digits is a space. */
export function normalize(value) {
	return String(value ?? "")
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLocaleLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

function isSubsequence(needle, haystack) {
	let index = 0
	for (const character of haystack) {
		if (character === needle[index]) index += 1
		if (index === needle.length) return true
	}
	return false
}

/** Fusion `matchesFuzzyQuery`: every query term is in the text, or its letters appear in order inside one word. */
export function matchesFuzzy(texts, query) {
	const terms = normalize(query).split(" ").filter(Boolean)
	if (!terms.length) return true
	const haystack = normalize(texts.filter((text) => text !== null && text !== undefined).join(" "))
	const words = haystack.split(" ")
	return terms.every((term) => haystack.includes(term) || words.some((word) => isSubsequence(term, word)))
}
