import { computed, reactive, ref } from "vue"
import { getCuttingRatio, getCuttingRatioSource, getFinalCuttingRatios, saveCuttingRatio } from "@/api/merchandiser"
import {
	SAVED_KEYS,
	SOURCE_KEYS,
	applyChildren,
	applyRows,
	clone,
	createCrc,
	findByAttributes,
	newChild,
	quantitiesChanged,
	recomputeOutput,
	recomputeRowValues,
	toSaveRows,
	toSqlDatetime,
} from "./crc"

const emptyHeader = () => ({
	item: "",
	start_date: "",
	end_date: "",
	plan_qty: 0,
	lot: "",
	calculation_based_on: "Sales",
	is_manually_round: false,
	is_final_ratio: false,
	comments: "",
	pcs_per_box: 0,
	last_fetched: null,
})

/** Fusion useCrcEditor: the header, the metric arrays and their recompute, load, fetch and save. */
export function useCrcEditor() {
	const name = ref("")
	const header = reactive(emptyHeader())
	const itemDetail = ref(null)
	const crc = reactive(createCrc(null))
	const isFetching = ref(false)
	const isSaving = ref(false)
	const isCheckingFinalRatio = ref(false)
	const isDirty = ref(false)
	const modified = ref("")
	const fetchedFor = ref("")
	let isHydrating = false
	let sourceItem = ""

	const periodKey = () => [header.item, header.start_date, header.end_date].join("|")
	/** The grid's figures belong to another item or period until fetched again. */
	const isStale = computed(() => Boolean(fetchedFor.value) && fetchedFor.value !== periodKey())
	const hasTable = computed(() => Boolean(header.item && header.start_date && header.end_date && itemDetail.value && crc.sales_ratio.length))

	function rebuild(detail) {
		itemDetail.value = detail
		header.pcs_per_box = Number(detail?.pieces_per_box) || 0
		Object.assign(crc, createCrc(detail))
	}

	function resetManualToRounded() {
		for (let i = 0; i < crc.manually_rounded.length; i++) {
			crc.manually_rounded[i] = clone(crc.cutting_ratio_rounded_100[i])
			recomputeOutput(crc, header, i)
		}
	}

	function recompute(rows, previous = clone(crc.cutting_ratio)) {
		for (const i of rows) recomputeRowValues(crc, header, i)
		if (!isHydrating && quantitiesChanged(previous, crc.cutting_ratio)) resetManualToRounded()
	}

	const allRows = () => crc.sales_ratio.map((_entry, i) => i)
	const recomputeAll = (previous) => recompute(allRows(), previous)
	const touch = (i) => {
		isDirty.value = true
		recompute([i])
	}

	/** Fusion hydrateFromExisting: a saved ratio, recomputed without resetting its manual figures. */
	async function load(ratioName) {
		isFetching.value = true
		isHydrating = true
		try {
			const saved = await getCuttingRatio(ratioName)
			Object.assign(header, {
				item: saved.item,
				start_date: saved.start_date,
				end_date: saved.end_date,
				lot: saved.lot || "",
				calculation_based_on: saved.calculation_based_on || "Sales",
				comments: saved.comments || "",
				is_manually_round: Boolean(saved.manually_rounded),
				is_final_ratio: Boolean(saved.is_final_ratio),
				plan_qty: Number(saved.plan_qty) || 0,
				last_fetched: saved.last_updated_at ? new Date(String(saved.last_updated_at).replace(" ", "T")) : null,
			})
			rebuild(saved.item_detail)
			applyRows(crc, saved.rows, SAVED_KEYS)
			applyChildren(crc, saved.rows)
			recomputeAll()
			name.value = saved.name
			modified.value = saved.modified
			fetchedFor.value = periodKey()
			sourceItem = saved.item
			isDirty.value = false
		} finally {
			isHydrating = false
			isFetching.value = false
		}
	}

	/** Fusion fetchSourceData ("Fetch Item Details" / "Refresh"); a refresh of the same item keeps the manual
	 * figures and the under-process stock, matched by attribute combination. */
	async function fetchSource({ keepInputs = false } = {}) {
		isFetching.value = true
		try {
			const keep = keepInputs && sourceItem === header.item
			const manual = keep ? clone(crc.manually_rounded) : null
			const previous = keep ? clone(crc.cutting_ratio) : null
			const stock = keep ? clone(crc.stock_pcs) : null
			const period = periodKey()
			const data = await getCuttingRatioSource({ item: header.item, start_date: header.start_date, end_date: header.end_date })
			if (period !== periodKey()) return // the item or period changed while fetching
			fetchedFor.value = period
			rebuild(data.item_detail)
			header.last_fetched = new Date()
			applyRows(crc, data.rows, SOURCE_KEYS)
			for (const entry of manual || []) {
				const target = findByAttributes(crc.manually_rounded, entry.attributes)
				if (target) for (const key of Object.keys(target.qty)) target.qty[key] = Number(entry.qty?.[key]) || 0
			}
			for (const parent of stock ? crc.stock_pcs : []) {
				parent.childrens = (findByAttributes(stock, parent.attributes)?.childrens || []).map((child) => newChild(parent, child))
			}
			recomputeAll(previous)
			sourceItem = header.item
			isDirty.value = true
		} finally {
			isFetching.value = false
		}
	}

	function setPlanQty(value) {
		header.plan_qty = Number(value) || 0
		isDirty.value = true
		recomputeAll()
	}

	function setCalculationBasedOn(value) {
		header.calculation_based_on = value
		isDirty.value = true
		recomputeAll()
	}

	/** Turning Manually Round on copies the rounded output into manual cells still all zero. */
	function setManuallyRound(value) {
		header.is_manually_round = Boolean(value)
		isDirty.value = true
		if (header.is_manually_round) {
			crc.manually_rounded.forEach((entry, i) => {
				if (Object.values(entry.qty).every((qty) => Number(qty) === 0)) crc.manually_rounded[i] = clone(crc.cutting_ratio_rounded_100[i])
			})
		}
		recomputeAll()
	}

	function addStockChild(i) {
		crc.stock_pcs[i].childrens.push(newChild(crc.stock_pcs[i]))
		touch(i)
	}

	function removeStockChild(i, index) {
		crc.stock_pcs[i].childrens.splice(index, 1)
		touch(i)
	}

	function setStockChildQty(i, index, key, value) {
		crc.stock_pcs[i].childrens[index].qty[key] = Number(value) || 0
		touch(i)
	}

	function setStockChildLot(i, index, value) {
		crc.stock_pcs[i].childrens[index].lot = value
		isDirty.value = true
	}

	function setManuallyRounded(i, key, value) {
		crc.manually_rounded[i].qty[key] = Number(value) || 0
		touch(i)
	}

	const getFinalRatios = async () => {
		isCheckingFinalRatio.value = true
		try {
			return await getFinalCuttingRatios({
				item: header.item,
				start_date: header.start_date,
				end_date: header.end_date,
				lot: header.lot || "",
				calculation_based_on: header.calculation_based_on,
				name: name.value,
			})
		} finally {
			isCheckingFinalRatio.value = false
		}
	}

	function getSaveValues() {
		return {
			name: name.value || null,
			modified: modified.value || null,
			item: header.item,
			start_date: header.start_date,
			end_date: header.end_date,
			lot: header.lot || null,
			calculation_based_on: header.calculation_based_on,
			plan_qty: Number(header.plan_qty) || 0,
			manually_rounded: header.is_manually_round ? 1 : 0,
			is_final_ratio: header.is_final_ratio ? 1 : 0,
			comments: header.comments || "",
			last_updated_at: toSqlDatetime(header.last_fetched ? new Date(header.last_fetched) : new Date()),
			rows: toSaveRows(crc),
		}
	}

	async function save() {
		isSaving.value = true
		try {
			const saved = await saveCuttingRatio(getSaveValues())
			name.value = saved.name
			isDirty.value = false
			return saved
		} finally {
			isSaving.value = false
		}
	}

	function reset() {
		Object.assign(header, emptyHeader())
		Object.assign(crc, createCrc(null))
		itemDetail.value = null
		name.value = ""
		modified.value = ""
		fetchedFor.value = ""
		sourceItem = ""
		isDirty.value = false
	}

	return {
		name,
		header,
		crc,
		itemDetail,
		hasTable,
		isStale,
		isFetching,
		isSaving,
		isCheckingFinalRatio,
		isDirty,
		load,
		fetchSource,
		setPlanQty,
		setCalculationBasedOn,
		setManuallyRound,
		addStockChild,
		removeStockChild,
		setStockChildQty,
		setStockChildLot,
		setManuallyRounded,
		getFinalRatios,
		getSaveValues,
		save,
		reset,
	}
}
