import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test, { mock } from "node:test"

import { HOVER_HIDE_DELAY, HOVER_SHOW_DELAY, createHoverIntent, notifyScroll } from "../src/departments/planning/time-and-action/hoverIntent.js"

function withTimers(run) {
	mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 })
	try {
		run()
	} finally {
		mock.timers.reset()
	}
}

test("a hover card opens only after the pointer rests 1 second", () => withTimers(() => {
	const hover = createHoverIntent()
	let opened = 0
	hover.show(() => { opened += 1 })
	mock.timers.tick(HOVER_SHOW_DELAY - 1)
	assert.equal(opened, 0)
	mock.timers.tick(1)
	assert.equal(opened, 1)
}))

test("leaving before the delay cancels the card; leaving after closes it after a short grace", () => withTimers(() => {
	const hover = createHoverIntent()
	let opened = 0
	let closed = 0
	hover.show(() => { opened += 1 })
	hover.hide(() => { closed += 1 })
	mock.timers.tick(HOVER_SHOW_DELAY)
	assert.equal(opened, 0)
	assert.equal(closed, 1)
	hover.show(() => { opened += 1 })
	mock.timers.tick(HOVER_SHOW_DELAY)
	hover.hide(() => { closed += 1 })
	hover.cancelHide()
	mock.timers.tick(HOVER_HIDE_DELAY)
	assert.equal(closed, 1)
}))

test("a scroll or wheel cancels pending cards and none opens while scrolling", () => withTimers(() => {
	const hover = createHoverIntent()
	let opened = 0
	hover.show(() => { opened += 1 })
	mock.timers.tick(500)
	notifyScroll()
	mock.timers.tick(HOVER_SHOW_DELAY)
	assert.equal(opened, 0)
	notifyScroll()
	hover.show(() => { opened += 1 })
	mock.timers.tick(HOVER_SHOW_DELAY)
	assert.equal(opened, 0)
	hover.show(() => { opened += 1 })
	mock.timers.tick(HOVER_SHOW_DELAY)
	assert.equal(opened, 1)
}))

test("every T&A hover card uses the shared hover delay", () => {
	const source = (file) => readFileSync(new URL(`../src/departments/planning/time-and-action/${file}`, import.meta.url), "utf8")
	for (const file of ["sheet/SheetStepCard.vue", "finishing-allocation/AllocationHoverCard.vue", "ActionQuantities.vue"]) {
		assert.match(source(file), /createHoverIntent\(\)/, file)
		assert.doesNotMatch(source(file), /setTimeout/, file)
	}
	assert.match(source("ActionQuantities.vue"), /@mouseenter="hover\.show\(open\)"/)
})
