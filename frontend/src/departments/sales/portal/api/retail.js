import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.retail")

export const searchRetailSalesPeople = (txt, options) => api.get("search_order_sales_people", { txt }, options)

/** Agent > Retail Order: rows carry their derived `state`; `["state", "=", value]` filters by it. */
export const retailOrdersApi = api.listPair("get_retail_orders")
/** Agent > Retail Order Summary: rows carry their attached order count `orders`. */
export const retailSummariesApi = api.listPair("get_retail_summaries")
/** Retail Order dialog: `{doc, names, grid}`; grid groups carry `qty`, `dealer_qty` and `summarized_quantity`; `doc.state` is the derived state. Errors show in the dialog. */
export const getRetailOrder = (name) => api.get("get_retail_order", { name })
/** Retail Order Summary dialog: `{doc, names, orders, grid, orders_grid}`; `orders_grid` groups carry `retail_order` and `retailer`. */
export const getRetailSummary = (name) => api.get("get_retail_summary", { name })
