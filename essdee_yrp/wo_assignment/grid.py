import frappe
from frappe import _
from frappe.utils import flt

from essdee_yrp.api.work_order import _get_work_order_selection_context, get_fabric_calculate_context
from essdee_yrp.bulk_work_order import new_work_order
from essdee_yrp.garment_work_order import get_garment_calculate_context

FABRIC = "Fabric"
GARMENT = "Garment"
OPEN = "Open"
WO_CREATED = "WO Created"
CLOSED = "Closed"
TAKEN_BY_WORK_ORDER = "WO"
TAKEN_BY_ASSIGNMENT = "Assigned"
CELL_FIELDS = ("colour", "dia", "size", "reference_item_variant", "item_variant", "knit_colour", "knit_dia")


def get_calc_kind(process_name):
	"""Fabric for cloth processes (colour × dia in Kg), else Garment (colour × size in Pcs)."""
	return FABRIC if frappe.get_cached_value("YRP Process", process_name, "is_cloth_process") else GARMENT


def get_uom(kind):
	return "Kg" if kind == FABRIC else "Pcs"


def cell_key(cell):
	"""One assignable cell: the finished cloth variant (Fabric) or the garment variant (Garment)."""
	cell = frappe._dict(cell)
	return (
		cell.item_variant
		or cell.reference_item_variant
		or "|".join((cell.colour or "", cell.dia or "", cell.size or ""))
	)


def cell_fields(cell):
	return {fieldname: cell.get(fieldname) or None for fieldname in CELL_FIELDS}


def get_lot_grid(lot, process_name, assignment=None):
	"""Every Item / IPD the Lot offers for the Process, each with its cells and what already holds them."""
	options = _get_work_order_selection_context(lot, process_name)["options"]
	kind = get_calc_kind(process_name)
	taken = get_taken_cells(lot, process_name, assignment)
	return {
		"lot": lot,
		"lot_item": frappe.db.get_value("SD YRP Lot", lot, "item"),
		"kind": kind,
		"uom": get_uom(kind),
		"fabrics": [get_option_grid(lot, process_name, option, kind, taken) for option in options],
	}


def get_production_detail_grid(lot, process_name, production_detail, assignment=None):
	options = _get_work_order_selection_context(lot, process_name)["options"]
	option = next((option for option in options if option["production_detail"] == production_detail), None)
	if not option:
		frappe.throw(
			_("Lot {0} has no Item Production Detail {1} for Process {2}.").format(
				lot, production_detail, process_name
			)
		)
	taken = get_taken_cells(lot, process_name, assignment)
	return get_option_grid(lot, process_name, option, get_calc_kind(process_name), taken)


def get_option_grid(lot, process_name, option, kind, taken):
	header = frappe._dict(process_name=process_name)
	row = frappe._dict(lot=lot, item=option["item"], production_detail=option["production_detail"])
	work_order = new_work_order(header, row)
	cells, cols = get_fabric_cells(work_order) if kind == FABRIC else get_garment_cells(work_order)
	for cell in cells:
		mark_taken(cell, taken.get((option["production_detail"], cell["key"])))
	return {
		"item": option["item"],
		"production_detail": option["production_detail"],
		"row_label": _("Colour"),
		"col_label": _("Dia") if kind == FABRIC else _("Size"),
		"uom": get_uom(kind),
		"rows": list(dict.fromkeys(cell["row"] for cell in cells)),
		"cols": cols,
		"cells": cells,
	}


def mark_taken(cell, held):
	"""Other open assignments hold part of the cell; it is taken only when nothing remains."""
	cell.update(taken=False, taken_kind=None, taken_by=None, taken_supplier=None, held=0)
	if held:
		cell["held"] = held["quantity"]
		cell["remaining"] = flt(cell["remaining"] - held["quantity"], 3)
	if cell["program"] > 0 and cell["remaining"] <= 0:
		cell.update(taken=True, taken_kind=TAKEN_BY_ASSIGNMENT if held else TAKEN_BY_WORK_ORDER)
		if held:
			cell.update(taken_by=", ".join(held["assignments"]), taken_supplier=", ".join(held["suppliers"]))


def get_fabric_cells(work_order):
	"""Colour × dia cells from the Calculate popup rows; remaining is its balance (program − ordered)."""
	context = get_fabric_calculate_context(work_order)
	attributes = context.get("attributes") or {}
	colour, dia = attributes.get("colour") or "Colour", attributes.get("dia") or "Dia"
	cells = {}
	for row in context.get("rows") or []:
		for qty_row in row.get("qty_rows") or []:
			if not is_assignable(qty_row):
				continue
			attrs = qty_row.get("target_attrs") or qty_row.get("out_attrs") or {}
			cell = {
				"colour": attrs.get(colour) or "",
				"dia": attrs.get(dia) or "",
				"reference_item_variant": qty_row.get("reference_item_variant"),
				"knit_colour": qty_row.get("knit_colour"),
				"knit_dia": qty_row.get("knit_dia"),
				"program": flt(qty_row.get("program", qty_row.get("plan")), 3),
				"ordered": flt(qty_row.get("ordered"), 3),
				"remaining": get_fabric_remaining(qty_row),
			}
			cell.update(key=cell_key(cell), row=cell["colour"] or _("No Colour"), col=cell["dia"])
			cells.setdefault(cell["key"], cell)
	cols = sorted({cell["col"] for cell in cells.values()}, key=dia_sort_key)
	return list(cells.values()), cols


def is_assignable(qty_row):
	"""Many-to-one alternatives and source-GRN Actual Dia copies are picked in the Calculate popup, not here."""
	return not qty_row.get("is_alternative") and not qty_row.get("source_item_variant")


def get_fabric_remaining(qty_row):
	if "balance" in qty_row:
		return flt(qty_row["balance"], 3)
	plan = flt(qty_row.get("plan"))
	return flt(max(plan - flt(qty_row.get("ordered")), 0), 3) if plan else 0


def dia_sort_key(value):
	number = (value or "").split(" ")[0]
	try:
		return (0, float(number), value)
	except ValueError:
		return (1, 0, value)


def get_garment_cells(work_order):
	"""Colour × size cells from the Lot Order Details the Calculate Items popup lists."""
	context = get_garment_calculate_context(work_order)
	primary = context.get("primary_attribute")
	order = context.get("display_attributes") or []
	cells = []
	for row in context.get("rows") or []:
		attrs = row.get("attributes") or {}
		keys = sorted(
			(key for key in attrs if key != primary),
			key=lambda key: (order.index(key) if key in order else len(order), key),
		)
		colour = " · ".join(str(attrs[key]) for key in keys if attrs[key])
		quantity = flt(row.get("qty"), 3)
		cell = {"colour": colour, "size": attrs.get(primary) or "", "item_variant": row.get("item_variant")}
		cell.update(program=quantity, ordered=0, remaining=quantity, source_row=row.get("source_row"))
		cell.update(key=cell_key(cell), row=colour or _("No Colour"), col=cell["size"])
		cells.append(cell)
	present = {cell["col"] for cell in cells}
	cols = [value for value in context.get("primary_values") or [] if value in present]
	cols += [value for value in dict.fromkeys(cell["col"] for cell in cells) if value not in cols]
	return cells, cols


def get_taken_cells(lot, process_name, assignment=None):
	"""Quantity other submitted assignments still hold: lines waiting for a Work Order.

	A draft or submitted Work Order already counts in the cell's ordered quantity, so its line is left out.
	"""
	rows = frappe.db.sql(
		"""
		SELECT item.production_detail, item.colour, item.dia, item.size,
			item.reference_item_variant, item.item_variant, item.quantity,
			parent.name AS assignment, parent.supplier
		FROM `tabSD YRP Work Order Assignment Item` item
		JOIN `tabSD YRP Work Order Assignment Lot` line ON line.name = item.lot_row
		JOIN `tabSD YRP Work Order Assignment` parent ON parent.name = item.parent
		WHERE parent.docstatus = 1 AND parent.process_name = %(process_name)s
			AND item.lot = %(lot)s AND parent.name != %(assignment)s
			AND (line.line_status = %(open)s
				OR (line.line_status = %(created)s AND IFNULL(line.work_order, '') = ''))
		""",
		{
			"lot": lot,
			"process_name": process_name,
			"assignment": assignment or "",
			"open": OPEN,
			"created": WO_CREATED,
		},
		as_dict=True,
	)
	taken = {}
	for row in rows:
		held = taken.setdefault(
			(row.production_detail, cell_key(row)), {"quantity": 0, "assignments": [], "suppliers": []}
		)
		held["quantity"] = flt(held["quantity"] + flt(row.quantity), 3)
		for field, value in (("assignments", row.assignment), ("suppliers", row.supplier)):
			if value not in held[field]:
				held[field].append(value)
	return taken
