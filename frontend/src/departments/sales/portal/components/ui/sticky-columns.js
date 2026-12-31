/** Native tables distribute spare width across columns. Use the rendered first
 * column width, not its requested width, for the next frozen column's offset. */
const observers = new WeakMap()
export const vStickyColumns = {
	mounted(table) {
		const first = table.querySelector("thead tr:first-child > th")
		if (!first) return
		const measure = ([entry] = []) => {
			// Observer sizes exclude a dialog's entrance scale transform.
			const width = entry?.borderBoxSize?.[0]?.inlineSize ?? first.getBoundingClientRect().width
			table.style.setProperty("--sticky-first-width", `${width}px`)
		}
		const observer = new ResizeObserver(measure)
		observer.observe(first)
		observers.set(table, observer)
		measure()
	},
	beforeUnmount(table) {
		observers.get(table)?.disconnect()
		observers.delete(table)
	},
}
