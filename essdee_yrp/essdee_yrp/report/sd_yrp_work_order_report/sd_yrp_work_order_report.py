# Copyright (c) 2025, Essdee and contributors
# For license information, please see license.txt

import json

import frappe
from frappe.utils import flt
from six import string_types


def execute(filters=None):
	types = frappe.db.get_single_value("SD YRP MRP Settings", "received_type_list")
	received_types = types.split(",")
	for t in received_types:
		t = t.strip()
	columns = get_columns(received_types)
	data = get_data(filters, received_types)
	return columns, data


def get_columns(received_types):
	columns = [
		{"fieldname": "work_order", "fieldtype": "Link", "options": "YRP Work Order", "label": "Work Order"},
		{"fieldname": "wo_date", "fieldtype": "Date", "label": "WO Date"},
		{"fieldname": "supplier", "fieldtype": "Link", "options": "Supplier", "label": "Supplier"},
		{"fieldname": "supplier_name", "fieldtype": "Data", "label": "Supplier Name"},
		{"fieldname": "lot", "fieldtype": "Link", "options": "SD YRP Lot", "label": "Lot"},
		{"fieldname": "item", "fieldtype": "Link", "options": "Item", "label": "Item"},
		{"fieldname": "wo_colours", "fieldtype": "Data", "label": "WO Colours"},
		{"fieldname": "process_name", "fieldtype": "Link", "options": "YRP Process", "label": "Process"},
		{"fieldname": "open_status", "fieldtype": "Data", "label": "WO Status"},
		{"fieldname": "planned_quantity", "fieldtype": "Int", "label": "Pieces Planned"},
		{"fieldname": "total_no_of_pieces_delivered", "fieldtype": "Int", "label": "Pieces Delivered"},
		{"fieldname": "total_no_of_pieces_received", "fieldtype": "Int", "label": "Pieces Received"},
		{"fieldname": "delivered_weight", "fieldtype": "Float", "label": "Delivered Weight", "precision": 3},
		{"fieldname": "received_weight", "fieldtype": "Float", "label": "Received Weight", "precision": 3},
	]

	for t in received_types:
		x = t.replace(" ", "_")
		columns.append(
			{"fieldname": x, "fieldtype": "Int", "label": t},
		)
	columns = [
		*columns,
		{"fieldname": "others", "fieldtype": "Int", "label": "Others"},
		{"fieldname": "pending", "fieldtype": "Int", "label": "Pending"},
		{"fieldname": "billed_qty", "fieldtype": "Float", "label": "Billed Qty"},
		{"fieldname": "first_dc_date", "fieldtype": "Date", "label": "First DC Date"},
		{"fieldname": "last_dc_date", "fieldtype": "Date", "label": "Last DC Date"},
		{"fieldname": "first_grn_date", "fieldtype": "Date", "label": "First GRN Date"},
		{"fieldname": "last_grn_date", "fieldtype": "Date", "label": "Last GRN Date"},
	]
	return columns


def get_data(filters, received_types):
	doctype = frappe.qb.DocType("YRP Work Order")
	based_on = filters.get("based_on") or "Date"
	base_where = doctype.docstatus == 1
	if based_on == "Date":
		base_where &= (doctype.wo_date >= filters.get("from_date")) & (
			doctype.wo_date <= filters.get("to_date")
		)

	query = (
		frappe.qb.from_(doctype)
		.select(
			doctype.name.as_("work_order"),
			doctype.wo_date,
			doctype.supplier,
			doctype.supplier_name,
			doctype.lot,
			doctype.item,
			doctype.wo_colours,
			doctype.process_name,
			doctype.open_status,
			doctype.planned_quantity,
			doctype.total_no_of_pieces_delivered,
			doctype.total_no_of_pieces_received,
			(doctype.total_no_of_pieces_received - doctype.total_no_of_pieces_delivered).as_("pending"),
			doctype.first_dc_date,
			doctype.last_dc_date,
			doctype.first_grn_date,
			doctype.last_grn_date,
			doctype.received_types_json,
		)
		.where(base_where)
	)

	if supplier := filters.get("supplier"):
		query = query.where(doctype.supplier == supplier)
	if process := filters.get("process_name"):
		query = query.where(doctype.process_name == process)
	if lot := filters.get("lot"):
		query = query.where(doctype.lot == lot)
	if item := filters.get("item"):
		query = query.where(doctype.item == item)
	if based_on == "WO Status":
		if status := filters.get("status"):
			if status == "Close":
				query = query.where(doctype.open_status == "Close")
			elif status == "Open":
				query = query.where(doctype.open_status == "Open")

	result = query.run(as_dict=True)

	billed_map = {}
	if result:
		wo_names = [r["work_order"] for r in result]
		billed_rows = frappe.db.sql(
			"""
			SELECT parent, SUM(billed_qty) AS billed_qty
			FROM `tabYRP Work Order Calculated Item`
			WHERE parent IN %(names)s
			GROUP BY parent
			""",
			{"names": tuple(wo_names)},
			as_dict=True,
		)
		billed_map = {row["parent"]: row["billed_qty"] or 0 for row in billed_rows}

	weights = get_cloth_weights(result)
	for res in result:
		res.update(weights.get(res["work_order"], {}))
		res["billed_qty"] = billed_map.get(res["work_order"], 0)
		received_json = res["received_types_json"]
		if isinstance(received_json, string_types):
			received_json = json.loads(received_json)
		others = 0
		if received_json:
			for t in received_json:
				if t not in received_types:
					others += received_json.get(t)
				elif t in received_types and received_json.get(t):
					x = t.replace(" ", "_")
					res.update({x: received_json.get(t)})
				else:
					x = t.replace(" ", "_")
					res.update({x: 0})

		res.update({"others": others})

	return result


def get_cloth_weights(rows):
	"""Return delivered and received Kg of each cloth process Work Order."""
	cloth_processes = set(frappe.get_all("YRP Process", {"is_cloth_process": 1}, pluck="name"))
	names = tuple(row["work_order"] for row in rows if row["process_name"] in cloth_processes)
	if not names:
		return {}
	weights = {name: {"delivered_weight": 0, "received_weight": 0} for name in names}
	for work_order, weight in get_delivery_weights(names):
		weights[work_order]["delivered_weight"] += weight
	for work_order, is_return, weight in get_receipt_weights(names):
		# A return GRN brings back material that was delivered.
		if is_return:
			weights[work_order]["delivered_weight"] -= weight
		else:
			weights[work_order]["received_weight"] += weight
	return {name: {key: flt(weight, 3) for key, weight in row.items()} for name, row in weights.items()}


def get_delivery_weights(work_orders):
	return frappe.db.sql(
		"""
		SELECT challan.work_order, SUM(item.stock_qty)
		FROM `tabYRP Delivery Challan` challan
		INNER JOIN `tabYRP Delivery Challan Item` item ON item.parent = challan.name
		WHERE challan.docstatus = 1 AND challan.work_order IN %(names)s AND item.stock_uom = 'Kg'
		GROUP BY challan.work_order
		""",
		{"names": work_orders},
	)


def get_receipt_weights(work_orders):
	return frappe.db.sql(
		"""
		SELECT receipt.against_id, receipt.is_return, SUM(item.stock_qty)
		FROM `tabYRP Goods Received Note` receipt
		INNER JOIN `tabYRP Goods Received Note Item` item ON item.parent = receipt.name
		WHERE receipt.docstatus = 1 AND receipt.against = 'YRP Work Order'
			AND receipt.against_id IN %(names)s AND item.stock_uom = 'Kg'
		GROUP BY receipt.against_id, receipt.is_return
		""",
		{"names": work_orders},
	)
