import { defineStore } from "pinia"

/** Fusion stores/recommendations.js: the customer accepted in the queue, picked up by Order Process, and the
 * warehouses whose stock the queue was filtered to. */
export const useRecommendationsStore = defineStore("recommendations", {
	state: () => ({ acceptedCustomer: null, recommendationName: null, warehouses: [] }),
	actions: {
		accept(customer, name = null, warehouses = []) {
			this.acceptedCustomer = customer
			this.recommendationName = name
			this.warehouses = warehouses
		},
		clear() {
			this.acceptedCustomer = null
			this.recommendationName = null
			this.warehouses = []
		},
	},
})
