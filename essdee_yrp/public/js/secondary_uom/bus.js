// The base YRP bundle owns the stock editor event bus; Desk forms listen on it.
const EventBus = {
	$on: (...args) => frappe.yrp.eventBus.$on(...args),
	$once: (...args) => frappe.yrp.eventBus.$once(...args),
	$off: (...args) => frappe.yrp.eventBus.$off(...args),
	$emit: (...args) => frappe.yrp.eventBus.$emit(...args),
};
export default EventBus;
