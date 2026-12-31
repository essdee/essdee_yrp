import { reactive } from "vue"
import { getSchemeReportFilters } from "@/api/scheme"

/** Per scheme, its Sales Partner choices and whether "Ignore scheme items" applies (Fusion SchemeView). */
export const applicable = reactive({})

export async function loadApplicable(scheme) {
	if (!scheme || applicable[scheme]) return
	applicable[scheme] = await getSchemeReportFilters(scheme)
}

/** Shown from the moment a scheme is picked, so a reloaded URL keeps its values while the choices load. */
export const hasScheme = (values) => Boolean(values.scheme)
export const canIgnoreSchemeItems = (values) => hasScheme(values) && applicable[values.scheme]?.show_ignore_scheme_items !== false
/** Sales Partner search narrowed to the scheme's partners, as Fusion's salesPartnerFilters. */
export const getPartnerQuery = (values) => ({ name: ["in", applicable[values.scheme]?.sales_partners?.length ? applicable[values.scheme].sales_partners : [""]] })
