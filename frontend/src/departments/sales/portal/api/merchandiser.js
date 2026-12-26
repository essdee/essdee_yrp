import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.merchandiser")
const toast = { toastErrors: true }

/** Merchandiser list: Cutting Ratios. */
export const cuttingRatiosApi = api.listPair("get_cutting_ratios")

export const getCuttingRatio = (name) => api.get("get_cutting_ratio", { name }, toast)
export const getCuttingRatioSource = (args) => api.get("get_cutting_ratio_source", args, toast)
export const getFinalCuttingRatios = (args) => api.get("get_final_cutting_ratios", args, toast)
export const saveCuttingRatio = (values) => api.post("save_cutting_ratio", { values: JSON.stringify(values) }, toast)
