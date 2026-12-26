import assert from "node:assert/strict"
import test from "node:test"

import { ensureFullBootPermissions, resetBootPermissionsHydrationForTests } from "../src/router/bootPermissions.js"

test("ensureFullBootPermissions is a no-op when boot.user already has full permissions", async () => {
	resetBootPermissionsHydrationForTests()
	let calls = 0
	const boot = { user: { name: "user@example.com", can_read: ["Item"] } }
	const hydrated = await ensureFullBootPermissions(boot, async () => {
		calls += 1
		return {}
	})
	assert.equal(hydrated, false)
	assert.equal(calls, 0)
})

test("ensureFullBootPermissions hydrates once, deduplicates concurrent calls, and clears _partial_perms", async () => {
	resetBootPermissionsHydrationForTests()
	let calls = 0
	const boot = { user: { name: "user@example.com", can_read: ["Item"], can_write: [], _partial_perms: true } }
	const loader = async () => {
		calls += 1
		await new Promise((resolve) => setTimeout(resolve, 10))
		return {
			can_read: ["Item", "Supplier"],
			can_create: ["Item"],
			can_write: ["Item"],
			can_submit: [],
			can_cancel: [],
			can_delete: [],
		}
	}
	const [first, second] = await Promise.all([
		ensureFullBootPermissions(boot, loader),
		ensureFullBootPermissions(boot, loader),
	])
	assert.equal(first, true)
	assert.equal(second, true)
	assert.equal(calls, 1)
	assert.equal("_partial_perms" in boot.user, false)
	assert.deepEqual(boot.user.can_read, ["Item", "Supplier"])
	assert.deepEqual(boot.user.can_write, ["Item"])
})

test("ensureFullBootPermissions fails closed on fetch error without granting permissions", async () => {
	resetBootPermissionsHydrationForTests()
	const boot = { user: { name: "user@example.com", can_read: ["Item"], can_write: [], _partial_perms: true } }
	const hydrated = await ensureFullBootPermissions(boot, async () => {
		throw new Error("network down")
	})
	assert.equal(hydrated, false)
	assert.equal(boot.user._partial_perms, true)
	assert.deepEqual(boot.user.can_write, [])
})
