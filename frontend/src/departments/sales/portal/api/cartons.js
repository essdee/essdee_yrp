import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.cartons")

/** Carton editor shape; a load error shows inside the page, a save error in the page's own toast (Fusion). */
export const getCartonEditor = (name) => api.get("get_carton_editor", { name })
export const saveCartonSlip = (name, cartons) => api.post("save_carton_slip", { name, carton_slips: JSON.stringify(cartons) })
