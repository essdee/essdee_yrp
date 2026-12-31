import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { Vue, findNodes, loadComponent, mountComponent } from "../../scripts/helpers/vue_renderer.mjs"
import {
	CUTTING_REPORTS,
	FINISHING_REPORTS,
	cuttingReportTabs,
	finishingReportTabs,
} from "../src/departments/departmentReports.js"

const filePath = (relative) => new URL(relative, import.meta.url).pathname
const source = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8")
const tick = async () => {
	await new Promise((done) => setImmediate(done))
	await Vue.nextTick()
}
const stub = (name) => (props, { slots }) => Vue.h(name, props, slots.default?.())

test("cuttingReportTabs exposes work-entry-report only when permitted without duplicating as a Desk report", () => {
	assert.ok(CUTTING_REPORTS.some((report) => report.value === "work-entry-report"))

	// Only report permitted for a Cutting User
	assert.deepEqual(cuttingReportTabs({ "work-entry-report": true }), [
		{ value: "work-entry-report", label: "Work Entry Report", icon: "pi pi-clipboard" },
	])

	// Hidden when omitted or false
	assert.deepEqual(cuttingReportTabs({}), [])
	assert.deepEqual(cuttingReportTabs({ "work-entry-report": false }), [])
	assert.deepEqual(
		cuttingReportTabs({ "work-entry-report": false, "daily-production": true }).map((tab) => tab.value),
		["daily-production"],
	)

	// Combined with other Cutting and Desk reports
	assert.deepEqual(
		cuttingReportTabs({ "daily-production": true, "work-entry-report": true, "grn-report": true }).map((tab) => tab.value),
		["daily-production", "work-entry-report", "grn-report"],
	)
})

test("finishingReportTabs exposes work-entry-report only when readable without duplicating as a Desk report", () => {
	assert.ok(FINISHING_REPORTS.some((report) => report.key === "work_entry_report" && report.value === "work-entry-report"))

	// Only report permitted for a Finishing User
	assert.deepEqual(finishingReportTabs({ work_entry_report: { can_read: true } }), [
		{ key: "work_entry_report", value: "work-entry-report", label: "Work Entry Report", icon: "pi pi-clipboard", props: {} },
	])

	// Hidden when omitted or can_read is false
	assert.deepEqual(finishingReportTabs({}), [])
	assert.deepEqual(finishingReportTabs({ work_entry_report: { can_read: false } }), [])
	assert.deepEqual(
		finishingReportTabs({ work_entry_report: { can_read: false }, packing_dpr: { can_read: true } }).map((tab) => tab.value),
		["packing-dpr"],
	)

	// Combined with other Finishing and Desk reports
	assert.deepEqual(
		finishingReportTabs({
			packing_dpr: { can_read: true },
			work_entry_report: { can_read: true },
			dc_report: { can_read: true },
		}).map((tab) => tab.value),
		["packing-dpr", "work-entry-report", "dc-report"],
	)
})

test("CuttingWorkEntryReport and FinishingWorkEntryReport wrap WorkEntryReport with department scopes", () => {
	assert.match(source("../src/departments/cutting/reports/CuttingWorkEntryReport.vue"), /from "\.\.\/\.\.\/work-entry\/WorkEntryReport\.vue"/)
	assert.match(source("../src/departments/finishing/reports/FinishingWorkEntryReport.vue"), /from "\.\.\/\.\.\/work-entry\/WorkEntryReport\.vue"/)

	const modules = {
		"../../work-entry/WorkEntryReport.vue": (props) => Vue.h("work-entry-report", props),
	}

	const cuttingComponent = loadComponent(filePath("../src/departments/cutting/reports/CuttingWorkEntryReport.vue"), modules)
	const cuttingRoot = mountComponent(cuttingComponent, {})
	try {
		const section = findNodes(cuttingRoot, (node) => node.type === "section")[0]
		assert.equal(section.props["data-cutting-report"], "work-entry-report")
		assert.equal(section.props["aria-label"], "Cutting Work Entry Report")
		const inner = findNodes(cuttingRoot, (node) => node.type === "work-entry-report")[0]
		assert.deepEqual(inner.props, { scope: "cutting", title: "Work Entry Report" })
	} finally {
		cuttingRoot.__vue_app__?.unmount()
	}

	const finishingComponent = loadComponent(filePath("../src/departments/finishing/reports/FinishingWorkEntryReport.vue"), modules)
	const finishingRoot = mountComponent(finishingComponent, {})
	try {
		const section = findNodes(finishingRoot, (node) => node.type === "section")[0]
		assert.equal(section.props["data-finishing-report"], "work-entry-report")
		assert.equal(section.props["aria-label"], "Finishing Work Entry Report")
		const inner = findNodes(finishingRoot, (node) => node.type === "work-entry-report")[0]
		assert.deepEqual(inner.props, { scope: "finishing", title: "Work Entry Report" })
	} finally {
		finishingRoot.__vue_app__?.unmount()
	}
})

test("CuttingReports wires work-entry-report to CuttingWorkEntryReport even when it is the sole permitted report", async () => {
	const deskStub = stub("desk-backed-report")
	const mountCuttingReports = async (permissions) => {
		const modules = {
			"primevue/message": stub("message"),
			"primevue/skeleton": stub("skeleton"),
			"../api/cuttingReports.js": { getCuttingReportPermissions: async () => permissions },
			"../components/DepartmentPage.vue": stub("department-page"),
			"../components/common/WorkspaceLoadError.vue": stub("workspace-load-error"),
			"../components/reports/DeskBackedReport.vue": deskStub,
			"../components/reports/ReportWorkspace.vue": (props) => Vue.h(
				"report-workspace",
				props,
				props.reports.map((tab) => Vue.h(tab.component, tab.props)),
			),
			"./cutting/simple/SimpleCutterSalaryReport.vue": stub("simple-cutter-salary"),
			"./cutting/simple/SimpleProcessPendingReport.vue": stub("simple-process-pending"),
			"./cutting/simple/SimpleStockBalanceReport.vue": stub("simple-stock-balance"),
			"./cutting/reports/CuttingDetailReport.vue": stub("cutting-detail"),
			"./cutting/reports/DailyCutSheetReport.vue": stub("daily-cut-sheet"),
			"./cutting/reports/DailyProductionReport.vue": stub("daily-production"),
			"./cutting/reports/MultiCCRReport.vue": stub("multi-ccr"),
			"../../work-entry/WorkEntryReport.vue": (props) => Vue.h("work-entry-report", props),
		}
		const component = loadComponent(filePath("../src/departments/CuttingReports.vue"), modules)
		const root = mountComponent(component, {})
		await tick()
		await tick()
		return root
	}

	const permittedRoot = await mountCuttingReports({ "work-entry-report": true })
	try {
		const workspace = findNodes(permittedRoot, (node) => node.type === "report-workspace")[0]
		assert.ok(workspace, "ReportWorkspace renders when work-entry-report is the only permitted Cutting report")
		assert.equal(workspace.props.reports.length, 1)
		assert.equal(workspace.props.reports[0].value, "work-entry-report")
		assert.notEqual(workspace.props.reports[0].component, deskStub)
		const inner = findNodes(permittedRoot, (node) => node.type === "work-entry-report")[0]
		assert.deepEqual(inner.props, { scope: "cutting", title: "Work Entry Report" })
	} finally {
		permittedRoot.__vue_app__?.unmount()
	}

	const deniedRoot = await mountCuttingReports({ "work-entry-report": false })
	try {
		assert.equal(findNodes(deniedRoot, (node) => node.type === "report-workspace").length, 0)
		assert.equal(findNodes(deniedRoot, (node) => node.type === "message").length, 1)
	} finally {
		deniedRoot.__vue_app__?.unmount()
	}
})

test("FinishingReports wires work_entry_report to FinishingWorkEntryReport even when it is the sole permitted report", async () => {
	assert.match(
		source("../src/departments/finishing/FinishingReports.vue"),
		/work_entry_report:\s*defineAsyncComponent\(\(\)\s*=>\s*import\("\.\/reports\/FinishingWorkEntryReport\.vue"\)\)/,
	)

	const deskStub = stub("desk-backed-report")
	const mountFinishingReports = async (reports) => {
		const modules = {
			vue: { ...Vue, defineAsyncComponent: (loader) => ({ __asyncLoader: loader }) },
			"primevue/skeleton": stub("skeleton"),
			"../../api/finishing.js": { getFinishingCapabilities: async () => ({ sections: { reports: { reports } } }) },
			"../../components/DepartmentPage.vue": stub("department-page"),
			"../../components/reports/DeskBackedReport.vue": deskStub,
			"../../components/common/WorkspaceLoadError.vue": stub("workspace-load-error"),
			"../../components/reports/ReportWorkspace.vue": (props) => Vue.h("report-workspace", props),
		}
		const component = loadComponent(filePath("../src/departments/finishing/FinishingReports.vue"), modules)
		const root = mountComponent(component, {})
		await tick()
		await tick()
		return root
	}

	const permittedRoot = await mountFinishingReports({ work_entry_report: { can_read: true } })
	try {
		const workspace = findNodes(permittedRoot, (node) => node.type === "report-workspace")[0]
		assert.ok(workspace, "ReportWorkspace renders when work_entry_report is the only permitted Finishing report")
		assert.equal(workspace.props.reports.length, 1)
		assert.equal(workspace.props.reports[0].key, "work_entry_report")
		assert.equal(workspace.props.reports[0].value, "work-entry-report")
		assert.notEqual(workspace.props.reports[0].component, deskStub)
		assert.match(String(workspace.props.reports[0].component.__asyncLoader), /\.\/reports\/FinishingWorkEntryReport\.vue/)
	} finally {
		permittedRoot.__vue_app__?.unmount()
	}

	const deniedRoot = await mountFinishingReports({ work_entry_report: { can_read: false } })
	try {
		assert.equal(findNodes(deniedRoot, (node) => node.type === "report-workspace").length, 0)
		assert.equal(findNodes(deniedRoot, (node) => node.type === "workspace-load-error").length, 1)
	} finally {
		deniedRoot.__vue_app__?.unmount()
	}
})
