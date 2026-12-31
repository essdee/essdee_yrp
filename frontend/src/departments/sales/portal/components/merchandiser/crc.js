/** Fusion's Cutting Ratio math (useCrcEditor / useCrcCalculation), ported as plain functions over the
 * legacy `crc_object`: parallel arrays, one entry per attribute combination, each `{ attributes, qty, total }`. */

export const CALC_FIELD_MAP = { Sales: "sales_ratio_perc", Order: "current_order_ratio", "Order Received": "order_received_ratio" }

export const ALL_METRIC_KEYS = [
	"sales_ratio",
	"sales_ratio_perc",
	"current_order",
	"current_order_ratio",
	"order_received",
	"order_received_ratio",
	"order_received_pcs",
	"stock",
	"current_order_pcs",
	"stock_pcs",
	"stock_tot_pcs",
	"evantual_stock_pcs",
	"stock_diff_evantual",
	"ev_cal1",
	"ev_cal2",
	"ev_cal3",
	"cutting_ratio",
	"cutting_ratio_round_10",
	"cutting_ratio_rounded_100",
	"manually_rounded",
	"stock_qty_after_lot",
	"order_after_dispatch",
	"order_after_dispatch_ratio",
	"req_ratio",
	"curr_stock_ratio",
	"stock_ratio_after_lot",
	"diff_1",
	"diff_2",
]

/** Rows read from the server and saved back. */
export const SOURCE_KEYS = ["current_order", "stock", "sales_ratio", "order_received"]
export const SAVED_KEYS = ["sales_ratio", "current_order", "order_received", "stock", "manually_rounded"]

export const clone = (value) => JSON.parse(JSON.stringify(value))

const pad = (value) => String(value).padStart(2, "0")
export const toInputDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
export const toSqlDatetime = (date) => `${toInputDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`

/** Legacy getRoundedValue: round exact halves down to a multiple of `fraction`. */
export function getRoundedValue(value, fraction) {
	const rem = value % fraction
	const whole = Math.floor(value / fraction)
	return rem > fraction / 2 ? (whole + 1) * fraction : whole * fraction
}

export const cartesianProduct = (arrays) => arrays.reduce((acc, cur) => acc.flatMap((x) => cur.map((y) => [...x, y])), [[]])

export const sameAttributes = (left, right) =>
	Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((value, index) => value === right[index])

export const findByAttributes = (rows, attributes) => (rows || []).find((row) => sameAttributes(row?.attributes, attributes)) || null

/** The size columns of the item: its primary attribute values, else one "default" column. */
export function getCellKeys(itemDetail) {
	const primary = itemDetail?.primary_attribute
	return primary ? itemDetail.attribute_values?.[primary] || [] : ["default"]
}

/** Legacy createNewConstructedDetails: every metric empty for each row; the server's variant `combinations`
 * when given (a stage may use its own attributes), else every combination of the row attributes. */
export function createCrc(itemDetail) {
	const names = itemDetail?.attributes || []
	const combos = itemDetail?.combinations ?? (names.length ? cartesianProduct(names.map((name) => itemDetail.attribute_values?.[name] || [])) : [[]])
	const keys = getCellKeys(itemDetail)
	const crc = Object.fromEntries(ALL_METRIC_KEYS.map((key) => [key, []]))
	for (const tuple of combos) {
		const entry = { attributes: [...tuple], qty: Object.fromEntries(keys.map((key) => [key, 0])), total: 0, childrens: [], lot: null }
		for (const key of ALL_METRIC_KEYS) crc[key].push(clone(entry))
	}
	return crc
}

/** Copy the server's measures (keyed by size) onto the matching combination of each metric. */
export function applyRows(crc, rows, keys) {
	for (let i = 0; i < crc.sales_ratio.length; i++) {
		const row = findByAttributes(rows, crc.sales_ratio[i].attributes)
		if (!row) continue
		for (const key of keys) {
			for (const cell of Object.keys(crc[key][i].qty)) {
				if (row[key]?.[cell] !== undefined && row[key]?.[cell] !== null) crc[key][i].qty[cell] = Number(row[key][cell]) || 0
			}
		}
	}
}

/** Saved "Stock Under Process" entries back under each Stock (Pcs) row. */
export function applyChildren(crc, rows) {
	for (const parent of crc.stock_pcs) {
		const row = findByAttributes(rows, parent.attributes)
		parent.childrens = (row?.children || []).map((child) => newChild(parent, child))
	}
}

export function newChild(parent, saved = {}) {
	const qty = Object.fromEntries(Object.keys(parent.qty).map((key) => [key, Number(saved.qty?.[key]) || 0]))
	return { attributes: [...parent.attributes], qty, total: 0, lot: saved.lot || null }
}

function sumInto(entry) {
	entry.total = Object.values(entry.qty || {}).reduce((total, value) => total + (Number(value) || 0), 0)
}

/** Legacy getCalculatedValue: the total, and optionally the ratio and the pieces (boxes x pieces per box). */
function getCalculatedValue(entry, ratio, pieces, piecesPerBox) {
	sumInto(entry)
	for (const key of Object.keys(entry.qty || {})) {
		if (ratio) ratio.qty[key] = entry.total > 0 ? Number(entry.qty[key]) / entry.total : 0
		if (pieces) pieces.qty[key] = piecesPerBox ? Number(entry.qty[key]) * Number(piecesPerBox) : 0
	}
	if (pieces) sumInto(pieces)
}

function calculateTotalWithChildren(parent, target) {
	for (const key of Object.keys(parent.qty || {})) {
		target.qty[key] = (parent.childrens || []).reduce((total, child) => total + (Number(child.qty[key]) || 0), Number(parent.qty[key]) || 0)
	}
	sumInto(target)
}

function calculateEventualQty(eventual, stockTotal, ratio, planQty) {
	eventual.total = (Number(planQty) || 0) + (Number(stockTotal.total) || 0)
	for (const key of Object.keys(eventual.qty || {})) eventual.qty[key] = Math.ceil(Number(ratio.qty[key]) * eventual.total)
}

function calculateEventualStockDiff(diff, stockTotal, eventual, cal1, cal2, cal3, ratio) {
	let negative = 0
	cal2.total = 0
	for (const key of Object.keys(diff.qty || {})) {
		const value = Number(eventual.qty[key]) - Number(stockTotal.qty[key] || 0)
		diff.qty[key] = value
		if (value < 0) negative += value
		cal1.qty[key] = value > 0 ? 1 : 0
		cal2.qty[key] = Number(ratio.qty[key] || 0) * cal1.qty[key]
		cal2.total += cal2.qty[key]
	}
	diff.total = negative
	for (const key of Object.keys(diff.qty || {})) cal3.qty[key] = (cal2.total !== 0 ? cal2.qty[key] / cal2.total : 0) * diff.total
	sumInto(cal3)
}

function calculateCuttingRatio(ratio, cal1, diff, cal3, round10, round100) {
	for (const key of Object.keys(ratio.qty || {})) {
		ratio.qty[key] = Number(cal1.qty[key] || 0) === 0 ? 0 : Number((Number(diff.qty[key] || 0) + Number(cal3.qty[key] || 0)).toFixed(0))
		round10.qty[key] = getRoundedValue(ratio.qty[key], 10)
		round100.qty[key] = getRoundedValue(ratio.qty[key], 100)
	}
	for (const entry of [ratio, round10, round100]) sumInto(entry)
}

function calculateStock(afterLot, afterDispatch, afterDispatchRatio, output, stockTotal, orderPieces) {
	for (const key of Object.keys(afterLot.qty || {})) {
		afterLot.qty[key] = Number(output.qty[key] || 0) + Number(stockTotal.qty[key] || 0)
		afterDispatch.qty[key] = afterLot.qty[key] - Number(orderPieces.qty[key] || 0)
	}
	sumInto(afterLot)
	sumInto(afterDispatch)
	for (const key of Object.keys(afterLot.qty || {})) {
		afterDispatchRatio.qty[key] = afterDispatch.qty[key] / (afterDispatch.total > 0 ? afterDispatch.total : 1)
	}
}

const share = (entry, key) => (Number(entry.total) > 0 ? Number(entry.qty[key]) / Number(entry.total) : 0)

function calculateVerification(crc, i, calcField) {
	for (const key of Object.keys(crc.cutting_ratio[i].qty || {})) {
		crc.req_ratio[i].qty[key] = crc[calcField][i].qty[key]
		crc.curr_stock_ratio[i].qty[key] = share(crc.stock_tot_pcs[i], key)
		crc.stock_ratio_after_lot[i].qty[key] = share(crc.stock_qty_after_lot[i], key)
		crc.diff_1[i].qty[key] = (crc.curr_stock_ratio[i].qty[key] - Number(crc.req_ratio[i].qty[key])) * 100
		crc.diff_2[i].qty[key] = (crc.stock_ratio_after_lot[i].qty[key] - Number(crc.req_ratio[i].qty[key])) * 100
	}
}

/** Bases, stock, eventual stock and the cutting ratio of combination `i`. */
export function recomputeRowValues(crc, header, i) {
	if (!crc.sales_ratio[i]) return
	const calcField = CALC_FIELD_MAP[header.calculation_based_on] || "sales_ratio_perc"
	getCalculatedValue(crc.sales_ratio[i], crc.sales_ratio_perc[i], null)
	getCalculatedValue(crc.current_order[i], crc.current_order_ratio[i], crc.current_order_pcs[i], header.pcs_per_box)
	getCalculatedValue(crc.order_received[i], crc.order_received_ratio[i], crc.order_received_pcs[i], header.pcs_per_box)
	getCalculatedValue(crc.stock[i], null, crc.stock_pcs[i], header.pcs_per_box)
	for (const child of crc.stock_pcs[i].childrens || []) sumInto(child)
	calculateTotalWithChildren(crc.stock_pcs[i], crc.stock_tot_pcs[i])
	const ratio = crc[calcField][i]
	calculateEventualQty(crc.evantual_stock_pcs[i], crc.stock_tot_pcs[i], ratio, header.plan_qty)
	calculateEventualStockDiff(crc.stock_diff_evantual[i], crc.stock_tot_pcs[i], crc.evantual_stock_pcs[i], crc.ev_cal1[i], crc.ev_cal2[i], crc.ev_cal3[i], ratio)
	calculateCuttingRatio(crc.cutting_ratio[i], crc.ev_cal1[i], crc.stock_diff_evantual[i], crc.ev_cal3[i], crc.cutting_ratio_round_10[i], crc.cutting_ratio_rounded_100[i])
	recomputeOutput(crc, header, i)
}

/** Stock after this lot and the verification rows, from the rounded or the manually rounded output. */
export function recomputeOutput(crc, header, i) {
	if (!crc.manually_rounded[i]) return
	sumInto(crc.manually_rounded[i])
	const output = header.is_manually_round ? crc.manually_rounded[i] : crc.cutting_ratio_rounded_100[i]
	calculateStock(crc.stock_qty_after_lot[i], crc.order_after_dispatch[i], crc.order_after_dispatch_ratio[i], output, crc.stock_tot_pcs[i], crc.current_order_pcs[i])
	calculateVerification(crc, i, CALC_FIELD_MAP[header.calculation_based_on] || "sales_ratio_perc")
}

/** Legacy resets every manual cell to the rounded output when any raw cutting ratio cell changes. */
export function quantitiesChanged(before, after) {
	if (!before || !after || before.length !== after.length) return true
	return after.some((row) => {
		const previous = findByAttributes(before, row.attributes)
		if (!previous) return true
		const keys = new Set([...Object.keys(previous.qty || {}), ...Object.keys(row.qty || {})])
		return [...keys].some((key) => Number(previous.qty?.[key] || 0) !== Number(row.qty?.[key] || 0))
	})
}

/** The rounded or manually rounded output, the "Cut" figures the dialog and the screenshot show. */
export const getOutputRows = (crc, header) => (header.is_manually_round ? crc.manually_rounded : crc.cutting_ratio_rounded_100) || []

/** The save payload rows: each combination's saved measures and its under-process stock. */
export function toSaveRows(crc) {
	return crc.sales_ratio.map((entry, i) => ({
		attributes: [...entry.attributes],
		...Object.fromEntries(SAVED_KEYS.map((key) => [key, { ...crc[key][i].qty }])),
		children: (crc.stock_pcs[i].childrens || []).map((child) => ({ lot: child.lot || null, qty: { ...child.qty } })),
	}))
}

/** Fusion's editor checks, in its order and words. */
export function getEditorError(header) {
	if (!header.item) return "Please select an Item"
	if (!header.start_date) return "Please pick a Start Date"
	if (!header.end_date) return "Please pick an End Date"
	if (header.end_date < header.start_date) return "End Date cannot be before Start Date"
	return ""
}

/** Fusion shows the item's actual primary values, including zero cells, rather than its full size range. */
export function getOutputGrid(detail, rows, item) {
	const keys = getCellKeys(detail)
	return {
		size_types: {},
		groups: rows.map((row, index) => ({
			key: String(index),
			product_name: item,
			size_type: null,
			attributes: Object.fromEntries((detail?.attributes || []).map((name, position) => [name, row.attributes[position]])),
			primary_attribute_values: keys.includes("default") ? [] : keys,
			qty: keys.includes("default") ? { Quantity: row.qty.default || 0 } : row.qty,
		})),
	}
}
