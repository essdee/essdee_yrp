import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.distributor_stock")
export const getDistributorStock = (customer) => api.get("get_distributor_stock", { customer })
