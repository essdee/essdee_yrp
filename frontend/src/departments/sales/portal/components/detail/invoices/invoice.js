import { shallowRef } from "vue"
import { getEwaybillPreview } from "@/api/packing-slips"

/** The e-Waybill print preview of a packing slip, cached per e-Waybill number; a reset or a newer load makes any older response stale. */
export function createEwaybillLoader(fetchPreview = getEwaybillPreview) {
	const preview = shallowRef(null)
	let generation = 0

	function reset() {
		generation += 1
		preview.value = null
	}

	async function load(packingSlip, ewaybillNumber) {
		if (preview.value?.name === ewaybillNumber) return true
		const current = ++generation
		preview.value = null
		try {
			const print = await fetchPreview(packingSlip)
			if (current === generation) preview.value = { name: ewaybillNumber, html: print?.html ?? "", style: print?.style ?? "" }
			return true
		} catch {
			return false
		}
	}

	return { preview, load, reset }
}
