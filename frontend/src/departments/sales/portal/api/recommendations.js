import { createApi } from "./client"

const { get, post } = createApi("essdee_yrp_partner.api.recommendations")

/** Only the stock of these warehouses counts; none means every dispatch location. */
const toWarehouses = (warehouses) => (warehouses?.length ? warehouses : undefined)

/** Packing slip recommendation queue (Fusion services/recommendations.js). */
export const getRecommendations = (filters, { start = 0, pageLength = 100, warehouses } = {}) =>
	get("get_recommendations", { filters: JSON.stringify(filters), start, page_length: pageLength, warehouses: toWarehouses(warehouses) })
export const getRecommendationsCount = (filters, warehouses) =>
	get("get_recommendations_count", { filters: JSON.stringify(filters), warehouses: toWarehouses(warehouses) })
export const getRecommendationGrid = (customer, warehouses) => get("get_recommendation_grid", { customer, warehouses: toWarehouses(warehouses) })
export const getRecommendationPrefill = (customer, warehouses) =>
	get("get_recommendation_prefill", { customer, warehouses: toWarehouses(warehouses) })
export const checkRecommendationFreshness = (customer, warehouses) =>
	get("check_recommendation_freshness", { customer, warehouses: toWarehouses(warehouses) })
export const rebuildRecommendations = () => post("rebuild_recommendations")
