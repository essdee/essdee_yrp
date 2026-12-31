import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { merchLotActions } from "../src/departments/merch/lot/merchLotViews.js"
import * as lotViews from "../src/departments/planning/lot/lotViews.js"

const capability = { visible: true, allowed: true, label: "Calculate BOM", reason: "" }
const calculateBomAction = (...args) => lotViews.calculateBomAction?.(...args)

test("Planning Lot offers the same Calculate BOM action as the Merch Lot", () => {
	const shown = ({ key, label, icon, disabled, loading }) => ({ key, label, icon, disabled, loading })
	for (const acting of ["", "calculate_bom", "unlink_ppo"]) {
		const [merch] = merchLotActions({ capabilities: { calculate_bom: capability } }, () => {}, acting)
		const [planning] = calculateBomAction({ calculate_bom: capability }, () => {}, acting) || []
		assert.deepEqual(planning && shown(planning), shown(merch))
	}
})

test("Planning Lot Calculate BOM opens its confirmation", () => {
	let opened = 0
	calculateBomAction({ calculate_bom: capability }, () => opened++)?.[0].command()
	assert.equal(opened, 1)
})

test("Planning Lot hides Calculate BOM when the server hides or blocks it", () => {
	const hidden = [{ visible: false }, { ...capability, visible: false }, { ...capability, allowed: false, reason: "Run Calculate Order Items first." }]
	for (const calculate_bom of [...hidden, undefined]) assert.deepEqual(calculateBomAction({ calculate_bom }, () => {}), [])
})

test("Planning Lot page shows Calculate BOM in the BOM tab and runs the Merch Lot command after confirming", () => {
	const page = readFileSync(new URL("../src/departments/planning/lot/LotPage.vue", import.meta.url), "utf8")
	const api = readFileSync(new URL("../src/api/planning.js", import.meta.url), "utf8")
	assert.match(page, /<LotBomPanel :workspace="workspace">\s*<template #actions><DocumentActionStrip :actions="bomActions" \/><\/template>/)
	assert.match(page, /v-model:visible="bomConfirmVisible"[\s\S]*@confirm="calculateBom"/)
	assert.match(page, /await calculateLotBom\(lot, workspace\.value\.modified\)[\s\S]*await refreshInBackground\(\)/)
	assert.match(api, /essdee_yrp\.merch\.lot_workspace\.execute_merch_lot_command", \{ name: lot, command: "calculate_bom", expected_modified: expectedModified \}/)
})
