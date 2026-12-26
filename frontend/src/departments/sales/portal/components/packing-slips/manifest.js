export const MANIFEST_POLICY = "components.packingSlipCommercialActions"

export const MANIFEST_FIELDS = ["vehicle_no", "driver_name", "driver_contact", "vehicle_intime", "vehicle_outtime", "warehouse_dispatched_date", "remarks"]

/** Fusion validateDispatch, in its order: the first missing field, then out-time before in-time. */
const REQUIRED = [
	["vehicle_no", "Vehicle number"],
	["warehouse_dispatched_date", "Warehouse dispatched date"],
	["vehicle_intime", "Vehicle in-time"],
	["vehicle_outtime", "Vehicle out-time"],
	["driver_contact", "Driver contact"],
	["driver_name", "Driver name"],
]

export function getDispatchError(form) {
	const missing = REQUIRED.find(([field]) => !String(form[field] ?? "").trim())
	if (missing) return ["Required", `${missing[1]} is required`]
	if (form.vehicle_intime > form.vehicle_outtime) return ["Invalid Time", "Vehicle out-time must be after in-time"]
	return null
}

/** A server datetime as a `datetime-local` input value. */
export function toInputDatetime(value) {
	return value ? String(value).replace(" ", "T").slice(0, 16) : ""
}

/** The manifest's editable fields as the form starts them. */
export function getManifestForm(detail) {
	const form = Object.fromEntries(MANIFEST_FIELDS.map((field) => [field, detail?.[field] ?? ""]))
	form.vehicle_intime = toInputDatetime(form.vehicle_intime)
	form.vehicle_outtime = toInputDatetime(form.vehicle_outtime)
	return form
}

/** Fusion manifest buttons for a loaded manifest, in footer order. */
export function getManifestActions(detail, can, removedCount = 0) {
	const draft = detail?.status === "Draft"
	const rules = {
		update: draft && can(`${MANIFEST_POLICY}.updateManifest`) && removedCount > 0,
		dispatch: draft && can(`${MANIFEST_POLICY}.dispatchManifest`),
		cancel: draft && can(`${MANIFEST_POLICY}.cancelManifest`),
	}
	return Object.keys(rules).filter((key) => rules[key])
}
