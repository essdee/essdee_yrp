import { toCategoryValues } from "@/components/list/category-filter"
import { serverCategoryFilter } from "@/config/lists/products"

export const MAX_CHANGES = 500

/** Half up to 2 decimals on the decimal value, so 4.30 + 5% gives 4.52 as the server would. */
export function roundRate(value) {
	return Math.round(Number((Number(value) * 100).toPrecision(12))) / 100
}

/** A cell's identity without its variant code: template, secondary attributes and size. */
export function cellKey(row, cell) {
	return JSON.stringify([row.template, row.attributes ?? {}, cell.size])
}

/** A paid item's single variant takes a price; a free row and a missing size stay read-only. */
export function isPriceable(row, cell) {
	return Boolean(cell.item && !row.is_free)
}

/** Every priceable cell on the page by key, with what the save API needs and the saved rate. */
export function getPriceCells(groups) {
	const cells = {}
	for (const group of groups) {
		for (const row of group.templates) {
			for (const cell of row.cells) {
				if (isPriceable(row, cell)) cells[cellKey(row, cell)] = { item_code: cell.item, uom: cell.stock_uom, rate: stockPrice(row, cell) }
			}
		}
	}
	return cells
}

/**
 * Edits that differ from the saved rate, keyed by template and size as the save API takes them; an emptied
 * cell is not a change. `old_rate` is the price the user saw, so the server refuses a save over a newer price.
 */
export function getChanges(edits, cells) {
	return Object.entries(edits)
		.filter(([key, value]) => key in cells && value !== "" && value !== null && roundRate(value) !== cells[key].rate)
		.map(([key, value]) => {
			const { rate, ...cell } = cells[key]
			return { ...cell, rate: roundRate(value), old_rate: rate ?? null }
		})
}

/** A changed or invalid cell is highlighted; a paid item needs a price above zero. */
export function getCellState(row, cell, edits) {
	const key = cellKey(row, cell)
	if (!(key in edits)) return ""
	const value = edits[key]
	if (value === "" || value === null) return ""
	const rate = Number(value)
	if (!Number.isFinite(rate) || rate <= 0) return "invalid"
	return roundRate(rate) === stockPrice(row, cell) ? "" : "changed"
}

export const normalizeUom = (uom) => ({ piece: "Piece", pieces: "Piece", pcs: "Piece", nos: "Piece", box: "Box", boxes: "Box" }[(uom || "").trim().toLowerCase()] ?? uom)

/** Variant conversion wins; template supplies only missing units. */
export function conversionFactors(template, variant = {}) {
	const normalized = (factors) => Object.fromEntries(Object.entries(factors).map(([uom, factor]) => [normalizeUom(uom), factor]))
	return { ...normalized(template), ...normalized(variant) }
}

export function priceFactor(row, displayUom, cell = {}) {
	const stock = normalizeUom(cell.stock_uom || row.price_uom)
	const unit = normalizeUom(displayUom || stock)
	if (unit === stock) return 1
	const factors = conversionFactors(row.uom_conversions ?? {}, cell.uom_conversions ?? {})
	return factors[unit] > 0 && factors[stock] > 0 ? factors[unit] / factors[stock] : null
}

export function stockPrice(row, cell) {
	if (cell.rate == null) return null
	const factor = priceFactor(row, cell.price_uom || row.price_uom, cell)
	return factor === null ? null : roundRate(cell.rate / factor)
}

export function displayPrice(row, cell, edits, displayUom) {
	const factor = priceFactor(row, displayUom, cell)
	if (factor === null) return ""
	const key = cellKey(row, cell)
	if (key in edits) return edits[key] === "" ? "" : roundRate(edits[key] * factor)
	const source = priceFactor(row, cell.price_uom || row.price_uom, cell)
	return cell.rate == null || source === null ? "" : roundRate(cell.rate * factor / source)
}

export function storedPrice(value, row, displayUom, cell = {}) {
	const factor = priceFactor(row, displayUom, cell)
	return value === "" || factor === null ? "" : roundRate(Number(value) / factor)
}

/** Prices are entered per piece: a priceable cell takes edits only while shown in its stock unit. */
export function isEditableUnit(row, cell, displayUom) {
	const stock = normalizeUom(cell.stock_uom || row.price_uom)
	return isPriceable(row, cell) && normalizeUom(displayUom || stock) === stock
}

/** The edits with one per-piece price set on every editable cell of the row; an empty value changes nothing. */
export function fillRow(edits, row, value, displayUom) {
	if (value === "" || value === null || !Number.isFinite(Number(value))) return edits
	const filled = row.cells.filter((cell) => isEditableUnit(row, cell, displayUom)).map((cell) => [cellKey(row, cell), roundRate(value)])
	return { ...edits, ...Object.fromEntries(filled) }
}

/** Club adjacent equal prices only; a missing size breaks the run. */
export function clubRanges(cells) {
	const ranges = []
	for (const cell of cells) {
		const previous = ranges.at(-1)
		if (cell.rate != null && previous?.rate === cell.rate) previous.end = cell.size
		else ranges.push({ start: cell.size, end: cell.size, rate: cell.rate })
	}
	return ranges
}

/** The units available across the loaded items, including variant-only conversions. */
export function getDisplayUoms(groups, priceUom) {
	return [...new Set([priceUom, ...groups.flatMap((group) => group.templates.flatMap((row) => [...Object.keys(row.uom_conversions ?? {}), ...row.cells.flatMap((cell) => Object.keys(cell.uom_conversions ?? {}))]))].filter(Boolean))]
}

/** Server filters of the item selector and the column filter row; empty values are left out. */
export function getGridFilters(item, columns) {
	const filters = item ? [["name", "=", item]] : []
	const categories = toCategoryValues(columns.categories)
	if (columns.item_group) filters.push(["item_group", "=", columns.item_group])
	if (columns.size_range) filters.push(["size_range", "=", columns.size_range])
	if (columns.size_type) filters.push(["size_type", "=", columns.size_type])
	if (Object.keys(categories).length) filters.push(...serverCategoryFilter.toFilters(categories))
	if (columns.is_free) filters.push(["is_free", "=", columns.is_free === "Free" ? 1 : 0])
	if (columns.unpriced) filters.push(["unpriced", "=", 1])
	return filters
}
