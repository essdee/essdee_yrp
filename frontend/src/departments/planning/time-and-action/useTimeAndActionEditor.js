import { computed, ref, toRaw } from "vue"

import {
	completeTimeAndAction as apiCompleteTimeAndAction,
	getSupplierChips as apiGetSupplierChips,
	getUpdateData as apiGetUpdateData,
	previewActualDates as apiPreviewActualDates,
	reviseDates as apiReviseDates,
	setPlannedSuppliers as apiSetPlannedSuppliers,
	updateActualDates as apiUpdateActualDates,
} from "../../../api/timeAndAction.js"
import { canEditRow, countStatuses, getBlockedBy, getLockReason, getRowStatus, isLate, todayIso } from "./timeAndAction.js"

function clone(value) {
	return value == null ? value : JSON.parse(JSON.stringify(toRaw(value)))
}

function cloneChanges(map) {
	return Object.fromEntries(Object.entries(toRaw(map) || {}).map(([key, value]) => [key, { ...toRaw(value) }]))
}

/** State of one T&A editor: server data, pending changes, per-row server errors; the server validates every date. */
export function useTimeAndActionEditor(name, api = {}) {
	const {
		completeTimeAndAction = apiCompleteTimeAndAction,
		getSupplierChips = apiGetSupplierChips,
		getUpdateData = apiGetUpdateData,
		previewActualDates = apiPreviewActualDates,
		reviseDates = apiReviseDates,
		setPlannedSuppliers = apiSetPlannedSuppliers,
		updateActualDates = apiUpdateActualDates,
	} = api

	const base = ref(null)
	const data = ref(null)
	const changes = ref({})
	const rowErrors = ref({})
	const loading = ref(false)
	const previewBusy = ref(false)
	const busy = computed(() => previewBusy.value || loading.value)
	const loadError = ref("")
	const chips = ref({})
	const today = todayIso()

	let loadSequence = 0
	let queueState = { items: [], draining: false }
	let lastGoodData = null
	let confirmedDates = {}

	const baseRows = computed(() => Object.fromEntries((base.value?.rows || []).map((row) => [row.action, row])))
	const rows = computed(() => (data.value?.rows || []).map((row, index) => describeRow(row, index)))
	const nextIndex = computed(() => rows.value.findIndex((row) => row.status === "due" || row.status === "overdue"))
	const counts = computed(() => countStatuses(rows.value.map((row) => row.status)))
	const datedCount = computed(() => rows.value.filter((row) => row.actual_date && !row.error).length)
	const missingReasons = computed(() => rows.value.filter((row) => row.needsReason).length)
	const unsavedCount = computed(() => new Set([...Object.keys(changes.value), ...Object.keys(rowErrors.value)]).size)
	const hasChanges = computed(() => Object.keys(changes.value).length > 0)
	const canSave = computed(() => hasChanges.value && !counts.value.error && !missingReasons.value && !busy.value)

	function describeRow(row, index) {
		const error = rowErrors.value[row.action]
		const old = baseRows.value[row.action] || row
		const status = getRowStatus(row, { hasError: Boolean(error), today })
		const late = !error && isLate(row)
		const canEdit = canEditRow(data.value, row)
		const lockReason = error ? "" : getLockReason(row)
		return {
			...row,
			index,
			error: error?.message || "",
			inputValue: error ? error.actual_date : row.actual_date || "",
			status,
			blockedBy: getBlockedBy(row),
			lockReason,
			editable: canEdit && !lockReason && !loading.value,
			reasonEditable: canEdit && !loading.value && (!lockReason || Boolean(row.actual_date)),
			edited: Boolean(changes.value[row.action] || error),
			late,
			needsReason: late && !(row.reason || "").trim(),
			oldRescheduledDate: old.rescheduled_date !== row.rescheduled_date ? old.rescheduled_date : "",
		}
	}

	function clearQueue() {
		const previous = queueState
		queueState = { items: [], draining: false }
		while (previous.items.length) previous.items.shift().resolve()
		previewBusy.value = false
	}

	function syncReasons(payload, currentChanges) {
		for (const item of payload?.rows || []) {
			const change = currentChanges[item.action]
			item.reason = change ? (change.reason || "") : (baseRows.value[item.action]?.reason || "")
		}
		return payload
	}

	function applyPendingState(payload, queuedItems = []) {
		syncReasons(payload, changes.value)
		for (const queued of queuedItems) {
			const target = payload?.rows?.find((item) => item.action === queued.action)
			if (target) target.actual_date = queued.value || null
		}
		return payload
	}

	function getConfirmedDate(action) {
		return Object.hasOwn(confirmedDates, action)
			? confirmedDates[action]
			: (baseRows.value[action]?.actual_date || null)
	}

	function getCurrentReason(action, fallback = null) {
		return Object.hasOwn(changes.value, action) ? (changes.value[action].reason || null) : fallback
	}

	function buildPreviewPending(action, value) {
		const pending = {}
		for (const [key, dateValue] of Object.entries(confirmedDates)) {
			pending[key] = {
				action: key,
				actual_date: dateValue,
				reason: getCurrentReason(key, baseRows.value[key]?.reason || null),
			}
		}
		const baseDate = baseRows.value[action]?.actual_date || ""
		if ((value || "") === baseDate) delete pending[action]
		else {
			pending[action] = {
				action,
				actual_date: value || null,
				reason: getCurrentReason(action, baseRows.value[action]?.reason || null),
			}
		}
		return pending
	}

	async function load() {
		const sequence = ++loadSequence
		clearQueue()
		loading.value = true
		loadError.value = ""
		try {
			const [payload, supplierChips] = await Promise.all([getUpdateData(name), getSupplierChips(name)])
			if (sequence !== loadSequence) return
			base.value = payload
			chips.value = supplierChips
			reset()
		} catch (reason) {
			if (sequence === loadSequence) loadError.value = reason?.message || "Unable to load this Time and Action."
		} finally {
			if (sequence === loadSequence) loading.value = false
		}
	}

	function reset() {
		clearQueue()
		data.value = clone(base.value)
		lastGoodData = clone(base.value)
		changes.value = {}
		confirmedDates = {}
		rowErrors.value = {}
	}

	function isUnchanged(change) {
		const old = baseRows.value[change.action] || {}
		return (old.actual_date || "") === (change.actual_date || "") && (old.reason || "") === (change.reason || "")
	}

	function withChange(change, source = changes.value) {
		const pending = cloneChanges(source)
		if (isUnchanged(change)) delete pending[change.action]
		else pending[change.action] = { ...change }
		return pending
	}

	async function drainQueue(state) {
		state.draining = true
		try {
			while (state === queueState && state.items.length) {
				const task = state.items.shift()
				previewBusy.value = true
				try {
					const pending = buildPreviewPending(task.action, task.value)
					const result = Object.keys(pending).length
						? await previewActualDates(name, Object.values(pending), base.value.modified)
						: clone(base.value)
					if (state !== queueState) {
						task.resolve()
						return
					}
					const baseDate = baseRows.value[task.action]?.actual_date || ""
					if (task.value === baseDate) delete confirmedDates[task.action]
					else confirmedDates[task.action] = task.value || null
					lastGoodData = clone(result)
					data.value = applyPendingState(clone(result), state.items)
				} catch (reason) {
					if (state !== queueState) {
						task.resolve()
						return
					}
					if (!state.items.some((item) => item.action === task.action)) {
						const restoredDate = getConfirmedDate(task.action)
						const latestReason = getCurrentReason(task.action, baseRows.value[task.action]?.reason || null)
						changes.value = withChange({ action: task.action, actual_date: restoredDate, reason: latestReason }, changes.value)
						rowErrors.value = {
							...rowErrors.value,
							[task.action]: { actual_date: task.value, message: reason?.message || "Unable to apply this date." },
						}
						data.value = applyPendingState(clone(lastGoodData || base.value), state.items)
					}
				}
				task.resolve()
			}
		} finally {
			state.draining = false
			if (state === queueState && !state.items.length) previewBusy.value = false
		}
	}

	function setActual(row, value) {
		if (loading.value || !base.value || (value || "") === (row.inputValue || "")) return Promise.resolve()
		const currentReason = getCurrentReason(row.action, row.reason || null)
		changes.value = withChange({ action: row.action, actual_date: value || null, reason: currentReason })
		const target = data.value?.rows?.find((item) => item.action === row.action)
		if (target) target.actual_date = value || null
		if (rowErrors.value[row.action]) {
			const nextErrors = { ...rowErrors.value }
			delete nextErrors[row.action]
			rowErrors.value = nextErrors
		}
		previewBusy.value = true
		const state = queueState
		return new Promise((resolve) => {
			const entry = { action: row.action, value: value || "", resolve }
			const existingIndex = state.items.findIndex((item) => item.action === row.action)
			if (existingIndex >= 0) {
				state.items[existingIndex].resolve()
				state.items[existingIndex] = entry
			} else {
				state.items.push(entry)
			}
			if (!state.draining) drainQueue(state)
		})
	}

	function setReason(row, reason) {
		if (loading.value || !data.value) return
		const target = data.value.rows.find((item) => item.action === row.action)
		if (!target) return
		target.reason = reason
		changes.value = withChange({ action: row.action, actual_date: target.actual_date || null, reason: reason || null })
	}

	async function save() {
		await updateActualDates(name, Object.values(changes.value), base.value.modified)
		await load()
	}

	async function complete() {
		if (hasChanges.value) await save()
		await completeTimeAndAction(name)
	}

	/** Planned suppliers save on their own; pending date changes keep working against the new `modified`. */
	async function savePlannedSuppliers(action, suppliers) {
		const result = await setPlannedSuppliers(name, action, suppliers)
		chips.value = result.chips
		base.value.modified = result.modified
		data.value.modified = result.modified
		if (lastGoodData) lastGoodData.modified = result.modified
	}

	async function revise(reason) {
		await reviseDates(name, reason)
		await load()
	}

	return {
		data, rows, nextIndex, counts, datedCount, missingReasons, unsavedCount, hasChanges, canSave,
		loading, busy, loadError, today, load, reset, setActual, setReason, save, complete, revise,
		chips, savePlannedSuppliers,
	}
}
