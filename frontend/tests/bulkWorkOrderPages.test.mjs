import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { CARD_CATALOGUE } from "../src/departments/cardCatalogue.js"
import { getWorkspacePaths } from "../src/departments/registry.js"
import { bulkPrintUrl, lotProblems, lotTotals, missingHeaderFields, newLotRows, plannedText, processCostState, rowInput, submitSummary, withStoredGarmentQuantities } from "../src/departments/bulk-work-order/bulkWorkOrder.js"
import { webDocumentRoute } from "../src/router/webDocumentRoutes.js"

const DEPARTMENTS = ["fabric-store", "cut-panel-store", "accessory-store", "sewing", "finishing", "merch", "planning"]
const BULK_DEPARTMENTS = ["merch", "merch-purchase"]
const router = readFileSync(new URL("../src/router/index.js", import.meta.url), "utf8")
const serverCardIds = JSON.parse(readFileSync(new URL("../../essdee_yrp/web_workspace_cards.json", import.meta.url), "utf8"))
const approve = [{ label: "Approve", actions: ["Send for Approval", "Approve"] }]

test("Bulk Work Orders open only from Merch and Merch & Purchase", () => {
	const path = "/merch/bulk-work-orders"
	assert.ok(router.includes(`bulkWorkOrderPages("${path}"`))
	for (const department of BULK_DEPARTMENTS) {
		const entry = CARD_CATALOGUE.find((card) => card.id === `${department}:bulk_work_orders`)
		assert.equal(entry?.card.to, path, department)
		assert.ok(getWorkspacePaths(entry.department).bulk_work_orders?.includes(path), department)
		assert.ok(serverCardIds.includes(`${department}:bulk_work_orders`), department)
	}
	for (const department of DEPARTMENTS.filter((key) => !BULK_DEPARTMENTS.includes(key))) {
		assert.ok(!router.includes(`/${department}/bulk-work-orders`), department)
		assert.ok(!CARD_CATALOGUE.some((card) => card.id === `${department}:bulk_work_orders`), department)
		assert.ok(!serverCardIds.includes(`${department}:bulk_work_orders`), department)
	}
})

test("a Bulk Work Order link opens the Merch editor", () => {
	assert.equal(webDocumentRoute("SD YRP Bulk Work Order", "YRP-BWO-1", "/web/merch"), "/merch/bulk-work-orders/YRP-BWO-1")
	assert.equal(webDocumentRoute("SD YRP Bulk Work Order", "YRP-BWO-1", "/web/merch-purchase/work-orders"), "/merch/bulk-work-orders/YRP-BWO-1")
})

test("process cost state follows the row's status and workflow", () => {
	assert.equal(processCostState({ process_cost_status: "Approved" }), "approved")
	assert.equal(processCostState({ process_cost_status: "Pending", process_cost_detail: { workflow_state: "Draft" } }), "draft")
	assert.equal(processCostState({ process_cost_status: "Pending", process_cost_detail: { workflow_state: "Approval Pending" } }), "pending")
	assert.equal(processCostState({}), "missing")
})

test("the submit pre-check lists every lot problem with its fix", () => {
	const problems = lotProblems([
		{ lot: "A" },
		{ lot: "B", calc_input: "{}", process_cost: "PC-1", process_cost_status: "Pending", process_cost_detail: { workflow_state: "Draft" }, process_cost_actions: approve },
		{ lot: "C", calc_input: "{}", process_cost: "PC-2", process_cost_status: "Pending", process_cost_detail: { workflow_state: "Approval Pending" } },
		{ lot: "D", calc_input: "{}", process_cost_status: "Approved" },
	])
	assert.deepEqual(problems.map((problem) => [problem.row.lot, problem.kind, problem.action]), [
		["A", "Not calculated", "calculate"],
		["A", "Cost missing", "create_cost"],
		["B", "Cost not sent", "approve"],
		["C", "Cost unapproved", ""],
	])
})

test("header, totals and row helpers", () => {
	assert.deepEqual(missingHeaderFields({ wo_date: "2026-12-03", supplier: "S-1" }), ["Process", "Source Stock Location", "Planned Start", "Planned End", "Expected Delivery"])
	const totals = lotTotals([{ calc_input: "{}", planned_quantity: 10 }, { calc_input: "{}", calc_kind: "Fabric", planned_quantity: 2.5 }, { planned_quantity: 99 }])
	assert.deepEqual(totals, { lots: 3, calculated: 2, planned: { pcs: 10, Kg: 2.5 } })
	assert.equal(plannedText(totals.planned), "10 pcs · 2.5 Kg")
	assert.deepEqual(rowInput({ name: "r1", lot: "L", item: "I", production_detail: "P", planned_quantity: 4 }), { name: "r1", lot: "L", item: "I", production_detail: "P", calc_input: null })
	assert.deepEqual(newLotRows([{ lot: "L", production_detail: "P1" }], "L", [{ item: "I", production_detail: "P1" }, { item: "I", production_detail: "P2" }]), [{ lot: "L", item: "I", production_detail: "P2", calc_input: null }])
	assert.match(submitSummary([{}, {}], false), /2 Work Orders .*\(draft\)/)
})

test("recalculate starts from the stored garment quantities", () => {
	const context = { matrix_rows: [{ values: { S: { source_row: "a", qty: 5 }, M: { source_row: "b", qty: 5 } } }], rows: [{ source_row: "a", qty: 5 }] }
	const next = withStoredGarmentQuantities(context, JSON.stringify({ rows: [{ source_row: "a", qty: 3 }] }))
	assert.equal(next.matrix_rows[0].values.S.qty, 3)
	assert.equal(next.matrix_rows[0].values.M.qty, 0)
	assert.equal(next.rows[0].qty, 3)
	assert.equal(context.rows[0].qty, 5)
})

test("prints open the bulk formats without letterhead or auto print", () => {
	const url = bulkPrintUrl("YRP-BWO-1", "challans")
	assert.match(url, /doctype=SD\+YRP\+Bulk\+Work\+Order/)
	assert.match(url, /format=Essdee\+Bulk\+WO\+Delivery\+Challans/)
	assert.match(url, /no_letterhead=1/)
	assert.match(url, /trigger_print=0/)
})
