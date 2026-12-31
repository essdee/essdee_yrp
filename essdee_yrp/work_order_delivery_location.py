import frappe

SETTINGS = "SD YRP MRP Settings"


@frappe.whitelist()
def get_process_delivery_location(process_name: str | None = None) -> dict | None:
	"""Configured default Delivery Location and its name for a Work Order process."""
	frappe.has_permission("YRP Work Order", "read", throw=True)
	if not process_name:
		return None
	settings = frappe.db.get_value(
		SETTINGS,
		SETTINGS,
		("finishing_inward_process", "finishing_inward_delivery_location"),
		as_dict=True,
	)
	location = settings.finishing_inward_delivery_location
	if not location or process_name != settings.finishing_inward_process:
		return None
	return {
		"delivery_location": location,
		"delivery_location_name": frappe.db.get_value("Supplier", location, "supplier_name"),
	}
