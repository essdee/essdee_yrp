import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { buildWorkEntryReportPrintHtml } from "../src/departments/work-entry/workEntryReportPrint.js"
import {
	REPORT_KEYS,
	buildWorkEntryReportRequest,
	computeWorkEntryReportMetrics,
	defaultSummaryWeekRange,
	defaultWorkEntryReportFilters,
	extractWorkEntryReportDays,
	extractWorkEntryReportSummaryRows,
	formatCuttingQtyLabel,
	formatWorkEntryReportEmployeeOption,
	lastPayWeekEnd,
	normalizeSingleEmployeeId,
	restoreWorkEntryReportFormState,
	validateWorkEntryReportFilters,
	workEntryReportColumns,
	workEntryReportKeys,
} from "../src/departments/work-entry/workEntryReportState.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WORK_ENTRY_DIR = path.resolve(__dirname, "../src/departments/work-entry")

test("workEntryReportKeys returns scoped daily and range web report keys", () => {
	assert.deepEqual(workEntryReportKeys("cutting"), REPORT_KEYS.cutting)
	assert.deepEqual(workEntryReportKeys("finishing"), REPORT_KEYS.finishing)
})

test("workEntryReportColumns omits Total Qty for finishing (6 cols) and keeps Total Qty (Pcs/Dozen) for cutting (5 cols)", () => {
	const finishingLabels = workEntryReportColumns("finishing").map((col) => col.label)
	assert.deepEqual(finishingLabels, [
		"Emp ID",
		"Name",
		"Operation",
		"Advance",
		"Salary Amount",
		"Total Salary",
	])

	const cuttingLabels = workEntryReportColumns("cutting").map((col) => col.label)
	assert.deepEqual(cuttingLabels, [
		"Emp ID",
		"Name",
		"Operation",
		"Total Qty",
		"Total Salary",
	])
})

test("defaultWorkEntryReportFilters defaults Date to today and Summary range to Payroll Process Friday–Thursday week", () => {
	assert.equal(lastPayWeekEnd("2026-12-26"), "2026-12-24")
	assert.deepEqual(defaultSummaryWeekRange("2026-12-26"), {
		fromDate: "2026-12-18",
		toDate: "2026-12-24",
	})
	assert.deepEqual(defaultSummaryWeekRange("2026-12-24"), {
		fromDate: "2026-12-18",
		toDate: "2026-12-24",
	})

	const defaults = defaultWorkEntryReportFilters("2026-12-26")
	assert.deepEqual(defaults, {
		summary: false,
		date: "2026-12-26",
		fromDate: "2026-12-18",
		toDate: "2026-12-24",
		employee: "",
	})
})

test("normalizeSingleEmployeeId and formatWorkEntryReportEmployeeOption handle single employee cleanly", () => {
	assert.equal(normalizeSingleEmployeeId("  SD0200112  "), "SD0200112")
	assert.equal(normalizeSingleEmployeeId({ name: "SD0201891" }), "SD0201891")
	assert.equal(normalizeSingleEmployeeId(["SD0200116", "SD0200112"]), "SD0200116")
	assert.equal(normalizeSingleEmployeeId(""), "")

	const opt = formatWorkEntryReportEmployeeOption({
		name: "SD0200112",
		employee_name: "PANDIYAN",
		designation: "CUTTER",
	})
	assert.equal(opt.name, "SD0200112")
	assert.equal(opt.label, "PANDIYAN (SD0200112)")
	assert.equal(opt.hideName, true)
})

test("validateWorkEntryReportFilters and buildWorkEntryReportRequest handle single date and summary mode", () => {
	assert.equal(validateWorkEntryReportFilters(false, { date: "" }), "Date is required.")
	assert.equal(validateWorkEntryReportFilters(false, { date: "2026-12-26" }), "")
	assert.equal(
		validateWorkEntryReportFilters(true, { fromDate: "2026-12-25", toDate: "2026-12-20" }),
		"From Date cannot be after To Date.",
	)
	assert.equal(
		validateWorkEntryReportFilters(true, { fromDate: "2026-12-18", toDate: "2026-12-24" }),
		"",
	)

	assert.deepEqual(
		buildWorkEntryReportRequest(false, { date: "2026-12-21", employee: "SD0200112" }),
		{ date: "2026-12-21", employee: "SD0200112" },
	)
	assert.deepEqual(
		buildWorkEntryReportRequest(true, {
			fromDate: "2026-12-18",
			toDate: "2026-12-24",
			employee: "SD0201891",
		}),
		{ from_date: "2026-12-18", to_date: "2026-12-24", employee: "SD0201891" },
	)

	const restored = restoreWorkEntryReportFormState(
		{ from_date: "2026-12-18", to_date: "2026-12-24", employee: "SD0201891" },
		true,
		"2026-12-26",
	)
	assert.equal(restored.summary, true)
	assert.equal(restored.filters.fromDate, "2026-12-18")
	assert.equal(restored.filters.toDate, "2026-12-24")
	assert.equal(restored.filters.employee, "SD0201891")
})

test("formatCuttingQtyLabel, extractWorkEntryReportDays, extractWorkEntryReportSummaryRows, and computeWorkEntryReportMetrics aggregate multi-day ranges", () => {
	assert.equal(formatCuttingQtyLabel(100, 10), "100 Pcs · 10 Dozen")
	assert.equal(formatCuttingQtyLabel(180, 0), "180 Pcs")
	assert.equal(formatCuttingQtyLabel(0, 6.25), "6.25 Dozen")
	assert.equal(formatCuttingQtyLabel(0, 0), "0")

	// Multi-day Finishing range (Fri-Thu): cumulative summary per employee across 3 days
	const finEnvelope = {
		days: [
			{
				date: "2026-12-23",
				rows: [
					{
						employee: "SD0201845",
						employee_name: "RUPAN DAS",
						operation: "Packing",
						advance: 0,
						total_qty: 100,
						salary_amount: 300,
						total_value: 300,
						work_entries: ["WE-0003"],
					},
				],
			},
			{
				date: "2026-12-19",
				rows: [
					{
						employee: "SD0201845",
						employee_name: "RUPAN DAS",
						operation: "Ironing",
						advance: 50,
						total_qty: 200,
						salary_amount: 400,
						total_value: 350,
						work_entries: ["WE-0002"],
					},
					{
						employee: "SD0201891",
						employee_name: "UMAVATHI",
						operation: "Ironing",
						advance: 100,
						total_qty: 250,
						salary_amount: 500,
						total_value: 400,
						work_entries: ["WE-0001"],
					},
				],
			},
		],
	}

	const finDays = extractWorkEntryReportDays(finEnvelope, "finishing")
	const finSummary = extractWorkEntryReportSummaryRows(finEnvelope, "finishing")
	assert.equal(finSummary.length, 2)
	assert.equal(finSummary[0].employee, "SD0201845")
	assert.equal(finSummary[0].day_count, 2)
	assert.equal(finSummary[0].operation, "Packing, Ironing")
	assert.equal(finSummary[0].advance, 50)
	assert.equal(finSummary[0].salary_amount, 700)
	assert.equal(finSummary[0].total_value, 650)

	const finMetrics = computeWorkEntryReportMetrics(finDays, "finishing", finSummary)
	assert.equal(finMetrics.salaryAmount, 1200)
	assert.equal(finMetrics.totalAdvance, 150)
	assert.equal(finMetrics.totalSalary, 1050)

	// Multi-day Cutting range with Pcs + Dozen quantities & combined Total Salary
	const cutEnvelope = {
		days: [
			{
				date: "2026-12-21",
				rows: [
					{
						employee: "SD0200112",
						employee_name: "PANDIYAN",
						operation: "Cutting",
						total_qty: 220,
						pcs_qty: 100,
						dozen_qty: 10,
						qty_by_uom: "100 Pcs · 10 Dozen",
						pcs_salary: 300,
						dozen_salary: 240,
						salary_amount: 540,
						total_value: 540,
						work_entries: ["WE-C2"],
					},
				],
			},
			{
				date: "2026-12-19",
				rows: [
					{
						employee: "SD0200112",
						employee_name: "PANDIYAN",
						operation: "Cutting",
						total_qty: 140,
						pcs_qty: 80,
						dozen_qty: 5,
						qty_by_uom: "80 Pcs · 5 Dozen",
						pcs_salary: 240,
						dozen_salary: 120,
						salary_amount: 360,
						total_value: 360,
						work_entries: ["WE-C1"],
					},
				],
			},
		],
	}
	const cutDays = extractWorkEntryReportDays(cutEnvelope, "cutting")
	const cutSummary = extractWorkEntryReportSummaryRows(cutEnvelope, "cutting")
	assert.equal(cutSummary.length, 1)
	assert.equal(cutSummary[0].pcs_qty, 180)
	assert.equal(cutSummary[0].dozen_qty, 15)
	assert.equal(cutSummary[0].qty_by_uom, "180 Pcs · 15 Dozen")
	assert.equal(cutSummary[0].total_value, 900)

	const cutMetrics = computeWorkEntryReportMetrics(cutDays, "cutting", cutSummary)
	assert.equal(cutMetrics.qtyByUom, "180 Pcs · 15 Dozen")
	assert.equal(cutMetrics.pcsSalary, 540)
	assert.equal(cutMetrics.dozenSalary, 360)
	assert.equal(cutMetrics.totalSalary, 900)
})

test("WorkEntryReport.vue removes Total Qty from Finishing header & table, displays Cutting Pcs/Dozen Total Qty, and renders cumulative summary section", () => {
	const vueSource = fs.readFileSync(path.join(WORK_ENTRY_DIR, "WorkEntryReport.vue"), "utf8")
	assert.match(vueSource, /data-testid="we-report-summary-check"/)
	assert.match(vueSource, /<span>Summary<\/span>/)
	assert.match(vueSource, /<span>Salary Amount<\/span>/)
	assert.match(vueSource, /<span>Total Advance<\/span>/)
	assert.match(vueSource, /<span>Total Salary<\/span>/)
	assert.match(vueSource, /<th v-if="!isFinishing" scope="col" class="erp-number report-align-right">Total Qty<\/th>/)
	assert.match(vueSource, /v-for="section in displaySections"/)
	assert.doesNotMatch(vueSource, /<tfoot/)
	assert.match(vueSource, /printWorkEntryReport/)
	assert.match(vueSource, /:print-handler="printFormattedReport"/)
})

test("buildWorkEntryReportPrintHtml formats Essdee Work Entry printouts with Finishing (6 cols) and Cutting (5 cols) and bold larger numbers", () => {
	const finishingHtml = buildWorkEntryReportPrintHtml({
		scope: "finishing",
		title: "Finishing Work Entry Report",
		subtitle: "Date: 29-12-2026 · All employees",
		printedOn: "29-12-2026",
		metrics: { salaryAmount: 1200, totalAdvance: 150, totalSalary: 1050 },
		sections: [
			{
				heading: "29-12-2026",
				rows: [
					{
						employee: "SD0201845",
						employee_name: "RUPAN DAS",
						operation: "Ironing",
						advance: 50,
						salary_amount: 700,
						total_value: 650,
					},
					{
						employee: "SD0201891",
						employee_name: "UMAVATHI",
						operation: "Packing",
						advance: 100,
						salary_amount: 500,
						total_value: 400,
					},
				],
			},
		],
	})
	assert.match(finishingHtml, /Essdee Work Entry/)
	assert.match(finishingHtml, /Finishing Work Entry Report/)
	assert.match(finishingHtml, /<th>Emp ID<\/th><th>Name<\/th><th>Operation<\/th><th class="we-p-num">Advance<\/th><th class="we-p-num">Salary Amount<\/th><th class="we-p-num">Total Salary<\/th>/)
	assert.doesNotMatch(finishingHtml, /<th>Total Qty<\/th>/)
	assert.match(finishingHtml, /₹50\.00/)
	assert.match(finishingHtml, /₹700\.00/)
	assert.match(finishingHtml, /₹650\.00/)
	assert.match(finishingHtml, /₹1,050\.00/)
	assert.doesNotMatch(finishingHtml, /<tfoot/)
	assert.doesNotMatch(finishingHtml, /Total \(2\)/)
	assert.match(finishingHtml, /\.we-p-amt\s*\{[\s\S]*font-size:\s*14\.5px;[\s\S]*font-weight:\s*700;/)
	assert.match(finishingHtml, /\.we-p-amt--total\s*\{[\s\S]*font-size:\s*15\.5px;[\s\S]*font-weight:\s*800;/)

	const cuttingHtml = buildWorkEntryReportPrintHtml({
		scope: "cutting",
		title: "Cutting Work Entry Report",
		subtitle: "Summary: 18-12-2026 to 24-12-2026 · All employees",
		printedOn: "29-12-2026",
		metrics: { qtyByUom: "180 Pcs · 15 Dozen", totalSalary: 900 },
		sections: [
			{
				heading: "18-12-2026 to 24-12-2026",
				rows: [
					{
						employee: "SD0200112",
						employee_name: "PANDIYAN",
						operation: "Cutting",
						pcs_qty: 180,
						dozen_qty: 15,
						qty_by_uom: "180 Pcs · 15 Dozen",
						total_value: 900,
					},
				],
			},
		],
	})
	assert.match(cuttingHtml, /Essdee Work Entry/)
	assert.match(cuttingHtml, /Cutting Work Entry Report/)
	assert.match(cuttingHtml, /<th>Emp ID<\/th><th>Name<\/th><th>Operation<\/th><th class="we-p-num">Total Qty<\/th><th class="we-p-num">Total Salary<\/th>/)
	assert.doesNotMatch(cuttingHtml, /Advance/)
	assert.doesNotMatch(cuttingHtml, /Salary Amount/)
	assert.match(cuttingHtml, /180 Pcs · 15 Dozen/)
	assert.match(cuttingHtml, /₹900\.00/)
	assert.doesNotMatch(cuttingHtml, /<tfoot/)
})
