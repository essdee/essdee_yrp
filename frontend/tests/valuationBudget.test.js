import assert from "node:assert/strict"
import test from "node:test"

import {
	BUDGET_BAR_MARK,
	budgetBarGeometry,
	budgetBarScale,
	budgetSheetMeta,
	budgetTableData,
	formatBudgetDiff,
	hasBudgetActuals,
} from "../src/departments/merch/lot/valuation/valuationBudget.js"

const sampleActuals = {
	available: true,
	is_packing: true,
	stage: "Packing",
	qty: 12655,
	raw_qty: 12655,
	uom: "Pieces",
	piece_basis: "",
	piece_reason: "",
	ledger_value: 737931.94,
	lines: [
		{
			key: "cloth",
			label: "Cloth",
			total: 377129.65,
			subnote: "Entered via Stock Reconciliation — yarn / knitting / dyeing split is not available.",
			items: [{ name: "Stock Reconciliation — 40s Combed", note: "Yarn / knitting / dyeing split not available", total: 377129.65 }],
		},
		{
			key: "cmt",
			label: "CMT",
			total: 251528.0,
			subnote: "",
			items: [{ name: "Cutting", note: "Process cost", total: 251528.0 }],
		},
		{
			key: "trims",
			label: "Trims",
			total: 12030.97,
			subnote: "",
			items: [{ name: "Elastic", note: "via Stitching", total: 12030.97 }],
		},
		{
			key: "packing_materials",
			label: "Packing materials",
			total: 70000.0,
			subnote: "",
			items: [{ name: "Poly Bag", note: "via Packing", total: 70000.0 }],
		},
		{
			key: "not_assigned",
			label: "Not assigned",
			total: 27243.32,
			subnote: "",
			items: [{ name: "Lineage missing — Panel", note: "via Stock Entry", total: 27243.32 }],
		},
	],
}

const sampleBudgetWithPrint = {
	sheet: {
		name: "4rm8oi6gji",
		lot_costing_type: "Cutting Qty",
		creation: "2026-10-27 11:22:33.000000",
		total_qty: 12492,
		total_cloth_value: 449845.0,
		total_cmt: 12.5,
		trims_total: 9.5,
		packing_materials_total: 7.64,
	},
	lines: {
		cloth: 449845.0 / 12492,
		cmt: 22.0,
		trims: 0.0,
		packing_materials: 7.64,
		total: 449845.0 / 12492 + 22.0 + 7.64,
		base_cmt: 12.5,
		print_in_trims: 9.5,
		print_rows: [
			{ name: "Print Front", cost: 6.0 },
			{ name: "Print Back", cost: 3.5 },
		],
		trims_total: 9.5,
		packing_materials_total: 7.64,
	},
}

test("hasBudgetActuals requires split trims + packing_materials lines and rejects legacy accessories-only payload", () => {
	assert.equal(hasBudgetActuals(null), false)
	assert.equal(hasBudgetActuals({ root_is_packing: true, summary: {} }), false)
	assert.equal(hasBudgetActuals({ root_is_packing: false, budget_actuals: { available: false } }), false)
	// Legacy saved result with combined "accessories" key must return false so UI shows Click Recalculate
	assert.equal(
		hasBudgetActuals({
			root_is_packing: true,
			budget_actuals: {
				available: true,
				lines: [
					{ key: "cloth", total: 100 },
					{ key: "cmt", total: 50 },
					{ key: "accessories", total: 20 },
					{ key: "not_assigned", total: 0 },
				],
			},
		}),
		false
	)
	assert.equal(hasBudgetActuals({ root_is_packing: true, budget_actuals: sampleActuals }), true)
})

test("budgetSheetMeta formats creation date as DD-MM-YYYY", () => {
	assert.equal(budgetSheetMeta(null), null)
	assert.deepEqual(budgetSheetMeta(sampleBudgetWithPrint), {
		name: "4rm8oi6gji",
		type: "Cutting Qty",
		cutQty: 12492,
		date: "27-10-2026",
	})
})

test("print rows moved from trims to CMT appear in CMT and Trims budget basis text", () => {
	const data = budgetTableData(sampleActuals, sampleBudgetWithPrint)
	const cmt = data.rows.find((row) => row.key === "cmt")
	const trims = data.rows.find((row) => row.key === "trims")
	const pack = data.rows.find((row) => row.key === "packing_materials")

	assert.match(cmt.budgetBasis, /CMT ₹12\.50 \+ printing ₹9\.50 \(Print Front, Print Back, entered under trims\) = ₹22\.00\/pc/)
	assert.match(trims.budgetBasis, /trims ₹9\.50 − printing ₹9\.50 moved to CMT = ₹0\.00\/pc/)
	assert.match(pack.budgetBasis, /Budget: ₹7\.64\/pc/)
})

test("under-budget line within Not assigned per piece says 'not clear' in neutral tone while Total is unaffected", () => {
	const data = budgetTableData(sampleActuals, sampleBudgetWithPrint)
	// F0826-34: Not assigned = 27243.32 / 12655 = 2.1528/pc
	// Cloth diff = 29.80 - 36.01 = -6.21 (|diff| > 2.15 => clearly saved)
	const cloth = data.rows.find((row) => row.key === "cloth")
	assert.equal(cloth.diffDisplay.word, "saved")
	assert.equal(cloth.diffDisplay.tone, "saved")

	// CMT diff = 19.88 - 22.00 = -2.12 (|diff| <= 2.15 => not clear!)
	const cmt = data.rows.find((row) => row.key === "cmt")
	assert.equal(cmt.diffDisplay.word, "not clear")
	assert.equal(cmt.diffDisplay.tone, "neutral")

	// Trims actual = 0.95 vs 0.00 => over
	const trims = data.rows.find((row) => row.key === "trims")
	assert.equal(trims.diffDisplay.word, "over")
	assert.equal(trims.diffDisplay.tone, "over")

	// Packing materials actual = 5.53 vs 7.64 => -2.11 (|diff| <= 2.15 => not clear!)
	const pack = data.rows.find((row) => row.key === "packing_materials")
	assert.equal(pack.diffDisplay.word, "not clear")
	assert.equal(pack.diffDisplay.tone, "neutral")

	// Not assigned itself has no over/saved/not clear label
	const notAssigned = data.rows.find((row) => row.key === "not_assigned")
	assert.deepEqual(notAssigned.diffDisplay, { text: "—", pct: "", word: "", tone: "neutral" })

	// Total row is unaffected by the not-clear rule
	assert.equal(data.total.diffDisplay.word, "saved")
	assert.equal(data.total.diffDisplay.tone, "saved")
	assert.match(data.notAssignedNote, /^₹2\.15 per piece could not be traced to a cost line, so Cloth, CMT, Trims or Packing materials/)
})

test("F0826-20 scenario: Cloth, Trims, and Packing materials under Not assigned (22.28) show 'not clear', CMT and Total stay 'over'", () => {
	const actuals20 = {
		available: true,
		is_packing: true,
		stage: "Packing",
		qty: 5180,
		ledger_value: 206469.96,
		lines: [
			{ key: "cloth", label: "Cloth", total: 0, items: [] },
			{ key: "cmt", label: "CMT", total: 51770.79, items: [] },
			{ key: "trims", label: "Trims", total: 24263.31, items: [] },
			{ key: "packing_materials", label: "Packing materials", total: 15000.0, items: [] },
			{ key: "not_assigned", label: "Not assigned", total: 115435.86, items: [] },
		],
	}
	const budget20 = {
		sheet: { name: "8q738bha0u", total_qty: 13642, total_cloth_value: 243900, total_cmt: 9, trims_total: 6.55, packing_materials_total: 4.6 },
		lines: { cloth: 243900 / 13642, cmt: 9, trims: 6.55, packing_materials: 4.6, total: 243900 / 13642 + 9 + 11.15 },
	}
	const data = budgetTableData(actuals20, budget20)
	assert.equal(data.rows.find((r) => r.key === "cloth").diffDisplay.word, "not clear")
	assert.equal(data.rows.find((r) => r.key === "cloth").diffDisplay.tone, "neutral")
	assert.equal(data.rows.find((r) => r.key === "trims").diffDisplay.word, "not clear")
	assert.equal(data.rows.find((r) => r.key === "packing_materials").diffDisplay.word, "not clear")
	assert.equal(data.rows.find((r) => r.key === "cmt").diffDisplay.word, "over")
	assert.equal(data.total.diffDisplay.word, "over")
	assert.match(data.notAssignedNote, /₹22\.28 per piece could not be traced/)
})

test("pre-packing stage uses 'left' when under budget on Trims & Packing materials (not 'saved'), still applies 'not clear', and handles missing piece count", () => {
	const preActuals = {
		available: true,
		is_packing: false,
		stage: "Cutting",
		qty: 9900,
		raw_qty: 29700,
		piece_basis: "9,900 finished pcs (29,700 panels ÷ 3 panels/pc)",
		piece_reason: "",
		ledger_value: 200000,
		lines: [
			{ key: "cloth", label: "Cloth", total: 170000, items: [] },
			{ key: "cmt", label: "CMT", total: 20000, items: [] },
			{ key: "trims", label: "Trims", total: 0, items: [] },
			{ key: "packing_materials", label: "Packing materials", total: 0, items: [] },
			{ key: "not_assigned", label: "Not assigned", total: 10000, items: [] },
		],
	}
	const preBudget = {
		sheet: { name: "s1", total_qty: 10000, total_cloth_value: 180000, total_cmt: 15, trims_total: 5, packing_materials_total: 5 },
		lines: { cloth: 18, cmt: 15, trims: 5, packing_materials: 5, total: 43 },
	}
	const data = budgetTableData(preActuals, preBudget)
	assert.equal(data.isPacking, false)
	assert.equal(data.stage, "Cutting")
	// Not assigned/pc = 1.01; Cloth actual = 17.17 vs 18.00 => -0.83 <= 1.01 => not clear
	assert.equal(data.rows.find((r) => r.key === "cloth").diffDisplay.word, "not clear")
	// CMT, Trims, Packing materials all under by > 1.01 => 'left' (NOT 'saved')
	assert.equal(data.rows.find((r) => r.key === "cmt").diffDisplay.word, "left")
	assert.equal(data.rows.find((r) => r.key === "cmt").diffDisplay.tone, "left")
	assert.equal(data.rows.find((r) => r.key === "trims").diffDisplay.word, "left")
	assert.equal(data.rows.find((r) => r.key === "packing_materials").diffDisplay.word, "left")
	// Total actual = 20.20 vs 43.00 => 'left' (Total unaffected by not-clear)
	assert.equal(data.total.diffDisplay.word, "left")

	// Unknown piece count: lot totals shown, per-piece actual & diff are "—"
	const noQtyActuals = { ...preActuals, qty: null, piece_basis: "", piece_reason: "Dyeing receipts are in Kg." }
	const noQtyData = budgetTableData(noQtyActuals, preBudget)
	for (const row of noQtyData.rows) {
		assert.equal(row.actualPerPc, null)
		assert.equal(row.diffDisplay.text, "—")
		assert.equal(row.diffDisplay.word, "")
	}
	assert.equal(noQtyData.total.actualPerPc, null)
	assert.equal(noQtyData.total.actualTotal, 200000)
	assert.equal(noQtyData.total.budgetPerPc, 43)
})

test("budgetTableData omits Not assigned and footnote when zero", () => {
	const cleanActuals = {
		...sampleActuals,
		ledger_value: 710688.62,
		lines: sampleActuals.lines.map((line) => (line.key === "not_assigned" ? { ...line, total: 0, items: [] } : line)),
	}
	const data = budgetTableData(cleanActuals, sampleBudgetWithPrint)
	assert.deepEqual(data.rows.map((row) => row.key), ["cloth", "cmt", "trims", "packing_materials"])
	assert.equal(data.notAssignedNote, "")
})

test("budgetTableData still returns all actual lines when budget is not fixed", () => {
	const data = budgetTableData(sampleActuals, null)
	assert.equal(data.rows.length, 5)
	for (const row of data.rows) {
		assert.equal(row.budgetPerPc, null)
		assert.equal(row.diffDisplay.text, "—")
		assert.equal(row.diffDisplay.word, "")
		assert.ok(row.actualPerPc > 0)
	}
	assert.equal(data.total.budgetPerPc, null)
	assert.equal(data.total.diffDisplay.text, "—")
	assert.equal(data.total.actualTotal, 737931.94)
})

test("budgetTableData handles zero cut qty on sheet without NaN or Infinity", () => {
	const zeroQtyBudget = {
		sheet: { ...sampleBudgetWithPrint.sheet, total_qty: 0 },
		lines: { ...sampleBudgetWithPrint.lines, cloth: null, total: null },
	}
	const data = budgetTableData(sampleActuals, zeroQtyBudget)
	assert.equal(data.rows.find((row) => row.key === "cloth").budgetPerPc, null)
	assert.equal(data.total.budgetPerPc, null)
})

test("formatBudgetDiff handles even, over, saved, left, not clear, and Not assigned", () => {
	assert.deepEqual(formatBudgetDiff({ budgetPerPc: 10, diff: 0.001, diffPct: 0.01, isNotAssigned: false }), {
		text: "₹0.00",
		pct: "(0.0%)",
		word: "",
		tone: "neutral",
	})
	assert.deepEqual(formatBudgetDiff({ budgetPerPc: 20, diff: -2.5, diffPct: -12.5, isNotAssigned: false }, { isPacking: true, notAssignedPerPc: 0 }), {
		text: "−₹2.50",
		pct: "(−12.5%)",
		word: "saved",
		tone: "saved",
	})
	assert.deepEqual(formatBudgetDiff({ budgetPerPc: 20, diff: -2.5, diffPct: -12.5, isNotAssigned: false }, { isPacking: false, notAssignedPerPc: 0 }), {
		text: "−₹2.50",
		pct: "(−12.5%)",
		word: "left",
		tone: "left",
	})
	assert.deepEqual(formatBudgetDiff({ budgetPerPc: 20, diff: -2.5, diffPct: -12.5, isNotAssigned: false, isTotal: false }, { isPacking: true, notAssignedPerPc: 3.0 }), {
		text: "−₹2.50",
		pct: "(−12.5%)",
		word: "not clear",
		tone: "neutral",
	})
	assert.deepEqual(formatBudgetDiff({ budgetPerPc: 20, diff: -2.5, diffPct: -12.5, isNotAssigned: false, isTotal: true }, { isPacking: true, notAssignedPerPc: 3.0 }), {
		text: "−₹2.50",
		pct: "(−12.5%)",
		word: "saved",
		tone: "saved",
	})
	assert.deepEqual(formatBudgetDiff({ budgetPerPc: 10, diff: 5, diffPct: 50, isNotAssigned: true }), {
		text: "—",
		pct: "",
		word: "",
		tone: "neutral",
	})
})

test("budgetBarGeometry handles under, over, far over, zero, negative, and no budget without overflowing", () => {
	const scale = { overCap: 0.3, maxActual: 100, mark: BUDGET_BAR_MARK }

	// Under budget (saved & left)
	const underSaved = budgetBarGeometry(
		{ budgetPerPc: 50, actualPerPc: 40, isNotAssigned: false, diffDisplay: { tone: "saved", word: "saved" } },
		scale
	)
	assert.equal(underSaved.hasMarker, true)
	assert.equal(underSaved.markerPct, BUDGET_BAR_MARK)
	assert.equal(underSaved.overPct, 0)
	assert.equal(underSaved.baseTone, "saved")
	assert.ok(underSaved.basePct > 0 && underSaved.basePct < BUDGET_BAR_MARK)
	assert.match(underSaved.label, /80% of ₹50\.00 budget \(saved\)/)

	const underLeft = budgetBarGeometry(
		{ budgetPerPc: 50, actualPerPc: 25, isNotAssigned: false, diffDisplay: { tone: "left", word: "left" } },
		scale
	)
	assert.equal(underLeft.baseTone, "left")
	assert.equal(underLeft.overPct, 0)
	assert.match(underLeft.label, /50% of ₹50\.00 budget \(left\)/)

	// Over budget (within scale)
	const over = budgetBarGeometry(
		{ budgetPerPc: 100, actualPerPc: 115, isNotAssigned: false, diffDisplay: { tone: "over", word: "over" } },
		scale
	)
	assert.equal(over.hasMarker, true)
	assert.equal(over.basePct, BUDGET_BAR_MARK)
	assert.equal(over.baseTone, "base")
	assert.equal(over.overLeftPct, BUDGET_BAR_MARK)
	assert.ok(over.overPct > 0 && over.overLeftPct + over.overPct < 100)
	assert.equal(over.clamped, false)
	assert.match(over.label, /115% of ₹100\.00 budget.*over/)

	// Far over budget (must clamp at 100% and never overflow)
	const farOver = budgetBarGeometry(
		{ budgetPerPc: 10, actualPerPc: 150, isNotAssigned: false, diffDisplay: { tone: "over", word: "over" } },
		scale
	)
	assert.equal(farOver.hasMarker, true)
	assert.equal(farOver.clamped, true)
	assert.equal(farOver.overLeftPct + farOver.overPct, 100)

	// Zero actual with positive budget
	const zeroActual = budgetBarGeometry(
		{ budgetPerPc: 20, actualPerPc: 0, isNotAssigned: false, diffDisplay: { tone: "left", word: "left" } },
		scale
	)
	assert.equal(zeroActual.hasMarker, true)
	assert.equal(zeroActual.basePct, 0)
	assert.equal(zeroActual.overPct, 0)
	assert.match(zeroActual.label, /₹0\.00 per piece, 0% of ₹20\.00 budget/)

	// Zero budget with positive actual
	const zeroBudget = budgetBarGeometry(
		{ budgetPerPc: 0, actualPerPc: 12, isNotAssigned: false, diffDisplay: { tone: "over", word: "over" } },
		scale
	)
	assert.equal(zeroBudget.hasMarker, true)
	assert.equal(zeroBudget.markerPct, 0)
	assert.equal(zeroBudget.overLeftPct, 0)
	assert.ok(zeroBudget.overPct > 0 && zeroBudget.overPct <= 100)

	// Negative actual with positive budget
	const negActual = budgetBarGeometry(
		{ budgetPerPc: 30, actualPerPc: -4.5, isNotAssigned: false, diffDisplay: { tone: "saved", word: "saved" } },
		scale
	)
	assert.equal(negActual.hasMarker, true)
	assert.equal(negActual.isNegative, true)
	assert.equal(negActual.basePct, 0)
	assert.equal(negActual.overPct, 0)
	assert.match(negActual.label, /Negative actual −₹4\.50/)

	// No budget ("Budget not fixed"): no marker, no red bar, never overflows
	const noBudget = budgetBarGeometry(
		{ budgetPerPc: null, actualPerPc: 40, isNotAssigned: false, diffDisplay: { tone: "neutral", word: "" } },
		scale
	)
	assert.equal(noBudget.hasMarker, false)
	assert.equal(noBudget.markerPct, null)
	assert.equal(noBudget.overPct, 0)
	assert.equal(noBudget.baseTone, "neutral")
	assert.equal(noBudget.basePct, 40)

	// Not assigned: no marker, no red bar, warn tone, clamps if actual > maxActual
	const notAssigned = budgetBarGeometry(
		{ budgetPerPc: null, actualPerPc: 250, isNotAssigned: true, diffDisplay: { tone: "neutral", word: "" } },
		scale
	)
	assert.equal(notAssigned.hasMarker, false)
	assert.equal(notAssigned.markerPct, null)
	assert.equal(notAssigned.overPct, 0)
	assert.equal(notAssigned.baseTone, "warn")
	assert.equal(notAssigned.basePct, 100)

	// Missing actual per piece (unknown piece count)
	const noActual = budgetBarGeometry(
		{ budgetPerPc: 20, actualPerPc: null, isNotAssigned: false, diffDisplay: { tone: "neutral", word: "" } },
		scale
	)
	assert.equal(noActual.hasMarker, true)
	assert.equal(noActual.basePct, 0)
	assert.equal(noActual.overPct, 0)
})

test("budgetBarScale sizes overCap from largest overrun and attaches bar geometry in budgetTableData", () => {
	const scale = budgetBarScale(
		[
			{ budgetPerPc: 50, actualPerPc: 75, isNotAssigned: false }, // +50% over
			{ budgetPerPc: null, actualPerPc: 20, isNotAssigned: true },
		],
		{ budgetPerPc: 100, actualPerPc: 110, isNotAssigned: false }
	)
	assert.ok(scale.overCap >= 0.5 * 1.15 - 1e-9)
	assert.equal(scale.maxActual, 110)

	const data = budgetTableData(sampleActuals, sampleBudgetWithPrint)
	for (const row of data.rows) {
		assert.ok(row.bar && typeof row.bar.label === "string" && row.bar.label.length > 0)
		assert.ok(row.bar.basePct >= 0 && row.bar.basePct <= 100)
		assert.ok(row.bar.overLeftPct + row.bar.overPct <= 100)
	}
	assert.ok(data.total.bar && data.total.bar.hasMarker)
})
