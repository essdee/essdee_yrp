import assert from "node:assert/strict"
import test from "node:test"

import { formatPrintCell } from "../src/departments/planning/dashboard/dashboardPrint.js"
import { groupDashboardRows, taDelayText } from "../src/departments/planning/dashboard/dashboardRows.js"

test("the delay of the next pending T&A action reads in working days", () => {
	assert.equal(taDelayText({ ta_delay_days: 5 }), "5 working days late")
	assert.equal(taDelayText({ ta_delay_days: 1 }), "1 working day late")
	assert.equal(taDelayText({ ta_delay_days: 0 }), "On time")
	assert.equal(taDelayText({ ta_delay_days: null }), "")
	assert.equal(taDelayText({}), "")
})

test("a grouped PPO shows the delay of the lot that gives its T&A Status", () => {
	const lot = { ppo: "PPO-1", item: "A", status: "In sewing", status_rank: 5 }
	const [group] = groupDashboardRows([
		{ ...lot, lot: "L1", ta_status: "DISPATCH", ta_delay_days: 0 },
		{ ...lot, lot: "L2", status: "In cutting", status_rank: 1, ta_status: "SEWING", ta_delay_days: 7 },
	])
	assert.equal(group.ta_status, group.lots.find((row) => row.ta_delay_days === group.ta_delay_days).ta_status)
	const [onTime] = groupDashboardRows([{ ...lot, lot: "L1", ta_status: "DISPATCH", ta_delay_days: 0 }])
	assert.equal(onTime.ta_delay_days, 0)
})

test("print shows the PPO posting date and the T&A delay below the values", () => {
	const row = { ppo: "PPO-1", ta_status: "SEWING", ta_delay_days: 2 }
	assert.equal(formatPrintCell(row, "ppo", { ppos: { "PPO-1": { posting_date: "2026-12-05" } } }).sub, "05-12-2026")
	assert.equal(formatPrintCell(row, "ppo").sub, "")
	assert.equal(formatPrintCell(row, "ta_status").sub, "2 working days late")
})
