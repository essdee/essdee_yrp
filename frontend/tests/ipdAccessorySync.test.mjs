import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import {
	removeAccessoryChanges,
	unlistedGridAccessories,
} from "../src/departments/merch/ipd/sections/garmentGrids.js"

const readFrontend = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8")
const readDesk = (path) => readFileSync(new URL(`../../essdee_yrp/public/js/${path}`, import.meta.url), "utf8")

test("removing the last accessory clears both dependent grids immediately", () => {
	const draft = {
		accessory_clothtype_json: { "NECK SERI FOLDING ": null },
		cloth_accessory_json: {
			attributes: ["Colour", "Accessory", "Dia", "Weight"],
			items: [{ Colour: "Black", Accessory: "NECK SERI FOLDING ", Dia: "28 Dia", Weight: 0.005 }],
		},
		stiching_accessory_json: {
			attributes: ["Accessory", "Major Colour", "Accessory Colour", "Cloth"],
			items: [{ accessory: "NECK SERI FOLDING ", major_colour: "Black", accessory_colour: "Black", cloth_type: "MAIN FABRIC" }],
		},
	}
	assert.deepEqual(removeAccessoryChanges(draft, "NECK SERI FOLDING "), {
		accessory_clothtype_json: {},
		cloth_accessory_json: {},
		stiching_accessory_json: {},
	})
})

test("removing one of multiple accessories keeps remaining names without wiping grids", () => {
	const draft = {
		accessory_clothtype_json: { "NECK SERI FOLDING ": null, RIB: null },
		cloth_accessory_json: { items: [{ Accessory: "NECK SERI FOLDING " }, { Accessory: "RIB" }] },
		stiching_accessory_json: { items: [{ accessory: "NECK SERI FOLDING " }, { accessory: "RIB" }] },
	}
	assert.deepEqual(removeAccessoryChanges(draft, "NECK SERI FOLDING "), {
		accessory_clothtype_json: { RIB: null },
	})
})

test("unlistedGridAccessories reports out-of-sync accessories in either grid", () => {
	const outOfSync = {
		accessory_clothtype_json: {},
		cloth_accessory_json: {
			items: [
				{ Colour: "Black", Accessory: "NECK SERI FOLDING ", Dia: "28 Dia", Weight: 0.005 },
				{ Colour: "Navy", Accessory: "NECK SERI FOLDING ", Dia: "28 Dia", Weight: 0.005 },
			],
		},
		stiching_accessory_json: {
			items: [{ accessory: "NECK SERI FOLDING ", major_colour: "Black" }],
		},
	}
	assert.deepEqual(unlistedGridAccessories(outOfSync), {
		consumption: ["NECK SERI FOLDING "],
		stitching: ["NECK SERI FOLDING "],
	})

	const synced = { ...outOfSync, accessory_clothtype_json: { "NECK SERI FOLDING ": null } }
	assert.deepEqual(unlistedGridAccessories(synced), { consumption: [], stitching: [] })
	assert.deepEqual(unlistedGridAccessories({ accessory_clothtype_json: {}, cloth_accessory_json: {}, stiching_accessory_json: {} }), {
		consumption: [],
		stitching: [],
	})
})

test("/web IpdAccessoriesSection uses removeAccessoryChanges and renders out-of-sync warnings", () => {
	const source = readFrontend("departments/merch/ipd/sections/IpdAccessoriesSection.vue")
	assert.match(source, /removeAccessoryChanges\(draft\.value, name\)/)
	assert.match(source, /unlistedGridAccessories\(draft\.value\)/)
	assert.match(source, /unlistedAccessories\.consumption\.length/)
	assert.match(source, /unlistedAccessories\.stitching\.length/)
})

test("Desk AccessoryItems never serialises an uninitialised {} and refresh resets widget refs", () => {
	const widget = readDesk("Item_Po_detail/AccessoryItems.vue")
	assert.match(widget, /let loaded = false/)
	assert.match(widget, /if\s*\(!loaded\)\s*\{\s*return null/)
	const plugins = readDesk("vue_plugins.js")
	assert.match(plugins, /const items = this\.vue\.get_items\(\);\s*return items == null \? null : JSON\.parse\(JSON\.stringify\(items\)\);/)
	const desk = readDesk("item_production_detail.js")
	assert.match(desk, /frm\.accessory_clothtype = null/)
	assert.match(desk, /frm\.panel_wise_consumption_matrix = null/)
	assert.match(desk, /parse_json_value\(frm\.doc\.accessory_clothtype_json, \{\}\)/)
})
