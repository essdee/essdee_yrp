"""Secondary Stock Warehouses of MRP Settings: the only places where secondary stock is kept and checked."""

import frappe

WAREHOUSE_FIELDS = ("from_warehouse", "to_warehouse", "warehouse", "default_warehouse")


def get_secondary_warehouses():
	settings = frappe.get_cached_doc("SD YRP MRP Settings")
	return {row.warehouse for row in settings.get("secondary_stock_warehouses") or []}


def has_secondary_warehouse(*warehouses):
	return not get_secondary_warehouses().isdisjoint(filter(None, warehouses))


def is_secondary_stock_row(row):
	"""True when the voucher row moves stock into or out of a Secondary Stock Warehouse, or has no voucher yet."""
	if row.get("warehouse"):
		return has_secondary_warehouse(row.get("warehouse"))
	parent = getattr(row, "parent_doc", None)
	if not parent and row.get("parenttype") and row.get("parent"):
		parent = frappe.get_doc(row.get("parenttype"), row.get("parent"))
	if not parent:
		return True
	return has_secondary_warehouse(*(parent.get(field) for field in WAREHOUSE_FIELDS))
