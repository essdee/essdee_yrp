import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.items")

/** Items category filter: enabled YRP Item Category "Category" node names, in tree order. */
export const getItemCategories = () => api.get("get_item_categories", { with_labels: 1 }, { toastErrors: true })

export const getSizeMetadata = () => api.get("get_size_metadata")
