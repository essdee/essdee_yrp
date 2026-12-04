import frappe
from frappe import _
from frappe.utils import flt, now_datetime

from essdee_yrp.api.work_order import get_fabric_calculate_context
from essdee_yrp.bulk_work_order import create_calculated_work_order, new_work_order
from essdee_yrp.garment_work_order import get_garment_calculate_context
from essdee_yrp.wo_assignment.grid import CLOSED, FABRIC, OPEN, WO_CREATED, cell_key, is_assignable
from essdee_yrp.wo_assignment.process_cost import ensure_line_process_cost

ASSIGNMENT = "SD YRP Work Order Assignment"
ASSIGNMENT_LOT = "SD YRP Work Order Assignment Lot"
BULK_WORK_ORDER = "SD YRP Bulk Work Order"
HEADER_FIELDS = {
	"wo_date": "WO Date",
	"source_location": "Delivery Location",
	"planned_start_date": "Planned Start Date",
	"planned_end_date": "Planned End Date",
	"expected_delivery_date": "Expected Delivery Date",
}


def get_status(doc):
	"""Parent status derived from its lines."""
	if doc.docstatus != 1:
		return "Draft" if doc.docstatus == 0 else "Cancelled"
	statuses = {line.line_status for line in doc.lots}
	if OPEN in statuses:
		return OPEN
	return WO_CREATED if WO_CREATED in statuses else CLOSED


def get_submitted(name, permission="write"):
	"""The submitted assignment, row-locked so two users cannot act on the same line at once."""
	frappe.db.get_value(ASSIGNMENT, name, "name", for_update=True)
	doc = frappe.get_doc(ASSIGNMENT, name)
	doc.check_permission(permission)
	if doc.docstatus != 1:
		frappe.throw(_("Submit Work Order Assignment {0} first.").format(name))
	return doc


def get_line(doc, lot_row):
	line = next((line for line in doc.lots if line.name == lot_row), None)
	if not line:
		frappe.throw(_("Lot row {0} is not in {1}.").format(lot_row, doc.name))
	return line


def update_line(doc, line, values, comment=None):
	"""Write line fields on the submitted assignment, then its derived status."""
	line.db_set(values, update_modified=False)
	doc.db_set("status", get_status(doc))
	if comment:
		doc.add_comment("Info", comment)


def work_order_header(doc, values):
	values = frappe._dict(frappe.parse_json(values) if isinstance(values, str) else values or {})
	missing = [_(label) for fieldname, label in HEADER_FIELDS.items() if not values.get(fieldname)]
	if missing:
		frappe.throw(_("Set {0}.").format(", ".join(missing)))
	header = frappe._dict({fieldname: values.get(fieldname) for fieldname in HEADER_FIELDS})
	header.update(supplier=doc.supplier, process_name=doc.process_name)
	if "submit_delivery_challans" in values:
		header.submit_delivery_challans = 1 if values.get("submit_delivery_challans") else 0
	return header


def create_work_order(assignment, lot_row, values):
	"""Draft YRP Work Order for one Open line, calculated from its assigned cells."""
	doc = get_submitted(assignment)
	frappe.has_permission("YRP Work Order", ptype="create", throw=True)
	line = get_line(doc, lot_row)
	if line.line_status != OPEN:
		frappe.throw(
			_("Lot {0} is {1}; only an Open line gets a new Work Order.").format(line.lot, line.line_status)
		)
	header = work_order_header(doc, values)
	cost = ensure_line_process_cost(header, line)
	row = frappe._dict(
		lot=line.lot,
		item=line.item,
		production_detail=line.production_detail,
		calc_kind=doc.calc_kind,
		calc_input=frappe.as_json(build_calc_input(doc, line)),
		wo_assignment=doc.name,
		assignment_lot=line.name,
	)
	work_order = create_calculated_work_order(header, row)
	update_line(
		doc,
		line,
		{
			"line_status": WO_CREATED,
			"work_order": work_order.name,
			"bulk_work_order": None,
			"process_cost": cost,
		},
		_("Work Order {0} created (Draft) for {1} ({2}).").format(work_order.name, line.lot, line.item),
	)
	return work_order.name


def create_bulk_work_order(assignment, values):
	"""Draft Bulk Work Order with one calculated lot row per Open line."""
	doc = get_submitted(assignment)
	frappe.has_permission(BULK_WORK_ORDER, ptype="create", throw=True)
	lines = [line for line in doc.lots if line.line_status == OPEN]
	if not lines:
		frappe.throw(_("{0} has no Open lots.").format(doc.name))
	header = work_order_header(doc, values)
	costs = {line.name: ensure_line_process_cost(header, line) for line in lines}
	bulk = frappe.new_doc(BULK_WORK_ORDER)
	bulk.update(header)
	for line in lines:
		calc_input = frappe.as_json(build_calc_input(doc, line))
		bulk.append(
			"lots",
			{
				"lot": line.lot,
				"item": line.item,
				"production_detail": line.production_detail,
				"calc_input": calc_input,
			},
		)
	bulk.insert()
	for line in lines:
		line_values = {"line_status": WO_CREATED, "bulk_work_order": bulk.name, "work_order": None}
		update_line(doc, line, {**line_values, "process_cost": costs[line.name]})
	lots = ", ".join(f"{line.lot} ({line.item})" for line in lines)
	doc.add_comment("Info", _("Bulk Work Order {0} created (Draft) for {1}.").format(bulk.name, lots))
	return bulk.name


def close_lines(assignment, lot_rows, reason):
	"""Manual close by the Merchandising Manager role; a linked draft Work Order is left as is."""
	reason = (reason or "").strip()
	if not reason:
		frappe.throw(_("Enter a reason to close."))
	role = frappe.db.get_single_value("SD YRP MRP Settings", "merchandising_manager_role")
	if not role or role not in frappe.get_roles():
		frappe.throw(
			_("Only {0} can close Work Order Assignment lines.").format(
				role or _("the Merchandising Manager role")
			),
			frappe.PermissionError,
		)
	doc = get_submitted(assignment, "read")
	lines = [get_line(doc, name) for name in lot_rows or []]
	if not lines:
		frappe.throw(_("Select the lots to close."))
	values = {
		"line_status": CLOSED,
		"closed_by": frappe.session.user,
		"closed_on": now_datetime(),
		"close_reason": reason,
	}
	for line in lines:
		if not line.close_reason:
			update_line(doc, line, values)
	doc.add_comment("Info", _("Closed {0}: {1}").format(", ".join(line.lot for line in lines), reason))


def build_calc_input(doc, line):
	"""The Calculate input the popup would store: assigned cells at their quantity, others left out."""
	selected = {
		cell_key(item.as_dict()): flt(item.quantity, 3) for item in doc.items if item.lot_row == line.name
	}
	header = frappe._dict(process_name=doc.process_name, supplier=doc.supplier)
	work_order = new_work_order(
		header, frappe._dict(lot=line.lot, item=line.item, production_detail=line.production_detail)
	)
	if doc.calc_kind == FABRIC:
		return build_fabric_input(get_fabric_calculate_context(work_order), selected)
	context = get_garment_calculate_context(work_order)
	return {
		"rows": [
			{"source_row": row["source_row"], "qty": selected[row["item_variant"]]}
			for row in context["rows"]
			if selected.get(row["item_variant"])
		]
	}


def build_fabric_input(context, selected):
	"""Mirrors the popup's buildFabricPayload for the selected rows (fabricCalculate.js)."""
	colour, dia = (
		(context.get("attributes") or {}).get("colour") or "Colour",
		(context.get("attributes") or {}).get("dia") or "Dia",
	)
	rows, used = [], set()
	for row in context.get("rows") or []:
		entries = []
		for qty_row in row.get("qty_rows") or []:
			attrs = qty_row.get("target_attrs") or qty_row.get("out_attrs") or {}
			key = cell_key(
				{
					"reference_item_variant": qty_row.get("reference_item_variant"),
					"colour": attrs.get(colour),
					"dia": attrs.get(dia),
				}
			)
			if not selected.get(key) or key in used or not is_assignable(qty_row):
				continue
			used.add(key)
			entries.append(fabric_entry(row, qty_row, selected[key]))
		if entries:
			rows.append(
				{
					"fabric_row": row["fabric_row"],
					"colour": fabric_row_colour(row),
					"yarn_qty": legacy_yarn_qty(row, entries),
					"entries": entries,
				}
			)
	source = (context.get("source_process") or {}).get("value") or next(
		(option["value"] for option in context.get("source_process_options") or []), None
	)
	return {"source_process": source, "rows": rows}


def fabric_entry(row, qty_row, qty):
	entry = {
		"key": qty_row["key"],
		"matrix_key": qty_row.get("matrix_key") or qty_row["key"],
		"out_attrs": qty_row.get("out_attrs"),
		"qty": flt(qty, 2),
	}
	colour = qty_row.get("knit_colour") or (row.get("greige_colour") if is_multi_colour(row) else None)
	if colour:
		entry["colour"] = colour
	if qty_row.get("source_item_variant"):
		entry["source_item_variant"] = qty_row["source_item_variant"]
	if row.get("manual_io"):
		entry["inputs"] = [
			{"key": option["key"], "qty": flt(qty * flt(option.get("qty_per_output")), 2)}
			for option in qty_row.get("knitting_inputs") or []
		]
	return entry


def is_multi_colour(row):
	options = row.get("colour_options") or []
	return (
		row.get("kind") == "knitting"
		and not row.get("reference_routed")
		and row.get("has_colour")
		and 0 < len(options) <= 6
	)


def fabric_row_colour(row):
	if row.get("kind") != "knitting" or not row.get("has_colour") or is_multi_colour(row):
		return None
	needs = not row.get("reference_routed") or any(
		not qty_row.get("knit_colour") for qty_row in row.get("qty_rows") or []
	)
	return (row.get("greige_colour") or None) if needs else None


def legacy_yarn_qty(row, entries):
	if (
		row.get("kind") != "knitting"
		or row.get("manual_io")
		or row.get("reference_routed")
		or len(row.get("yarns") or []) > 1
	):
		return None
	return flt(sum(entry["qty"] for entry in entries) / (flt(row.get("ratio")) or 1), 3)


def get_linked_line(work_order):
	name = work_order.get("sd_yrp_wo_assignment_lot")
	if not name:
		return None
	return frappe.db.get_value(
		ASSIGNMENT_LOT,
		name,
		["name", "parent", "lot", "line_status", "work_order", "bulk_work_order", "close_reason"],
		as_dict=True,
	)


def reopen(line, comment=None):
	"""Back to Open with links cleared; a manually closed line only loses its links."""
	doc = frappe.get_doc(ASSIGNMENT, line.parent)
	row = get_line(doc, line.name)
	values = {"work_order": None, "bulk_work_order": None, "process_cost": None}
	if not row.close_reason:
		values["line_status"] = OPEN
	update_line(doc, row, values, comment)


def is_line_work_order(line, work_order):
	"""The line's own draft Work Order, or one its draft Bulk Work Order is creating now."""
	if line.work_order:
		return line.work_order == work_order.name
	return (
		bool(line.bulk_work_order)
		and line.lot == work_order.lot
		and frappe.db.get_value(BULK_WORK_ORDER, line.bulk_work_order, "docstatus") == 1
	)


def on_work_order_submit(work_order, method=None):
	line = get_linked_line(work_order)
	if not line or not is_line_work_order(line, work_order):
		return
	doc = frappe.get_doc(ASSIGNMENT, line.parent)
	if doc.docstatus != 1:
		return
	if (work_order.supplier, work_order.process_name) != (doc.supplier, doc.process_name):
		reopen(
			line,
			_("{0} is for another Supplier or Process; {1} reopened.").format(
				work_order.name, work_order.lot
			),
		)
		return
	values = {"work_order": work_order.name}
	if line.line_status != CLOSED:
		values["line_status"] = CLOSED
	comment = _("{0} submitted; {1} closed.").format(work_order.name, work_order.lot)
	update_line(doc, get_line(doc, line.name), values, comment)


def on_work_order_cancel(work_order, method=None):
	line = get_linked_line(work_order)
	if line and line.work_order == work_order.name:
		reopen(line, _("{0} cancelled; {1} reopened.").format(work_order.name, work_order.lot))


def on_work_order_trash(work_order, method=None):
	line = get_linked_line(work_order)
	if line and line.work_order == work_order.name and work_order.docstatus == 0:
		reopen(line, _("{0} deleted; {1} reopened.").format(work_order.name, work_order.lot))


def get_bulk_lines(bulk_name):
	return frappe.get_all(
		ASSIGNMENT_LOT,
		filters={"bulk_work_order": bulk_name, "parenttype": ASSIGNMENT},
		fields=["name", "parent", "lot", "production_detail", "line_status", "work_order", "close_reason"],
	)


def link_bulk_rows(bulk):
	"""Each lot row of a Bulk Work Order carries its assignment line into the Work Order it creates."""
	lines = {(line.lot, line.production_detail): line for line in get_bulk_lines(bulk.name)}
	for row in bulk.lots:
		line = lines.get((row.lot, row.production_detail))
		row.wo_assignment, row.assignment_lot = (line.parent, line.name) if line else (None, None)


def sync_bulk_lines(bulk):
	"""A lot row removed from a draft Bulk Work Order reopens its line."""
	rows = {(row.lot, row.production_detail) for row in bulk.lots}
	for line in get_bulk_lines(bulk.name):
		if not line.work_order and (line.lot, line.production_detail) not in rows:
			reopen(line, _("{0} no longer has {1}; reopened.").format(bulk.name, line.lot))


def release_bulk_lines(bulk):
	"""Deleted or cancelled Bulk Work Order: lines still waiting on it reopen."""
	for line in get_bulk_lines(bulk.name):
		if not line.work_order:
			reopen(line, _("{0} removed; {1} reopened.").format(bulk.name, line.lot))
