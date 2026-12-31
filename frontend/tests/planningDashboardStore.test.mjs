import assert from "node:assert/strict"
import test from "node:test"

import { createPlanningDashboardStore } from "../src/departments/planning/dashboard/dashboardStore.js"

test("loadDashboard caches data across visits and only refetches on force refresh or reset", async () => {
	let dashboardCalls = 0
	const store = createPlanningDashboardStore({
		fetchDashboard: async () => {
			dashboardCalls += 1
			return { as_of: `2026-12-23#${dashboardCalls}`, ppos: {}, lots: [] }
		},
		fetchProcessStatus: async () => ({ processes: [], lots: {} }),
	})

	const first = await store.loadDashboard()
	const second = await store.loadDashboard()
	assert.equal(dashboardCalls, 1)
	assert.deepEqual(second, first)
	assert.equal(store.state.dashboard.as_of, "2026-12-23#1")

	const refreshed = await store.loadDashboard({ force: true })
	assert.equal(dashboardCalls, 2)
	assert.equal(refreshed.as_of, "2026-12-23#2")

	store.reset()
	await store.loadDashboard()
	assert.equal(dashboardCalls, 3)
})

test("loadDashboard deduplicates concurrent in-flight requests", async () => {
	let dashboardCalls = 0
	let release
	const pending = new Promise((resolve) => {
		release = resolve
	})
	const store = createPlanningDashboardStore({
		fetchDashboard: async () => {
			dashboardCalls += 1
			await pending
			return { as_of: "2026-12-23", ppos: {}, lots: [] }
		},
	})

	const p1 = store.loadDashboard()
	const p2 = store.loadDashboard()
	release()
	const [r1, r2] = await Promise.all([p1, p2])
	assert.equal(dashboardCalls, 1)
	assert.deepEqual(r1, r2)
})

test("loadProcessStatus reuses cached dashboard payload without refetching it", async () => {
	let dashboardCalls = 0
	let statusCalls = 0
	const store = createPlanningDashboardStore({
		fetchDashboard: async () => {
			dashboardCalls += 1
			return { as_of: "2026-12-23", ppos: {}, lots: [] }
		},
		fetchProcessStatus: async () => {
			statusCalls += 1
			return { processes: [{ name: "Knitting", kind: "fabric" }], lots: {} }
		},
	})

	await store.loadDashboard()
	await store.loadProcessStatus()
	await store.loadProcessStatus()
	assert.equal(dashboardCalls, 1)
	assert.equal(statusCalls, 1)

	await store.loadProcessStatus({ force: true })
	assert.equal(dashboardCalls, 2)
	assert.equal(statusCalls, 2)
})

test("invalidate clears cached payloads while preserving filters, and forced Dashboard refresh clears Process Status", async () => {
	let dashboardCalls = 0
	let statusCalls = 0
	const store = createPlanningDashboardStore({
		fetchDashboard: async () => {
			dashboardCalls += 1
			return { as_of: `2026-12-25#${dashboardCalls}`, ppos: {}, lots: [] }
		},
		fetchProcessStatus: async () => {
			statusCalls += 1
			return { processes: [], lots: { count: statusCalls } }
		},
	})

	store.state.dashboardFilters.location = ["Tiruppur"]
	await store.loadProcessStatus()
	assert.equal(dashboardCalls, 1)
	assert.equal(statusCalls, 1)

	// Forced Dashboard refresh invalidates cached Process Status so switching tabs reloads fresh cells.
	await store.loadDashboard({ force: true })
	assert.equal(dashboardCalls, 2)
	assert.equal(store.state.processStatus, null)
	await store.loadProcessStatus()
	assert.equal(dashboardCalls, 2)
	assert.equal(statusCalls, 2)

	// invalidate() clears cached payloads after a PPO mutation without wiping the user's active filters.
	store.invalidate()
	assert.equal(store.state.dashboard, null)
	assert.equal(store.state.processStatus, null)
	assert.deepEqual(store.state.dashboardFilters.location, ["Tiruppur"])
})

test("newer forced refresh wins over slower earlier in-flight request", async () => {
	const resolvers = []
	const store = createPlanningDashboardStore({
		fetchDashboard: () => new Promise((resolve) => resolvers.push(resolve)),
	})

	const slowFirst = store.loadDashboard()
	const fastSecond = store.loadDashboard({ force: true })
	await Promise.resolve()

	resolvers[1]({ as_of: "2026-12-25#newer", ppos: {}, lots: [] })
	await fastSecond
	assert.equal(store.state.dashboard.as_of, "2026-12-25#newer")
	assert.equal(store.state.dashboardLoading, false)

	resolvers[0]({ as_of: "2026-12-25#stale", ppos: {}, lots: [] })
	await slowFirst
	assert.equal(store.state.dashboard.as_of, "2026-12-25#newer")
})

test("forced Dashboard refresh resets processStatusLoading when a Process Status request was in flight", async () => {
	let releaseStatus
	const store = createPlanningDashboardStore({
		fetchDashboard: async () => ({ as_of: "2026-12-25", ppos: {}, lots: [] }),
		fetchProcessStatus: () => new Promise((resolve) => { releaseStatus = resolve }),
	})

	const statusPromise = store.loadProcessStatus()
	await Promise.resolve()
	assert.equal(store.state.processStatusLoading, true)

	await store.loadDashboard({ force: true })
	assert.equal(store.state.processStatusLoading, false)

	releaseStatus({ processes: [], lots: {} })
	await statusPromise
	assert.equal(store.state.processStatus, null)
	assert.equal(store.state.processStatusLoading, false)
})
