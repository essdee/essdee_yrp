import { defineAsyncComponent } from "vue"

/** The one shape of the category filter value: `{ category: [values] }` without empty categories. A single
 * picker (link, select, data) gives one value, which becomes a one-value list. */
export function toCategoryValues(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {}
	const entries = Object.entries(value)
		.map(([category, values]) => [category, (Array.isArray(values) ? values : [values]).filter((item) => typeof item === "string" && item)])
		.filter(([, values]) => values.length)
	return Object.fromEntries(entries)
}

/** Category values filter: `{ category: [values] }`, kept as JSON in the URL. */
export const categoryFilter = {
	fieldname: "categories",
	label: "Categories",
	component: defineAsyncComponent(() => import("./CategoryFilter.vue")),
	parse(text) {
		try {
			const value = toCategoryValues(JSON.parse(text))
			return Object.keys(value).length ? value : undefined
		} catch {
			return undefined
		}
	},
	serialize: (value) => JSON.stringify(value),
	format: (value) =>
		Object.entries(toCategoryValues(value))
			.map(([category, values]) => `${category}: ${values.join(", ")}`)
			.join("; "),
	toFilters: () => [],
}
