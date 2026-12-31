import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import {
	buildDashboardPrintHtml,
	formatPrintCell,
	formatPrintFilterSummary,
	formatPrintHeaderLines,
	isMandatoryPrintColumn,
	loadPrintColumnOrder,
	loadPrintColumnPreferences,
	mergePrintColumnOrder,
	normalizeSelectedPrintColumns,
	printColumnStorageKey,
	reorderPrintColumns,
	resolveOrderedPrintColumns,
	resolvePrintColumns,
	resolveSelectedPrintColumns,
	savePrintColumnPreferences,
} from "../src/departments/planning/dashboard/dashboardPrint.js"

function memoryStorage(initial = {}) {
	const store = new Map(Object.entries(initial))
	return {
		getItem(key) {
			return store.has(key) ? store.get(key) : null
		},
		setItem(key, value) {
			store.set(key, String(value))
		},
		removeItem(key) {
			store.delete(key)
		},
	}
}

const DEFAULT_COLUMNS = [
	{ key: "ppo", label: "PPO" },
	{ key: "lot", label: "Lot" },
	{ key: "item", label: "Item" },
	{ key: "product_category", label: "Category" },
	{ key: "status", label: "Status" },
	{ key: "ppo_qty", label: "PPO/Lot Qty" },
	{ key: "delivery", label: "PPO Delivery Date" },
	{ key: "ta_expected_delivery", label: "T&A Resc Date" },
	{ key: "cut", label: "Cut" },
	{ key: "stitch", label: "Stitch" },
	{ key: "dispatch", label: "Pack/Dispatch" },
	{ key: "ta_status", label: "T&A Status" },
]

const CUTTING_COLUMNS = [
	{ key: "ppo", label: "PPO" },
	{ key: "lot", label: "Lot" },
	{ key: "item", label: "Item" },
	{ key: "product_category", label: "Category" },
	{ key: "status", label: "Status" },
	{ key: "previous_stage", label: "Previous Stage" },
	{ key: "ppo_qty", label: "PPO/Lot Qty" },
	{ key: "delivery", label: "PPO Delivery Date" },
	{ key: "ta_expected_delivery", label: "T&A Resc Date" },
	{ key: "process_delivered", label: "Total Delivered" },
	{ key: "process_received", label: "Total Received" },
	{ key: "cut", label: "Cut" },
	{ key: "cutting_start_date", label: "Cutting Start Date" },
	{ key: "cutting_end_date", label: "Cutting End Date" },
	{ key: "ta_status", label: "T&A Status" },
]

test("PPO, Lot and Item are mandatory while T&A Status is optional", () => {
	assert.equal(isMandatoryPrintColumn("ppo"), true)
	assert.equal(isMandatoryPrintColumn("lot"), true)
	assert.equal(isMandatoryPrintColumn("item"), true)
	assert.equal(isMandatoryPrintColumn("ta_status"), false)
	assert.equal(isMandatoryPrintColumn("status"), false)
	assert.equal(isMandatoryPrintColumn("cut"), false)

	// Even if preferences explicitly mark mandatory columns false, they stay selected.
	const resolved = resolveSelectedPrintColumns(DEFAULT_COLUMNS, {
		ppo: false,
		lot: false,
		item: false,
		ta_status: false,
		status: false,
		cut: false,
		stitch: false,
		dispatch: false,
		product_category: false,
		ppo_qty: false,
		delivery: false,
		ta_expected_delivery: false,
	})
	assert.deepEqual(resolved, ["ppo", "lot", "item"])

	// Normalizing an empty selection keeps mandatory columns in original order.
	assert.deepEqual(normalizeSelectedPrintColumns(DEFAULT_COLUMNS, []), ["ppo", "lot", "item"])

	// When lot column is absent (e.g., Lot not linked filter), only ppo and item remain mandatory.
	const withoutLot = DEFAULT_COLUMNS.filter((column) => column.key !== "lot")
	assert.deepEqual(normalizeSelectedPrintColumns(withoutLot, []), ["ppo", "item"])
})

test("print column preferences persist across prints and across different dashboard filters", () => {
	const storage = memoryStorage()
	const userId = "planner@essdee.com"

	// First visit: all columns default to selected.
	assert.deepEqual(
		resolveSelectedPrintColumns(DEFAULT_COLUMNS, loadPrintColumnPreferences(userId, storage)),
		DEFAULT_COLUMNS.map((column) => column.key),
	)

	// User prints Home with only mandatory columns + Status and PPO Delivery Date.
	savePrintColumnPreferences(userId, DEFAULT_COLUMNS, ["ppo", "lot", "item", "status", "delivery"], storage)

	// Clicking Print again later restores the exact same columns.
	const restoredHome = resolveSelectedPrintColumns(DEFAULT_COLUMNS, loadPrintColumnPreferences(userId, storage))
	assert.deepEqual(restoredHome, ["ppo", "lot", "item", "status", "delivery"])

	// Switching to In cutting keeps Category/Cut/T&A Status unchecked while defaulting unseen cutting columns to checked.
	const inCutting = resolveSelectedPrintColumns(CUTTING_COLUMNS, loadPrintColumnPreferences(userId, storage))
	assert.equal(inCutting.includes("product_category"), false)
	assert.equal(inCutting.includes("cut"), false)
	assert.equal(inCutting.includes("ta_status"), false)
	assert.equal(inCutting.includes("status"), true)
	assert.equal(inCutting.includes("delivery"), true)
	assert.equal(inCutting.includes("cutting_start_date"), true)
	assert.equal(inCutting.includes("cutting_end_date"), true)

	// Saving from In cutting with cutting_end_date unchecked does not wipe out hidden Home columns (like dispatch).
	savePrintColumnPreferences(
		userId,
		CUTTING_COLUMNS,
		["ppo", "lot", "item", "status", "delivery", "cutting_start_date"],
		storage,
	)
	const backOnHome = resolveSelectedPrintColumns(DEFAULT_COLUMNS, loadPrintColumnPreferences(userId, storage))
	assert.deepEqual(backOnHome, ["ppo", "lot", "item", "status", "delivery"])

	// Preferences are scoped per user.
	assert.notEqual(printColumnStorageKey("user-a"), printColumnStorageKey("user-b"))
	assert.deepEqual(
		resolveSelectedPrintColumns(DEFAULT_COLUMNS, loadPrintColumnPreferences("other@essdee.com", storage)),
		DEFAULT_COLUMNS.map((column) => column.key),
	)
})

test("corrupted or unavailable storage falls back cleanly", () => {
	const brokenStorage = memoryStorage({ [printColumnStorageKey("u1")]: "{not-valid-json" })
	assert.deepEqual(loadPrintColumnPreferences("u1", brokenStorage), {})

	const throwingStorage = {
		getItem() { throw new Error("SecurityError") },
		setItem() { throw new Error("QuotaExceededError") },
	}
	assert.deepEqual(loadPrintColumnPreferences("u1", throwingStorage), {})
	assert.doesNotThrow(() => savePrintColumnPreferences("u1", DEFAULT_COLUMNS, ["ppo", "lot", "item", "ta_status"], throwingStorage))
})

test("buildDashboardPrintHtml renders mandatory columns, pills, totals, layout-open @page, and escaped HTML", () => {
	const rows = [
		{
			ppo: "PPO-00004",
			lot: "LOT-001",
			item: "Boys Vest <Special> & Co",
			product_category: "Innerwear",
			status: "In cutting",
			ppo_qty: 1200,
			qty: 600,
			is_set: false,
			delivery: "2026-12-30",
			ta_expected_delivery: "2026-12-28",
			ta_expected_action: "Dispatch",
			cut: 400,
			stitch: 0,
			packed: 0,
			dispatch: 0,
			ta_status: "On Time",
		},
		{
			ppo: "PPO-00005",
			lot: "LOT-002",
			item: "Mens Brief",
			product_category: "Innerwear",
			status: "Packing in progress",
			ppo_qty: 500,
			qty: 500,
			is_set: true,
			delivery: "2027-01-05",
			ta_expected_delivery: "2027-01-08",
			ta_expected_action: "Packing",
			cut: 500,
			stitch: 480,
			packed: 300,
			dispatch: 250,
			to_alternative: 20,
			balance: -10,
			ta_status: "Delayed",
		},
	]

	const narrowHtml = buildDashboardPrintHtml({
		rows,
		columns: DEFAULT_COLUMNS,
		selectedKeys: ["status", "delivery"], // mandatory ppo, lot, item must be auto-included; ta_status stays omitted
		ppos: { "PPO-00004": { pieces: 1200 }, "PPO-00005": { pieces: 500 } },
		unit: "lot",
		sortLabel: "PPO",
		asOf: "2026-12-24",
		printedAt: new Date(2026, 11, 24, 18, 5),
		filters: { location: ["Tiruppur"], status: ["In cutting"] },
	})

	// Keep @page without a fixed `size:` rule so browsers expose the Portrait/Landscape Layout selector.
	assert.match(narrowHtml, /@page \{ margin: 6mm; \}/)
	assert.doesNotMatch(narrowHtml, /@page \{[^}]*size:/)
	// Lengthy column headers wrap cleanly to 2 lines in print.
	assert.deepEqual(formatPrintHeaderLines("PPO Delivery Date"), ["PPO Delivery", "Date"])
	assert.deepEqual(formatPrintHeaderLines("T&A Resc Date"), ["T&A Resc", "Date"])
	assert.deepEqual(formatPrintHeaderLines("Total Delivered"), ["Total", "Delivered"])
	assert.deepEqual(formatPrintHeaderLines("Pack/Dispatch"), ["Pack/", "Dispatch"])
	assert.deepEqual(formatPrintHeaderLines("Status"), ["Status"])
	assert.match(narrowHtml, /PPO Delivery<br>Date/)
	assert.match(narrowHtml, /data-print-col="ppo"/)
	assert.match(narrowHtml, /data-print-col="lot"/)
	assert.match(narrowHtml, /data-print-col="item"/)
	assert.match(narrowHtml, /data-print-col="status"/)
	assert.match(narrowHtml, /data-print-col="delivery"/)
	assert.doesNotMatch(narrowHtml, /data-print-col="ta_status"/)
	assert.doesNotMatch(narrowHtml, /data-print-col="cut"/)
	assert.doesNotMatch(narrowHtml, /data-print-col="stitch"/)
	assert.doesNotMatch(narrowHtml, /data-print-col="product_category"/)
	// No total row when no numeric column is selected.
	assert.doesNotMatch(narrowHtml, /data-print-total/)
	// Status and T&A Status render as plain text without boxed/colored pills.
	assert.doesNotMatch(narrowHtml, /pd-print__pill/)
	assert.match(narrowHtml, /<span class="pd-print__line">In cutting<\/span>/)
	// Escapes HTML safely.
	assert.doesNotMatch(narrowHtml, /<Special>/)
	assert.match(narrowHtml, /Boys Vest &#60;Special&#62; &#38; Co/)
	// Includes both rows, timestamp, & active filter chips.
	assert.match(narrowHtml, /PPO-00004/)
	assert.match(narrowHtml, /PPO-00005/)
	assert.match(narrowHtml, /Printed 24-12-2026, 6:05 PM/)
	assert.match(narrowHtml, /<b>Location:<\/b> Tiruppur/)
	assert.match(narrowHtml, /<b>Status:<\/b> In cutting/)

	const wideHtml = buildDashboardPrintHtml({
		rows,
		columns: DEFAULT_COLUMNS,
		selectedKeys: DEFAULT_COLUMNS.map((column) => column.key),
		ppos: { "PPO-00004": { pieces: 1200 }, "PPO-00005": { pieces: 500 } },
		printedAt: new Date(2026, 11, 24, 18, 5),
	})
	assert.match(wideHtml, /pd-print--dense/)
	assert.match(wideHtml, /data-print-total/)
	assert.match(wideHtml, /1,700 \/ 1,100/)
	assert.match(wideHtml, />900</)
	assert.match(wideHtml, /\+20 to alternative/)
	assert.match(wideHtml, /28-12-2026/)
	assert.doesNotMatch(wideHtml, /<div class="pd-print__filters">/)
})

test("formatPrintCell handles special columns and filter summary", () => {
	assert.deepEqual(
		formatPrintFilterSummary({ ppo: ["PPO-1"], location: ["Tiruppur", "Chengapalli"], item: [] }),
		["PPO: PPO-1", "Location: Tiruppur, Chengapalli"],
	)

	const groupedRow = {
		ppo: "PPO-00010",
		isGroup: true,
		lots: [{ lot: "LOT-10" }, { lot: "LOT-11" }],
		statuses: ["In cutting", "In sewing"],
		previous_stage: "Dyeing, Compacting",
		balance: -5,
		process_delivered: 120.5,
		process_delivered_uom: "Kg",
		last_dc: { name: "DC-01", posting_date: "2026-12-20" },
		po_last_grn: { name: "GRN-09", posting_date: "2026-12-22" },
		purchase_orders: [{ name: "PO-001" }, { name: "PO-002" }],
		ta_status: "Delayed",
	}

	assert.deepEqual(formatPrintCell(groupedRow, "lot", { isGrouped: true }).lines, ["LOT-10, LOT-11"])
	assert.deepEqual(formatPrintCell(groupedRow, "status", { isGrouped: true }).lines, ["In cutting", "In sewing"])
	assert.equal(formatPrintCell(groupedRow, "status", { isGrouped: true }).pills, undefined)
	assert.deepEqual(formatPrintCell(groupedRow, "previous_stage").lines, ["Dyeing", "Compacting"])
	assert.equal(formatPrintCell(groupedRow, "balance").isNegative, true)
	assert.equal(formatPrintCell(groupedRow, "process_delivered").sub, "Kg")
	assert.deepEqual(formatPrintCell(groupedRow, "purchase_orders").lines, ["PO-001", "PO-002"])
	assert.equal(formatPrintCell(groupedRow, "last_dc").lines[0].length > 0, true)
	assert.equal(formatPrintCell(groupedRow, "po_last_grn").lines[0].length > 0, true)
	// Long T&A action names allow wrapping in print HTML (no isNowrap) to avoid A4 overflow.
	const taCell = formatPrintCell({ ta_status: "FILE RECEIPT AND SAMPLE EVALUATION" }, "ta_status")
	assert.deepEqual(taCell.lines, ["FILE RECEIPT AND SAMPLE EVALUATION"])
	assert.equal(taCell.isNowrap, undefined)
	assert.equal(taCell.pills, undefined)

	const ppoOnlyRow = { ppo: "PPO-99", posting_date: "2026-12-01", purchase_orders: [{ name: "PO-1" }], status: "Lot not linked, PO created", ppo_qty: 240 }
	const ppoCell = formatPrintCell(ppoOnlyRow, "ppo", { tableMode: "ppo-only" })
	assert.equal(ppoCell.sub, "")
	const qtyCell = formatPrintCell(ppoOnlyRow, "ppo_qty", { tableMode: "ppo-only", ppos: { "PPO-99": { pieces: 240 } } })
	assert.deepEqual(qtyCell.lines, ["240"])
	assert.equal(qtyCell.sub, "Pcs")
	const unlinkedDefaultQty = formatPrintCell(ppoOnlyRow, "ppo_qty", { tableMode: "default", ppos: { "PPO-99": { pieces: 240 } } })
	assert.deepEqual(unlinkedDefaultQty.lines, ["240 / —"])
	assert.equal(unlinkedDefaultQty.sub, "Pcs")

	const pcsProcessRow = { process_delivered: 400, process_delivered_uom: "pcs", process_received: 350, process_received_uom: "pcs" }
	assert.equal(formatPrintCell(pcsProcessRow, "process_delivered").sub, "Pcs")
	assert.equal(formatPrintCell(pcsProcessRow, "process_received").sub, "Pcs")
	const zeroProcessRow = { process_delivered: 0, process_delivered_uom: "Kg", process_received: 0, process_received_uom: "pcs" }
	assert.equal(formatPrintCell(zeroProcessRow, "process_delivered").sub, "Kg")
	assert.equal(formatPrintCell(zeroProcessRow, "process_received").sub, "Pcs")

	// Normal lot rows also show Pcs on PPO/Lot Qty, Cut, Stitch, Pack/Dispatch, and Balance.
	const linkedLotRow = { ppo: "PPO-1", lot: "LOT-1", ppo_qty: 1000, qty: 800, cut: 600, stitch: 500, packed: 400, dispatch: 300, balance: 700 }
	assert.equal(formatPrintCell(linkedLotRow, "ppo_qty").sub, "Pcs")
	assert.equal(formatPrintCell(linkedLotRow, "cut").sub, "Pcs")
	assert.equal(formatPrintCell(linkedLotRow, "stitch").sub, "Pcs")
	assert.equal(formatPrintCell(linkedLotRow, "dispatch").sub, "Pcs")
	assert.equal(formatPrintCell(linkedLotRow, "balance").sub, "Pcs")

	// PPO-only print totals and process totals also display Pcs sublabel when unit is pieces
	const ppoOnlyHtml = buildDashboardPrintHtml({
		rows: [
			ppoOnlyRow,
			{ ppo: "PPO-100", status: "Lot not linked", ppo_qty: 160 },
		],
		columns: [
			{ key: "ppo", label: "PPO" },
			{ key: "item", label: "Item" },
			{ key: "ppo_qty", label: "PPO Qty" },
		],
		selectedKeys: ["ppo", "item", "ppo_qty"],
		tableMode: "ppo-only",
		ppos: { "PPO-99": { pieces: 240 }, "PPO-100": { pieces: 160 } },
	})
	assert.match(ppoOnlyHtml, /data-print-total[\s\S]*data-print-col="ppo_qty"><span class="pd-print__line">400<\/span><span class="pd-print__sub">Pcs<\/span>/)

	const pcsProcessHtml = buildDashboardPrintHtml({
		rows: [
			{ ppo: "PPO-1", lot: "L-1", item: "A", ...pcsProcessRow },
			{ ppo: "PPO-2", lot: "L-2", item: "B", process_delivered: 100, process_delivered_uom: "pcs", process_received: 50, process_received_uom: "pcs" },
		],
		columns: [
			{ key: "ppo", label: "PPO" },
			{ key: "lot", label: "Lot" },
			{ key: "item", label: "Item" },
			{ key: "process_delivered", label: "Total Delivered" },
			{ key: "process_received", label: "Total Received" },
		],
		selectedKeys: ["ppo", "lot", "item", "process_delivered", "process_received"],
	})
	assert.match(pcsProcessHtml, /data-print-total[\s\S]*data-print-col="process_delivered"><span class="pd-print__line">500<\/span><span class="pd-print__sub">Pcs<\/span>/)
	assert.match(pcsProcessHtml, /data-print-total[\s\S]*data-print-col="process_received"><span class="pd-print__line">400<\/span><span class="pd-print__sub">Pcs<\/span>/)
})

test("print totals include unlinked PPO quantities in PPO/Lot Qty for mixed and unlinked-only default views", () => {
	const ppos = {
		"PPO-1": { pieces: 1000 },
		"PPO-2": { pieces: 500 },
		"PPO-3": { pieces: 700 },
	}
	const linkedRow = { ppo: "PPO-1", lot: "LOT-1", item: "Vest", status: "In cutting", ppo_qty: 1000, qty: 1000, cut: 400 }
	const unlinkedRow1 = { ppo: "PPO-2", lot: null, item: "Brief", status: "Lot not linked", ppo_qty: null, qty: 0 }
	const unlinkedRow2 = { ppo: "PPO-3", lot: null, item: "Trunk", status: "Lot not linked, PO created", ppo_qty: 700, qty: 0 }

	const mixedHtml = buildDashboardPrintHtml({
		rows: [linkedRow, unlinkedRow1],
		columns: DEFAULT_COLUMNS,
		selectedKeys: ["ppo", "lot", "item", "ppo_qty", "cut"],
		ppos,
	})
	assert.match(mixedHtml, /data-print-total[\s\S]*1,500 \/ 1,000/)
	assert.match(mixedHtml, /data-print-total[\s\S]*>400</)

	const unlinkedOnlyHtml = buildDashboardPrintHtml({
		rows: [unlinkedRow1, unlinkedRow2],
		columns: DEFAULT_COLUMNS,
		selectedKeys: ["ppo", "lot", "item", "ppo_qty", "cut"],
		ppos,
	})
	assert.match(unlinkedOnlyHtml, /data-print-total[\s\S]*1,200 \/ —/)
})

test("mixed Kg and pcs process totals render dash in grouped rows and print totals without summing across units", async () => {
	const { groupDashboardRows } = await import("../src/departments/planning/dashboard/dashboardRows.js")
	const mixedGrouped = groupDashboardRows([
		{
			ppo: "PPO-M1", lot: "LOT-A", item: "Vest", status: "Knitting", status_rank: 201,
			process_delivered: 50, process_delivered_uom: "Kg", process_received: 40, process_received_uom: "Kg",
			ppo_qty: 500, qty: 500, cut: 0, stitch: 0, packed: 0, dispatch: 0, balance: 500,
		},
		{
			ppo: "PPO-M1", lot: "LOT-B", item: "Vest", status: "In sewing", status_rank: 500,
			process_delivered: 300, process_delivered_uom: "pcs", process_received: 200, process_received_uom: "pcs",
			ppo_qty: 500, qty: 500, cut: 400, stitch: 200, packed: 0, dispatch: 0, balance: 500,
		},
	])
	assert.equal(mixedGrouped[0].process_delivered, null)
	assert.equal(mixedGrouped[0].process_received, null)
	assert.equal(mixedGrouped[0].process_delivered_uom, null)
	assert.equal(mixedGrouped[0].process_received_uom, null)

	const singleUnitRow = {
		ppo: "PPO-M2", lot: "LOT-C", item: "Vest", status: "In sewing",
		process_delivered: 200, process_delivered_uom: "pcs", process_received: 150, process_received_uom: "pcs",
		ppo_qty: 500, qty: 500,
	}
	const html = buildDashboardPrintHtml({
		rows: [mixedGrouped[0], singleUnitRow],
		columns: [
			{ key: "ppo", label: "PPO" },
			{ key: "lot", label: "Lot" },
			{ key: "item", label: "Item" },
			{ key: "process_delivered", label: "Total Delivered" },
			{ key: "process_received", label: "Total Received" },
		],
		selectedKeys: ["ppo", "lot", "item", "process_delivered", "process_received"],
	})
	assert.match(html, /data-print-total[\s\S]*data-print-col="process_delivered">[^<]*<span class="pd-print__line">—<\/span>/)
	assert.match(html, /data-print-total[\s\S]*data-print-col="process_received">[^<]*<span class="pd-print__line">—<\/span>/)

	const { dashboardCsv } = await import("../src/departments/planning/dashboard/dashboardRows.js")
	const defaultCsv = dashboardCsv([mixedGrouped[0]], true, {}, "default", { showProcessTotals: true })
	const dataLine = defaultCsv.split("\n")[1]
	// Total Delivered and Total Received columns (after Delivery & T&A Resc Date) must be blank, not 0
	assert.match(dataLine, /PPO-M1,"LOT-A, LOT-B",Vest,,Knitting,1000,1000,,,,,400,200,0,0,0,/)
})

test("reordering helpers move optional columns while keeping PPO, Lot and Item fixed first", () => {
	// Resolve with custom order pins mandatory columns first in canonical order even if preferredOrder tries to move them,
	// while anchoring unseen optional columns after their nearest preceding default column.
	const resolved = resolveOrderedPrintColumns(DEFAULT_COLUMNS, ["ta_status", "item", "delivery", "ppo", "status", "lot"])
	assert.deepEqual(
		resolved.map((column) => column.key),
		[
			"ppo", "lot", "item",
			"product_category", "ta_status", "delivery",
			"ta_expected_delivery", "cut", "stitch", "dispatch",
			"status", "ppo_qty",
		],
	)

	// Even if input columns have mandatory columns out of order, they are pinned as ppo, lot, item.
	const scrambledMandatory = [
		{ key: "status", label: "Status" },
		{ key: "item", label: "Item" },
		{ key: "delivery", label: "PPO Delivery Date" },
		{ key: "lot", label: "Lot" },
		{ key: "ppo", label: "PPO" },
	]
	assert.deepEqual(
		resolveOrderedPrintColumns(scrambledMandatory, ["delivery", "status"]).map((column) => column.key),
		["ppo", "lot", "item", "delivery", "status"],
	)

	// When Lot is absent (e.g. Lot not linked), only PPO and Item stay pinned at the front.
	const withoutLot = DEFAULT_COLUMNS.filter((column) => column.key !== "lot")
	const reorderedWithoutLot = reorderPrintColumns(withoutLot, "ta_status", "product_category")
	assert.deepEqual(
		reorderedWithoutLot.slice(0, 4).map((column) => column.key),
		["ppo", "item", "ta_status", "product_category"],
	)

	// Drag-reorder upward and downward works on optional columns.
	const movedUp = reorderPrintColumns(DEFAULT_COLUMNS, "delivery", "product_category")
	assert.deepEqual(
		movedUp.slice(0, 6).map((column) => column.key),
		["ppo", "lot", "item", "delivery", "product_category", "status"],
	)
	const movedDown = reorderPrintColumns(DEFAULT_COLUMNS, "product_category", "delivery")
	assert.deepEqual(
		movedDown.slice(0, 7).map((column) => column.key),
		["ppo", "lot", "item", "status", "ppo_qty", "delivery", "product_category"],
	)

	// Mandatory columns cannot be dragged or used as a drop target.
	const defaultKeys = DEFAULT_COLUMNS.map((column) => column.key)
	assert.deepEqual(reorderPrintColumns(DEFAULT_COLUMNS, "ppo", "status").map((c) => c.key), defaultKeys)
	assert.deepEqual(reorderPrintColumns(DEFAULT_COLUMNS, "lot", "delivery").map((c) => c.key), defaultKeys)
	assert.deepEqual(reorderPrintColumns(DEFAULT_COLUMNS, "item", "cut").map((c) => c.key), defaultKeys)
	assert.deepEqual(reorderPrintColumns(DEFAULT_COLUMNS, "delivery", "ppo").map((c) => c.key), defaultKeys)
	assert.deepEqual(reorderPrintColumns(DEFAULT_COLUMNS, "delivery", "item").map((c) => c.key), defaultKeys)

	// normalizeSelectedPrintColumns and resolvePrintColumns preserve custom optional order with mandatory pinned first.
	assert.deepEqual(
		normalizeSelectedPrintColumns(DEFAULT_COLUMNS, ["delivery", "item", "ta_status", "ppo", "status", "delivery", "unknown"]),
		["ppo", "lot", "item", "delivery", "ta_status", "status"],
	)
	assert.deepEqual(
		resolvePrintColumns(DEFAULT_COLUMNS, ["cut", "delivery"]).map((c) => c.key),
		["ppo", "lot", "item", "cut", "delivery"],
	)
})

test("custom column order persists across prints, merges across status filters, and supports legacy storage", () => {
	const storage = memoryStorage()
	const userId = "planner@essdee.com"

	// Backwards compatibility: legacy flat `{ [key]: boolean }` storage loads cleanly with default order.
	storage.setItem(
		printColumnStorageKey(userId),
		JSON.stringify({ product_category: false, status: true, delivery: true, cut: false }),
	)
	const legacyPrefs = loadPrintColumnPreferences(userId, storage)
	assert.equal(legacyPrefs.product_category, false)
	assert.equal(legacyPrefs.cut, false)
	assert.deepEqual(loadPrintColumnOrder(userId, storage), [])
	assert.deepEqual(
		resolveSelectedPrintColumns(DEFAULT_COLUMNS, legacyPrefs),
		["ppo", "lot", "item", "status", "ppo_qty", "delivery", "ta_expected_delivery", "stitch", "dispatch", "ta_status"],
	)

	// User reorders Home optional columns (putting ta_status first and dispatch right after delivery) and saves.
	const homeOrder = [
		"ta_status",
		"product_category",
		"status",
		"ppo_qty",
		"delivery",
		"dispatch",
		"ta_expected_delivery",
		"cut",
		"stitch",
	]
	savePrintColumnPreferences(
		userId,
		DEFAULT_COLUMNS,
		["ppo", "lot", "item", "ta_status", "status", "delivery", "dispatch"],
		storage,
		homeOrder,
	)

	// Reopening Home restores both the custom order (even for unchecked columns) and selected checkboxes.
	const restoredHomePrefs = loadPrintColumnPreferences(userId, storage)
	assert.deepEqual(
		resolveOrderedPrintColumns(DEFAULT_COLUMNS, restoredHomePrefs.order).map((c) => c.key),
		["ppo", "lot", "item", ...homeOrder],
	)
	assert.deepEqual(
		resolveSelectedPrintColumns(DEFAULT_COLUMNS, restoredHomePrefs),
		["ppo", "lot", "item", "ta_status", "status", "delivery", "dispatch"],
	)

	// Switching to In cutting carries over shared custom order (ta_status before status before delivery).
	const cuttingOrdered = resolveOrderedPrintColumns(CUTTING_COLUMNS, loadPrintColumnOrder(userId, storage))
	const cuttingKeys = cuttingOrdered.map((c) => c.key)
	assert.deepEqual(cuttingKeys.slice(0, 4), ["ppo", "lot", "item", "ta_status"])
	assert.ok(cuttingKeys.indexOf("ta_status") < cuttingKeys.indexOf("status"))
	assert.ok(cuttingKeys.indexOf("status") < cuttingKeys.indexOf("delivery"))

	// Reordering Cutting-only columns (moving cutting_start_date right after delivery) and saving
	// must NOT lose Home-only columns (dispatch, stitch) or their relative positions.
	const cuttingReordered = reorderPrintColumns(cuttingOrdered, "cutting_start_date", "ta_expected_delivery")
	savePrintColumnPreferences(
		userId,
		CUTTING_COLUMNS,
		["ppo", "lot", "item", "ta_status", "status", "delivery", "cutting_start_date"],
		storage,
		cuttingReordered.filter((c) => !isMandatoryPrintColumn(c.key)).map((c) => c.key),
	)

	// Back on Home: dispatch stays right after delivery and stitch stays at the end!
	const backOnHomeOrder = resolveOrderedPrintColumns(DEFAULT_COLUMNS, loadPrintColumnPreferences(userId, storage))
	assert.deepEqual(backOnHomeOrder.map((c) => c.key), ["ppo", "lot", "item", ...homeOrder])
	assert.deepEqual(
		resolveSelectedPrintColumns(DEFAULT_COLUMNS, loadPrintColumnPreferences(userId, storage)),
		["ppo", "lot", "item", "ta_status", "status", "delivery", "dispatch"],
	)

	// Back on Cutting: cutting_start_date stays right after delivery!
	const backOnCuttingKeys = resolveOrderedPrintColumns(CUTTING_COLUMNS, loadPrintColumnPreferences(userId, storage)).map((c) => c.key)
	assert.equal(backOnCuttingKeys.indexOf("cutting_start_date"), backOnCuttingKeys.indexOf("delivery") + 1)

	// Resetting order on Home restores Home to default WITHOUT scrambling Cutting's custom cutting_start_date position!
	const defaultHomeOptional = DEFAULT_COLUMNS.filter((c) => !isMandatoryPrintColumn(c.key)).map((c) => c.key)
	savePrintColumnPreferences(
		userId,
		DEFAULT_COLUMNS,
		["ppo", "lot", "item", "status", "delivery"],
		storage,
		defaultHomeOptional,
	)
	const afterHomeResetPrefs = loadPrintColumnPreferences(userId, storage)
	assert.deepEqual(
		resolveOrderedPrintColumns(DEFAULT_COLUMNS, afterHomeResetPrefs).map((c) => c.key),
		DEFAULT_COLUMNS.map((c) => c.key),
	)
	const cuttingAfterHomeReset = resolveOrderedPrintColumns(CUTTING_COLUMNS, afterHomeResetPrefs).map((c) => c.key)
	assert.equal(cuttingAfterHomeReset.indexOf("cutting_start_date"), cuttingAfterHomeReset.indexOf("delivery") + 1)
	assert.ok(cuttingAfterHomeReset.indexOf("cutting_start_date") < cuttingAfterHomeReset.indexOf("cutting_end_date"))
	// Global order also stays unscrambled (cutting_start_date before cutting_end_date) for any other cutting filter variant.
	const globalOrderAfterHomeReset = loadPrintColumnOrder(userId, storage)
	assert.ok(globalOrderAfterHomeReset.indexOf("cutting_start_date") < globalOrderAfterHomeReset.indexOf("cutting_end_date"))
	assert.deepEqual(loadPrintColumnOrder(userId, storage, DEFAULT_COLUMNS), [])
	assert.equal(loadPrintColumnOrder(userId, storage, CUTTING_COLUMNS).indexOf("cutting_start_date"), cuttingAfterHomeReset.indexOf("delivery") - 2)

	// Re-printing Cutting (e.g. toggling a checkbox without resetting Cutting) must NOT undo Home's explicit Reset!
	savePrintColumnPreferences(
		userId,
		CUTTING_COLUMNS,
		["ppo", "lot", "item", "ta_status", "status", "delivery", "cutting_start_date", "cut"],
		storage,
		cuttingReordered.filter((c) => !isMandatoryPrintColumn(c.key)).map((c) => c.key),
	)
	assert.deepEqual(
		resolveOrderedPrintColumns(DEFAULT_COLUMNS, loadPrintColumnPreferences(userId, storage)).map((c) => c.key),
		DEFAULT_COLUMNS.map((c) => c.key),
	)

	// Resetting Cutting too clears all saved order/viewOrders/resetViews back to [].
	const defaultCuttingOptional = CUTTING_COLUMNS.filter((c) => !isMandatoryPrintColumn(c.key)).map((c) => c.key)
	savePrintColumnPreferences(
		userId,
		CUTTING_COLUMNS,
		["ppo", "lot", "item", "status", "delivery"],
		storage,
		defaultCuttingOptional,
	)
	assert.deepEqual(loadPrintColumnOrder(userId, storage), [])
	assert.equal(loadPrintColumnPreferences(userId, storage).viewOrders, undefined)
	assert.equal(loadPrintColumnPreferences(userId, storage).resetViews, undefined)

	// Printing an uncustomized view (Cutting) passively without dragging does NOT freeze Home's order onto it;
	// resetting Home later clears order completely and Cutting returns to default order.
	const passiveStorage = memoryStorage()
	savePrintColumnPreferences("u-passive", DEFAULT_COLUMNS, DEFAULT_COLUMNS.map((c) => c.key), passiveStorage, homeOrder)
	const inheritedCuttingOptional = resolveOrderedPrintColumns(
		CUTTING_COLUMNS,
		loadPrintColumnPreferences("u-passive", passiveStorage),
	).filter((c) => !isMandatoryPrintColumn(c.key)).map((c) => c.key)
	savePrintColumnPreferences("u-passive", CUTTING_COLUMNS, ["ppo", "lot", "item", "ta_status", "delivery"], passiveStorage, inheritedCuttingOptional)
	savePrintColumnPreferences("u-passive", DEFAULT_COLUMNS, DEFAULT_COLUMNS.map((c) => c.key), passiveStorage, defaultHomeOptional)
	assert.deepEqual(loadPrintColumnOrder("u-passive", passiveStorage), [])
	assert.deepEqual(
		resolveOrderedPrintColumns(CUTTING_COLUMNS, loadPrintColumnPreferences("u-passive", passiveStorage)).map((c) => c.key),
		CUTTING_COLUMNS.map((c) => c.key),
	)

	// Passively printing Cutting when Home only reordered non-overlapping columns (dispatch before stitch)
	// must NOT add Cutting to resetViews, so later shared-column moves on Home still carry over to Cutting.
	const nonOverlapStorage = memoryStorage()
	const homeOnlySwap = [
		"product_category",
		"status",
		"ppo_qty",
		"delivery",
		"ta_expected_delivery",
		"cut",
		"dispatch",
		"stitch",
		"ta_status",
	]
	savePrintColumnPreferences("u-nonoverlap", DEFAULT_COLUMNS, DEFAULT_COLUMNS.map((c) => c.key), nonOverlapStorage, homeOnlySwap)
	savePrintColumnPreferences("u-nonoverlap", CUTTING_COLUMNS, CUTTING_COLUMNS.map((c) => c.key), nonOverlapStorage, defaultCuttingOptional)
	assert.equal(loadPrintColumnPreferences("u-nonoverlap", nonOverlapStorage).resetViews, undefined)
	savePrintColumnPreferences("u-nonoverlap", DEFAULT_COLUMNS, DEFAULT_COLUMNS.map((c) => c.key), nonOverlapStorage, homeOrder)
	assert.equal(
		resolveOrderedPrintColumns(CUTTING_COLUMNS, loadPrintColumnPreferences("u-nonoverlap", nonOverlapStorage))[3].key,
		"ta_status",
	)

	// Unseen filter-specific columns stay anchored in their natural positions (before T&A Status),
	// and Reset order clears saved order back to [] when all saved keys belong to the reset view.
	const filterStorage = memoryStorage()
	const movedDelivery = [
		"product_category",
		"status",
		"delivery",
		"ppo_qty",
		"ta_expected_delivery",
		"cut",
		"stitch",
		"dispatch",
		"ta_status",
	]
	savePrintColumnPreferences("u-filter", DEFAULT_COLUMNS, DEFAULT_COLUMNS.map((c) => c.key), filterStorage, movedDelivery)
	const cuttingWithHomeOrder = resolveOrderedPrintColumns(CUTTING_COLUMNS, loadPrintColumnOrder("u-filter", filterStorage)).map((c) => c.key)
	assert.equal(cuttingWithHomeOrder.at(-1), "ta_status")
	assert.equal(cuttingWithHomeOrder.indexOf("cutting_start_date"), cuttingWithHomeOrder.indexOf("cut") + 1)
	assert.equal(cuttingWithHomeOrder.indexOf("cutting_end_date"), cuttingWithHomeOrder.indexOf("cutting_start_date") + 1)
	assert.ok(cuttingWithHomeOrder.indexOf("delivery") < cuttingWithHomeOrder.indexOf("ppo_qty"))

	savePrintColumnPreferences("u-filter", DEFAULT_COLUMNS, DEFAULT_COLUMNS.map((c) => c.key), filterStorage, defaultHomeOptional)
	assert.deepEqual(loadPrintColumnOrder("u-filter", filterStorage), [])
	assert.deepEqual(
		resolveOrderedPrintColumns(CUTTING_COLUMNS, loadPrintColumnOrder("u-filter", filterStorage)).map((c) => c.key),
		CUTTING_COLUMNS.map((c) => c.key),
	)

	// Direct mergePrintColumnOrder sanitizes duplicates and mandatory keys.
	assert.deepEqual(
		mergePrintColumnOrder(["ppo", "status", "dispatch", "cut", "status"], ["cut", "lot", "status"]),
		["cut", "status", "dispatch"],
	)

	// Corrupted storage falls back cleanly for loadPrintColumnOrder too.
	const brokenStorage = memoryStorage({ [printColumnStorageKey("u2")]: "{bad" })
	assert.deepEqual(loadPrintColumnOrder("u2", brokenStorage), [])
})

test("buildDashboardPrintHtml renders header, body rows, and total row in custom reordered column sequence", () => {
	const rows = [
		{
			ppo: "PPO-100",
			lot: "LOT-100",
			item: "Boys Vest",
			status: "In cutting",
			ppo_qty: 1000,
			qty: 800,
			delivery: "2026-12-30",
			cut: 400,
			stitch: 200,
			ta_status: "On Time",
		},
		{
			ppo: "PPO-101",
			lot: "LOT-101",
			item: "Mens Brief",
			status: "In sewing",
			ppo_qty: 500,
			qty: 500,
			delivery: "2027-01-05",
			cut: 500,
			stitch: 300,
			ta_status: "Delayed",
		},
	]

	// Pass selectedKeys in custom order (and intentionally scramble/omit mandatory keys to verify pinning).
	const html = buildDashboardPrintHtml({
		rows,
		columns: DEFAULT_COLUMNS,
		selectedKeys: ["ta_status", "cut", "item", "delivery", "ppo_qty", "status"],
		ppos: { "PPO-100": { pieces: 1000 }, "PPO-101": { pieces: 500 } },
		printedAt: new Date(2026, 11, 24, 18, 5),
	})

	const expectedOrder = ["ppo", "lot", "item", "ta_status", "cut", "delivery", "ppo_qty", "status"]
	const extractCols = (fragment) => [...fragment.matchAll(/data-print-col="([^"]+)"/g)].map((m) => m[1])

	const theadMatch = html.match(/<thead><tr>([\s\S]*?)<\/tr><\/thead>/)
	assert.ok(theadMatch)
	assert.deepEqual(extractCols(theadMatch[1]), expectedOrder)

	const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/)
	assert.ok(tbodyMatch)
	const trMatches = [...tbodyMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
	assert.equal(trMatches.length, 3) // 2 data rows + 1 total row

	// Both data rows and the total row follow the exact same custom column order.
	assert.deepEqual(extractCols(trMatches[0][1]), expectedOrder)
	assert.deepEqual(extractCols(trMatches[1][1]), expectedOrder)
	assert.deepEqual(extractCols(trMatches[2][1]), expectedOrder)

	// Verify total row values line up under their reordered columns (PPO=Total, Cut=900, PPO/Lot Qty=1,500 / 1,300).
	assert.match(trMatches[2][0], /class="is-total" data-print-total/)
	assert.match(trMatches[2][1], /data-print-col="ppo"><span class="pd-print__line">Total<\/span>/)
	assert.match(trMatches[2][1], /data-print-col="cut"><span class="pd-print__line">900<\/span>/)
	assert.match(trMatches[2][1], /data-print-col="ppo_qty"><span class="pd-print__line">1,500 \/ 1,300<\/span>/)
	// T&A Status cells allow wrapping (no is-nowrap class) in final HTML.
	assert.match(trMatches[0][1], /<td data-print-col="ta_status">/)
	assert.doesNotMatch(trMatches[0][1], /class="[^"]*is-nowrap[^"]*" data-print-col="ta_status"/)
})

test("DashboardPrintDialog wires fixed mandatory columns, drag-and-drop, and reset order without arrow buttons", () => {
	const dialogSource = readFileSync(
		new URL("../src/departments/planning/dashboard/DashboardPrintDialog.vue", import.meta.url),
		"utf8",
	)
	// Fixed mandatory rows are non-draggable and disabled.
	assert.match(dialogSource, /data-print-mandatory/)
	assert.match(dialogSource, /draggable="false"/)
	assert.match(dialogSource, /pi-lock/)

	// Optional rows support HTML5 drag-and-drop only (no move up/down arrow buttons).
	assert.match(dialogSource, /data-print-optional/)
	assert.match(dialogSource, /draggable="true"/)
	assert.match(dialogSource, /@dragstart="onDragStart/)
	assert.match(dialogSource, /@dragover="onDragOver/)
	assert.match(dialogSource, /@drop="onDrop/)
	assert.match(dialogSource, /@dragend="onDragEnd/)
	assert.doesNotMatch(dialogSource, /data-print-move-up|data-print-move-down|pi-arrow-up|pi-arrow-down/)

	// Reset order action exists and persists ordered columns on Print.
	assert.match(dialogSource, /data-print-reset-order/)
	assert.match(dialogSource, /:disabled="isDefaultOrder"/)
	assert.match(dialogSource, /savePrintColumnPreferences\(props\.userId, props\.columns, normalized, undefined, orderedOptionalKeys\)/)
})
