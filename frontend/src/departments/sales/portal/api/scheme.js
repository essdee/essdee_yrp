import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.scheme")

/** Fusion getApplicableSalesPartners: the scheme's Sales Partner choices and the "Ignore scheme items" switch. */
export const getSchemeReportFilters = (scheme) => api.get("get_scheme_report_filters", { scheme }, { toastErrors: true })
