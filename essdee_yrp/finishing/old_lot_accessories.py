"""Accessory stock held by sibling Finishing Plan lots and its Lot Transfer."""

import frappe
from frappe import _
from frappe.utils import flt
from yrp.stock.uom import resolve_item_uom
from yrp.yrp.doctype.yrp_item.yrp_item import get_parent_item

QTY_TOLERANCE = 1e-9


def get_old_lot_accessories(doc):
	"""Positive non-garment stock of each sibling lot at its Finishing Plan warehouse."""
	from essdee_yrp.finishing.old_lot import _warehouse_for_supplier

	rows = []
	seen = set()
	for source in frappe.get_all(
		"SD YRP Finishing Plan",
		filters={"item": doc.item, "name": ["!=", doc.name], "lot": ["!=", doc.lot], "docstatus": ["<", 2]},
		fields=["name", "lot", "delivery_location"],
		order_by="creation asc",
	):
		warehouse = _warehouse_for_supplier(source.delivery_location)
		if (source.lot, warehouse) in seen:
			continue
		seen.add((source.lot, warehouse))
		rows.extend(get_lot_accessory_stock(doc.item, source, warehouse))
	return rows


def get_lot_accessory_stock(garment_item, source, warehouse):
	warehouse_name = frappe.db.get_value("Warehouse", warehouse, "warehouse_name") or warehouse
	rows = []
	for balance in frappe.db.sql(
		"""
		SELECT item, received_type, SUM(qty) AS qty
		FROM `tabYRP Stock Ledger Entry`
		WHERE is_cancelled = 0 AND lot = %s AND warehouse = %s
		GROUP BY item, received_type
		HAVING SUM(qty) > 0
		ORDER BY item, received_type
		""",
		(source.lot, warehouse),
		as_dict=True,
	):
		if get_parent_item(balance.item) == garment_item:
			continue
		uom = resolve_item_uom(balance.item)
		rows.append(
			frappe._dict(
				source_fp=source.name,
				lot=source.lot,
				warehouse=warehouse,
				warehouse_name=warehouse_name,
				item=balance.item,
				received_type=balance.received_type,
				uom=uom.uom,
				available_qty=flt(flt(balance.qty) / (flt(uom.conversion_factor) or 1), 3),
			)
		)
	return rows


def create_accessory_transfer(doc, accessories):
	"""Submit one Lot Transfer moving the entered accessory quantities into the plan's lot."""
	requested = {}
	for row in accessories or []:
		quantity = flt(row.get("qty"))
		if quantity < 0:
			frappe.throw(_("Accessory quantity cannot be negative for {0}.").format(row.get("item")))
		if quantity:
			key = (row.get("lot"), row.get("warehouse"), row.get("item"), row.get("received_type"))
			requested[key] = requested.get(key, 0) + quantity
	if not requested:
		return None

	available = {
		(row.lot, row.warehouse, row.item, row.received_type): row for row in get_old_lot_accessories(doc)
	}
	transfer = frappe.new_doc("SD YRP Lot Transfer")
	transfer.comments = _("Accessories from old lots for Finishing Plan {0}").format(doc.name)
	for index, (key, quantity) in enumerate(requested.items()):
		source = available.get(key)
		if not source:
			frappe.throw(
				_("Accessory {0} is no longer available in {1}. Fetch Items again.").format(key[2], key[0])
			)
		if quantity > source.available_qty + QTY_TOLERANCE:
			frappe.throw(
				_("Transfer ({0}) exceeds available ({1}) for {2} in {3}").format(
					quantity, source.available_qty, source.item, source.lot
				)
			)
		transfer.append(
			"items",
			{
				"item": source.item,
				"from_lot": source.lot,
				"to_lot": doc.lot,
				"warehouse": source.warehouse,
				"received_type": source.received_type,
				"uom": source.uom,
				"qty": quantity,
				"table_index": 0,
				"row_index": index,
				"set_combination": "{}",
			},
		)
	transfer.insert()
	transfer.submit()
	return transfer.name
