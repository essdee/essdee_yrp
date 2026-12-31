"""Finishing inward print data and print-selection validation."""

import frappe
from frappe.utils import flt
from yrp import attribute_links as attribute_db
from yrp.attribute_links import value as _attribute_value
from yrp.attribute_values import get_mapping_values
from yrp.utils import get_variant_attr_details, update_if_string_instance
from yrp.yrp.doctype.yrp_item_production_detail.yrp_item_production_detail import get_ipd_primary_values

from essdee_yrp.finishing.parsing import json_object

PRINT_SELECTION_TTL = 6 * 60 * 60


@frappe.whitelist()
def get_inward_print_options(finishing_id):
	doc = frappe.get_doc("SD YRP Finishing Plan", finishing_id)
	doc.check_permission("print")
	return {"sizes": get_ipd_primary_values(doc.production_detail), "colours": get_inward_print_colours(doc)}


def get_inward_print_colours(doc):
	ipd = frappe.get_cached_doc("YRP Item Production Detail", doc.production_detail)
	sewing_rows, cutting_rows = get_inward_rows(doc.lot, doc.production_detail)
	rows = list(doc.get("finishing_plan_details") or [])
	for work_order_rows in sewing_rows + cutting_rows:
		rows.extend(work_order_rows)
	colours = []
	for row in rows:
		colour = get_major_colour(row, get_variant_attr_details(row.item_variant), ipd)
		if colour and colour not in colours:
			colours.append(colour)
	return colours


def get_major_colour(row, attributes, ipd):
	return json_object(row.set_combination).get("major_colour") or attributes.get(ipd.packing_attribute) or ""


def get_inward_rows(lot, production_detail):
	from essdee_yrp.finishing.rebuild import (
		get_configured_cutting_process,
		get_process_work_orders,
	)

	process = frappe.db.get_single_value("SD YRP MRP Settings", "finishing_inward_process")
	cutting_process = get_configured_cutting_process(production_detail=production_detail, lot=lot)
	return (
		get_calculated_items(get_process_work_orders(process, lot)),
		get_calculated_items(get_process_work_orders(cutting_process, lot)),
	)


@frappe.whitelist()
def cache_print_selection(key, sizes, colours, finishing_id):
	sizes, colours = frappe.parse_json(sizes), frappe.parse_json(colours)
	if not sizes or not colours:
		frappe.throw("Select at least one Colour and one Size.")
	check_eqi_status(sizes, colours, finishing_id)
	lot = frappe.db.get_value("SD YRP Finishing Plan", finishing_id, "lot")
	frappe.cache().set_value(
		get_print_selection_key(key, lot),
		{"sizes": sizes, "colours": colours},
		expires_in_sec=PRINT_SELECTION_TTL,
	)


def get_print_selection_key(key, lot):
	return f"{key}{frappe.session.user}{lot}"


def check_eqi_status(sizes, colours, finishing_id):
	from essdee_yrp.finishing.rebuild import get_process_work_orders

	lot = frappe.db.get_value("SD YRP Finishing Plan", finishing_id, "lot")
	process = frappe.db.get_single_value("SD YRP MRP Settings", "finishing_inward_process")
	inspection = get_eqi_status(get_process_work_orders(process, lot))
	messages = []
	for size in sizes:
		failed_suppliers = [
			supplier
			for supplier, colour_sizes in inspection.items()
			if any(
				status.get(size) and status.get(size) != "Pass"
				for colour, status in colour_sizes.items()
				if colour in colours
			)
		]
		if failed_suppliers:
			messages.append(f"EQI not passed for Size {size}: {', '.join(failed_suppliers)}")
	if messages:
		frappe.throw("<br>".join(messages))


def get_eqi_status(work_orders):
	if not work_orders:
		return {}
	inspection_names = frappe.get_all(
		"SD YRP Essdee Quality Inspection",
		filters={
			"docstatus": 1,
			"against": "YRP Work Order",
			"against_id": ["in", work_orders],
		},
		order_by="posting_date desc",
		pluck="name",
	)
	result = {}
	for name in inspection_names:
		doc = frappe.get_doc("SD YRP Essdee Quality Inspection", name)
		supplier = result.setdefault(doc.supplier_name or doc.supplier, {})
		for row in doc.get("essdee_quality_inspection_colours") or []:
			if row.selected:
				supplier.setdefault(_attribute_value(row.colour), {})
		for row in doc.get("essdee_quality_inspection_sizes") or []:
			if row.selected:
				for colour in supplier.values():
					colour.setdefault(_attribute_value(row.size), doc.result)
	return result


@frappe.whitelist()
def get_finishing_plan_inward_details(key, lot):
	selection = frappe.cache().get_value(get_print_selection_key(key, lot))
	if not selection:
		return {}

	production_detail = attribute_db.get_value("SD YRP Lot", lot, "production_detail")
	ipd = frappe.get_cached_doc("YRP Item Production Detail", production_detail)
	sewing_rows, cutting_rows = get_inward_rows(lot, production_detail)
	sizes = [size for size in get_ipd_primary_values(production_detail) if size in selection["sizes"]]
	return {
		"pages": [
			get_inward_page(ipd, sewing_rows, cutting_rows, size, selection["colours"]) for size in sizes
		]
	}


def get_calculated_items(work_orders):
	return [
		frappe.get_all("YRP Work Order Calculated Item", filters={"parent": work_order}, fields=["*"])
		for work_order in work_orders
	]


def get_inward_page(ipd, sewing_rows, cutting_rows, size, colours):
	settings = frappe.get_cached_doc("YRP Stock Settings")
	data = {}
	received_types = [settings.default_received_type]
	for rows, cutting in [(rows, False) for rows in sewing_rows] + [(rows, True) for rows in cutting_rows]:
		_add_inward_rows(
			data,
			rows,
			ipd,
			size,
			colours,
			settings.default_rejected_received_type,
			received_types,
			cutting=cutting,
		)
	return {
		"selected_size": size,
		"types": received_types,
		"data": data,
		"is_set_item": ipd.is_set_item,
		"set_attr": ipd.set_item_attribute,
	}


def _add_inward_rows(
	data,
	rows,
	ipd,
	selected_size,
	colours,
	rejected_type,
	type_list,
	*,
	cutting,
):
	for row in rows:
		attributes = get_variant_attr_details(row.item_variant)
		if attributes.get(ipd.primary_item_attribute) != selected_size:
			continue
		major_colour = get_major_colour(row, attributes, ipd)
		if major_colour not in colours:
			continue
		part = attributes.get(ipd.set_item_attribute) if ipd.is_set_item else "item"
		part = part or "item"
		variant_colour = attributes.get(ipd.packing_attribute) or major_colour
		colour = f"{variant_colour}({major_colour})" if ipd.is_set_item else major_colour
		part_data = data.setdefault(
			part,
			{
				"colours": {},
				"colour_type": {},
				"type_wise": {},
				"cut_detail": {},
				"total_sew": 0,
				"total_cut": 0,
				"part_colours": [],
			},
		)
		if colour not in part_data["part_colours"]:
			part_data["part_colours"].append(colour)
			part_data["colours"][colour] = {"sewing_received": 0}
			part_data["colour_type"][colour] = {"type_wise": {}}
			part_data["cut_detail"][colour] = 0
		for received_type, quantity in (update_if_string_instance(row.received_type_json) or {}).items():
			if received_type == rejected_type:
				continue
			if received_type not in type_list:
				type_list.append(received_type)
			quantity = flt(quantity)
			if cutting:
				part_data["cut_detail"][colour] += quantity
				part_data["total_cut"] += quantity
			else:
				part_data["total_sew"] += quantity
				part_data["colours"][colour]["sewing_received"] += quantity
				part_data["colour_type"][colour]["type_wise"].setdefault(received_type, 0)
				part_data["colour_type"][colour]["type_wise"][received_type] += quantity
				part_data["type_wise"].setdefault(received_type, 0)
				part_data["type_wise"][received_type] += quantity


@frappe.whitelist()
def get_part_value(set_attribute, production_detail):
	if not set_attribute or not production_detail:
		return None
	ipd = frappe.get_cached_doc("YRP Item Production Detail", production_detail)
	mapping = next(
		(
			row.mapping
			for row in ipd.get("item_attributes") or []
			if row.attribute == set_attribute and row.mapping
		),
		None,
	)
	if not mapping:
		return None
	return get_mapping_values(mapping)
