"""Server-owned Actual-Dia conversion projection for versioned cloth execution."""

from collections import defaultdict

import frappe
from frappe import _
from frappe.utils import flt
from yrp.yrp.doctype.yrp_item.yrp_item import get_parent_item
from yrp.yrp.doctype.yrp_work_order.yrp_work_order import get_variant_attributes

from essdee_yrp.cloth_execution import (
	get_row_execution_parameters,
	get_supported_execution_route,
	has_fabric_execution_key,
)
from essdee_yrp.essdee_yrp.doctype.sd_yrp_ipd_settings.sd_yrp_ipd_settings import (
	get_colour_attribute,
	get_dia_attribute,
)
from essdee_yrp.fabric_chain import get_fabric_steps

QTY_TOLERANCE = 0.000001


def get_default_knitting_grn_context(grn):
	"""Resolve the Lot and IPD for a standard Default Knitting GRN."""
	if grn.get("against") != "YRP Work Order" or not grn.get("against_id"):
		return None
	if any(
		grn.get(fieldname)
		for fieldname in ("is_return", "is_rework", "additional_grn", "includes_packing")
	):
		return None
	if not frappe.db.exists("YRP Work Order", grn.against_id):
		return None
	work_order = frappe.get_cached_doc("YRP Work Order", grn.against_id)
	if not (
		work_order.get("lot")
		and work_order.get("production_detail")
	):
		return None
	if not work_order.get("process_name") or work_order.process_name != _default_knitting_process():
		return None
	return frappe._dict(
		lot=work_order.lot,
		process_name=work_order.process_name,
		production_detail=work_order.production_detail,
		cloth_item=work_order.item,
		work_order=work_order.name,
	)


def lock_lot_for_default_knitting_grn(grn):
	"""Lock the qualifying Lot before Frappe locks the GRN parent."""
	context = get_default_knitting_grn_context(grn)
	if not context:
		return None
	locked_lot = grn.flags.get("cloth_execution_lot_locked")
	if locked_lot:
		if locked_lot != context.lot:
			frappe.throw(_("The locked cloth execution Lot no longer matches this GRN."))
		return context
	_lock_lot(context.lot)
	grn.flags.cloth_execution_lot_locked = context.lot
	return context


def _lock_lot(lot):
	frappe.db.sql(
		"SELECT name FROM `tabSD YRP Lot` WHERE name = %s FOR UPDATE",
		(lot,),
	)


def get_default_knitting_lots_for_grn_items(grn_item_names, *, for_update=False):
	"""Resolve Lot projections from the exact keyed GRN children being inspected."""
	grn_item_names = sorted(set(grn_item_names or []))
	if not grn_item_names:
		return []
	process_name = _default_knitting_process()
	if not process_name:
		return []
	lock_clause = "FOR UPDATE" if for_update else ""
	rows = frappe.db.sql(
		f"""
		SELECT item.name AS source_grn_item,
			wo.lot,
			wo.cloth_execution_version,
			receivable.additional_parameters
		FROM `tabYRP Goods Received Note Item` item
		JOIN `tabYRP Goods Received Note` grn
			ON grn.name = item.parent
			AND item.parenttype = 'YRP Goods Received Note'
		JOIN `tabYRP Work Order` wo ON wo.name = grn.against_id
		JOIN `tabYRP Work Order Receivables` receivable
			ON receivable.name = item.ref_docname
			AND receivable.parent = wo.name
			AND receivable.parenttype = 'YRP Work Order'
		WHERE item.name IN %(grn_items)s
			AND item.ref_doctype = 'YRP Work Order Receivables'
			AND grn.docstatus = 1
			AND grn.against = 'YRP Work Order'
			AND IFNULL(grn.is_return, 0) = 0
			AND IFNULL(grn.is_rework, 0) = 0
			AND IFNULL(grn.additional_grn, 0) = 0
			AND IFNULL(grn.includes_packing, 0) = 0
			AND wo.process_name = %(process_name)s
			AND IFNULL(wo.production_detail, '') != ''
			AND IFNULL(wo.lot, '') != ''
		ORDER BY item.name
		{lock_clause}
		""",
		{
			"grn_items": tuple(grn_item_names),
			"process_name": process_name,
		},
		as_dict=True,
	)
	return sorted({row.lot for row in rows if row.lot and _is_eligible_knitting_receipt(row)})


def lock_lots_for_default_knitting_grn_items(grn_item_names):
	"""Lock only Lots reached through the exact keyed GRN children."""
	lots = get_default_knitting_lots_for_grn_items(grn_item_names)
	if lots:
		frappe.db.sql(
			"SELECT name FROM `tabSD YRP Lot` "
			"WHERE name IN %(lots)s ORDER BY name FOR UPDATE",
			{"lots": tuple(lots)},
		)
	return lots


def rebuild_lot_fabric_conversions_for_grn(grn):
	context = get_default_knitting_grn_context(grn)
	if not context:
		return None
	locked_lot = grn.flags.get("cloth_execution_lot_locked")
	if not locked_lot:
		frappe.throw(
			_(
				"Cloth execution must lock the Lot before the GRN submit or cancel lifecycle begins."
			)
		)
	if locked_lot != context.lot:
		frappe.throw(_("The locked cloth execution Lot no longer matches this GRN."))
	return _rebuild_lot_fabric_conversions(
		locked_lot, already_locked=True
	)


@frappe.whitelist()
def rebuild_lot_fabric_conversions(lot):
	lot_doc = frappe.get_doc("SD YRP Lot", lot)
	lot_doc.check_permission("write")
	return _rebuild_lot_fabric_conversions(lot_doc.name)


def _rebuild_lot_fabric_conversions(lot, *, already_locked=False):
	if not already_locked:
		_lock_lot(lot)
	receipts = _fetch_default_knitting_receipts(lot)
	rows = build_conversion_rows(receipts, _default_knitting_process())
	_replace_conversion_rows(lot, rows)
	return {"lot": lot, "source_receipts": len(receipts), "conversions": len(rows)}


def _default_knitting_process():
	return frappe.db.get_single_value("SD YRP IPD Settings", "default_knitting_process")


def _default_received_type():
	return frappe.db.get_single_value("YRP Stock Settings", "default_received_type")


def _fetch_default_knitting_receipts(lot):
	"""Current-read eligible keyed physical receipt rows after the Lot lock."""
	process_name = _default_knitting_process()
	if not process_name:
		return []
	work_orders = frappe.db.sql(
		"""
		SELECT name, production_detail, item
		FROM `tabYRP Work Order`
		WHERE lot = %(lot)s
			AND process_name = %(process_name)s
			AND IFNULL(production_detail, '') != ''
		ORDER BY name
		FOR UPDATE
		""",
		{"lot": lot, "process_name": process_name},
		as_dict=True,
	)
	work_order_names = [row.name for row in work_orders]
	if not work_order_names:
		return []
	grn_names = frappe.db.sql(
		"""
		SELECT name
		FROM `tabYRP Goods Received Note`
		WHERE docstatus = 1
			AND against = 'YRP Work Order'
			AND against_id IN %(work_orders)s
			AND IFNULL(is_return, 0) = 0
			AND IFNULL(is_rework, 0) = 0
			AND IFNULL(additional_grn, 0) = 0
			AND IFNULL(includes_packing, 0) = 0
		ORDER BY name
		FOR UPDATE
		""",
		{"work_orders": tuple(work_order_names)},
		pluck="name",
	)
	if not grn_names:
		return []
	rows = frappe.db.sql(
		"""
		SELECT grn.name AS source_grn,
			item.name AS source_grn_item,
			item.item_variant AS actual_item,
			item.stock_qty,
			item.quantity,
			item.conversion_factor,
			item.uom,
			item.stock_uom,
			item.received_type,
			wo.production_detail,
			wo.cloth_execution_version,
			wo.item AS cloth_item,
			receivable.item_variant AS planned_item,
			receivable.qty AS planned_qty,
			receivable.fabric_reference_variant AS route_item,
			receivable.additional_parameters
		FROM `tabYRP Goods Received Note` grn
		JOIN `tabYRP Work Order` wo ON wo.name = grn.against_id
		JOIN `tabYRP Goods Received Note Item` item
			ON item.parent = grn.name
			AND item.parenttype = 'YRP Goods Received Note'
		JOIN `tabYRP Work Order Receivables` receivable
			ON receivable.name = item.ref_docname
			AND receivable.parent = wo.name
		WHERE grn.name IN %(grn_names)s
			AND item.ref_doctype = 'YRP Work Order Receivables'
		ORDER BY grn.name, item.idx, item.name
		FOR UPDATE
		""",
		{"grn_names": tuple(grn_names)},
		as_dict=True,
	)
	default_received_type = _default_received_type()
	from essdee_yrp.fabric_source import (
		_accepted_inspection_adjustments,
		_normalise_accepted_receipts,
	)

	keyed_rows = [row for row in rows if _is_eligible_knitting_receipt(row)]
	rows = _normalise_accepted_receipts(
		keyed_rows,
		_accepted_inspection_adjustments(keyed_rows, for_update=True),
		default_received_type=default_received_type,
	)
	result = []
	for row in rows:
		parameters = get_row_execution_parameters(row)
		execution_key = parameters.get("fabric_execution_key")
		quantity = flt(row.stock_qty, 6)
		if quantity <= QTY_TOLERANCE:
			continue
		row.fabric_execution_key = execution_key
		row.received_type = default_received_type
		row.stock_qty = quantity
		result.append(row)
	return result


def _is_eligible_knitting_receipt(row):
	return row.get("cloth_execution_version") != 1 or bool(row.get("fabric_execution_key")) or has_fabric_execution_key(row)


def build_conversion_rows(receipts, default_process):
	"""Project keyed physical Knitting receipts through Dyeing and Washing."""
	groups = {}
	for row in receipts or []:
		if not _is_eligible_knitting_receipt(row) or flt(row.get("stock_qty"), 6) <= QTY_TOLERANCE:
			continue
		is_stage_projection = bool(row.get("cloth_execution_version") == 1 and row.get("fabric_execution_key"))
		key = (
			is_stage_projection,
			row.get("production_detail"),
			row.get("route_item") or "",
			row.get("planned_item"),
			row.get("actual_item"),
			row.get("received_type") or "",
			row.get("stock_uom") or row.get("uom") or "",
		)
		group = groups.setdefault(
			key,
			frappe._dict(
				is_stage_projection=is_stage_projection,
				default_process=default_process,
				production_detail=row.get("production_detail"),
				route_item=row.get("route_item"),
				planned_item=row.get("planned_item"),
				actual_item=row.get("actual_item"),
				received_type=row.get("received_type"),
				stock_uom=row.get("stock_uom") or row.get("uom"),
				stock_qty=0.0,
				source_grns=set(),
			),
		)
		group.stock_qty += flt(row.get("stock_qty"), 6)
		if row.get("source_grn"):
			group.source_grns.add(row.source_grn)

	projected = []
	for group in groups.values():
		ipd = frappe.get_cached_doc("YRP Item Production Detail", group.production_detail)
		for row in _project_receipt_group(group, ipd):
			row["source_grn_count"] = len(group.source_grns)
			projected.append(row)
	return _aggregate_conversion_rows(projected, default_process)


def _project_receipt_group(group, ipd):
	route = get_supported_execution_route(ipd)
	_validate_knitting_variance(group.planned_item, group.actual_item)
	base = {
		"production_detail": group.production_detail,
		"route_item": group.get("route_item"),
		"knitting_planned_item": group.planned_item,
		"knitting_actual_item": group.actual_item,
		"received_type": group.get("received_type"),
		"stock_uom": group.get("stock_uom"),
		"actual_quantity": flt(group.stock_qty, 6),
	}
	if not route or not group.get("is_stage_projection"):
		return [{
			**base,
			"process_name": group.get("default_process") or _default_knitting_process(),
			"process_stage_index": 0,
			"planned_item": group.planned_item,
			"actual_item": group.actual_item,
		}]
	branches = [(group.planned_item, group.actual_item)]
	rows = []
	for role, step in sorted(route.items(), key=lambda value: value[1]["position"]):
		if role != "knitting":
			branches = _project_branches(ipd, step, group.get("route_item"), branches)
		rows.extend(
			{
				**base,
				"process_name": step["process_name"],
				"process_stage_index": step["position"],
				"planned_item": planned_item,
				"actual_item": actual_item,
			}
			for planned_item, actual_item in branches
		)
	return rows


def _project_branches(ipd, step, route_item, branches):
	"""Carry every (planned, actual) branch through one step; a colour split fans out."""
	projected = []
	for planned_item, actual_item in branches:
		projected.extend(_project_stage_items(ipd, step, route_item, planned_item, actual_item))
	return list(dict.fromkeys(projected))


def _project_stage_items(ipd, step, route_item, planned_item, actual_item):
	"""Return every (planned, actual) output the planned item can become at this step."""
	if step.get("shape") == "identity":
		return [(planned_item, actual_item)]
	planned_state = _item_state(planned_item)
	outputs = _stage_output_pairs(ipd, step, route_item, planned_state, _item_state(actual_item))
	if outputs:
		return outputs
	from essdee_yrp.fabric_plan import _route_bypasses_step

	if _route_bypasses_step(ipd, step, route_item, planned_state["attrs"].items()):
		return [(planned_item, actual_item)]
	frappe.throw(
		_("IPD {0} route cannot project {1} through process {2}.").format(
			ipd.name, planned_item, step["process_name"]
		)
	)


def _stage_output_pairs(ipd, step, route_item, planned_state, actual_state):
	from essdee_yrp.api.work_order import _matrix_qty_rows, _resolve_variant, _step_kind
	from essdee_yrp.fabric_source import _matches_input

	rows = _matrix_qty_rows(ipd, step["process_name"], _step_kind(ipd, step))
	exact = [row for row in rows if (row.get("reference_item_variant") or "") == (route_item or "")]
	generic = [row for row in rows if not row.get("reference_item_variant")]
	rows = (exact or generic) if route_item else (generic or rows)
	outputs = []
	for row in rows:
		matches = [spec for spec in row.get("input_specs") or [] if _matches_input(planned_state, spec)]
		if not matches:
			continue
		planned_attrs = dict(row.get("out_attrs") or {})
		actual_attrs = _project_output_attributes(
			actual_state["attrs"], matches[0].get("attrs") or {}, planned_attrs
		)
		output_item = row.get("output_item") or planned_state["item"]
		outputs.append(
			(_resolve_variant(output_item, planned_attrs), _resolve_variant(output_item, actual_attrs))
		)
	return list(dict.fromkeys(outputs))


def _project_output_attributes(actual_attrs, planned_input_attrs, planned_output_attrs):
	result = dict(planned_output_attrs or {})
	for attribute, actual_value in (actual_attrs or {}).items():
		if attribute not in planned_input_attrs:
			if attribute not in result:
				result[attribute] = actual_value
			continue
		if planned_output_attrs.get(attribute) == planned_input_attrs.get(attribute):
			result[attribute] = actual_value
	return result


def _item_state(item_code):
	return {
		"variant": item_code,
		"item": get_parent_item(item_code),
		"attrs": get_variant_attributes(item_code),
	}


def _validate_knitting_variance(planned_item, actual_item):
	planned = _item_state(planned_item)
	actual = _item_state(actual_item)
	if planned["item"] != actual["item"]:
		frappe.throw(
			_("Actual knitting Item {0} must use planned Item template {1}.").format(
				actual_item, planned["item"]
			)
		)
	if not planned["attrs"].get(get_dia_attribute()):
		frappe.throw(_("Planned knitting Item {0} has no Dia.").format(planned_item))
	if not actual["attrs"].get(get_dia_attribute()):
		frappe.throw(_("Actual knitting Item {0} has no Dia.").format(actual_item))
	for attribute in set(planned["attrs"]) | set(actual["attrs"]):
		if attribute == get_dia_attribute():
			continue
		if planned["attrs"].get(attribute) != actual["attrs"].get(attribute):
			frappe.throw(
				_("Knitting conversion {0} -> {1} changes {2}; only Dia may vary.").format(
					planned_item, actual_item, attribute
				)
			)


def _aggregate_conversion_rows(rows, default_process):
	grouped = {}
	for row in rows:
		key = tuple(
			row.get(fieldname) or ""
			for fieldname in (
				"process_name",
				"planned_item",
				"actual_item",
				"production_detail",
				"route_item",
				"knitting_planned_item",
				"knitting_actual_item",
				"process_stage_index",
				"received_type",
				"stock_uom",
			)
		)
		value = grouped.setdefault(key, {**row, "actual_quantity": 0.0, "source_grn_count": 0})
		value["actual_quantity"] += flt(row.get("actual_quantity"), 6)
		value["source_grn_count"] += int(row.get("source_grn_count") or 0)
	return sorted(
		grouped.values(),
		key=lambda row: (
			row.get("production_detail") or "",
			row.get("process_stage_index") or 0,
			row.get("planned_item") or "",
			row.get("actual_item") or "",
		),
	)


def _replace_conversion_rows(lot, rows):
	frappe.db.delete(
		"SD YRP Lot Fabric Conversion",
		{
			"parent": lot,
			"parenttype": "SD YRP Lot",
			"parentfield": "lot_fabric_conversions",
		},
	)
	for index, values in enumerate(rows, 1):
		row = frappe.new_doc("SD YRP Lot Fabric Conversion")
		row.parent = lot
		row.parenttype = "SD YRP Lot"
		row.parentfield = "lot_fabric_conversions"
		row.idx = index
		row.update(values)
		row.db_insert()


@frappe.whitelist()
def get_lot_fabric_substitutions(lot, process_name=None, production_detail=None):
	lot_doc = frappe.get_doc("SD YRP Lot", lot)
	lot_doc.check_permission("read")
	return build_lot_fabric_substitutions(
		lot_doc,
		process_name=process_name,
		production_detail=production_detail,
	)


def build_lot_fabric_substitutions(
	lot, *, process_name=None, production_detail=None
):
	lot_doc = frappe.get_doc("SD YRP Lot", lot) if isinstance(lot, str) else lot
	selected = _selected_terminal_steps(
		lot_doc,
		process_name=process_name,
		production_detail=production_detail,
	)
	selected_keys = {
		(row["production_detail"], row["process_name"])
		for row in selected
	}
	groups = {}
	for row in lot_doc.get("lot_fabric_conversions") or []:
		key = (row.get("production_detail"), row.get("process_name"))
		if key not in selected_keys:
			continue
		if (
			row.get("received_type") or _default_received_type()
		) != _default_received_type():
			continue
		from_item = row.get("planned_item")
		to_item = row.get("actual_item")
		if (
			not from_item
			or not to_item
			or flt(row.get("actual_quantity")) <= QTY_TOLERANCE
		):
			continue
		group_key = (row.get("production_detail"), from_item)
		group = groups.setdefault(group_key, {
			"from_item_variant": from_item,
			"production_detail": row.get("production_detail"),
			"processes": set(),
			"actual": defaultdict(float),
		})
		group["processes"].add(row.get("process_name"))
		group["actual"][to_item] += flt(row.get("actual_quantity"))

	mappings = []
	for (_ipd, from_item), group in sorted(groups.items()):
		actual_rows = []
		for to_item, quantity in sorted(group["actual"].items()):
			state = _item_state(to_item)
			actual_rows.append({
				"item_variant": to_item,
				"dia": state["attrs"].get(get_dia_attribute()),
				"colour": state["attrs"].get(get_colour_attribute()),
				"received_qty": flt(quantity, 3),
			})
		actual_variants = {row["item_variant"] for row in actual_rows}
		mappings.append({
			"from_item_variant": from_item,
			"production_detail": group["production_detail"],
			"process_name": ", ".join(
				sorted(p for p in group["processes"] if p)
			),
			"planned": [],
			"actual": actual_rows,
			"planned_qty": flt(
				sum(row["received_qty"] for row in actual_rows), 3
			),
			"received_qty": flt(
				sum(row["received_qty"] for row in actual_rows), 3
			),
			"is_substituted": (
				actual_variants != {from_item} or len(actual_rows) > 1
			),
		})
	return {
		"lot": lot_doc.name,
		"process_name": process_name,
		"production_detail": production_detail,
		"mappings": mappings,
		"unmapped_receipts": [],
	}


def _terminal_conversion_rows(rows, *, final_fabric_step=False):
	"""Select each IPD's recorded or final fabric stage before receipt eligibility."""
	terminal = {}
	for row in rows:
		ipd = row.get("production_detail")
		if final_fabric_step:
			if ipd not in terminal:
				steps = get_fabric_steps(frappe.get_cached_doc("YRP Item Production Detail", ipd))
				terminal[ipd] = steps[-1]["position"] if steps else 0
		else:
			terminal[ipd] = max(terminal.get(ipd, -1), row.get("process_stage_index") or 0)
	return [
		row for row in rows
		if (row.get("process_stage_index") or 0) == terminal[row.get("production_detail")]
	]


def _selected_terminal_steps(lot_doc, *, process_name=None, production_detail=None):
	rows = lot_doc.get("lot_fabric_conversions") or []
	if not process_name:
		rows = _terminal_conversion_rows(rows)
	keys = {
		(row.get("production_detail"), row.get("process_name"))
		for row in rows
		if (not production_detail or row.get("production_detail") == production_detail)
		and (not process_name or row.get("process_name") == process_name)
	}
	return [{"production_detail": ipd, "process_name": process} for ipd, process in keys]


def substitution_index(lot):
	"""Index default receipts from each cloth IPD's terminal conversion stage."""
	rows = frappe.get_all(
		"SD YRP Lot Fabric Conversion",
		filters={"parent": lot, "parenttype": "SD YRP Lot", "parentfield": "lot_fabric_conversions"},
		fields=["production_detail", "process_stage_index", "planned_item", "actual_item", "actual_quantity", "received_type"],
	)
	quantities = defaultdict(lambda: defaultdict(float))
	received_type = _default_received_type()
	for row in _terminal_conversion_rows(rows, final_fabric_step=True):
		if (row["received_type"] != received_type
			or flt(row["actual_quantity"]) <= QTY_TOLERANCE):
			continue
		quantities[row["planned_item"]][row["actual_item"]] += flt(row["actual_quantity"])
	return {
		planned: {"actual": [
			{"item_variant": item, "dia": get_variant_attributes(item).get(get_dia_attribute()),
				"received_qty": flt(quantity, 6)}
			for item, quantity in sorted(actual.items())
		]}
		for planned, actual in quantities.items()
	}
