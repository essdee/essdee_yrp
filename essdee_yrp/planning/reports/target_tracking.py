"""Planning Target Tracking report, stored DocType records, manual generation, and planned-target / reason persistence."""

from __future__ import annotations

import json
import re
from collections import defaultdict
from datetime import timedelta

import frappe
from frappe import _
from frappe.permissions import get_user_permissions
from frappe.utils import cint, cstr, date_diff, flt, getdate, now_datetime, today
from yrp.attribute_read_context import attribute_read_scope
from yrp.utils import update_if_string_instance
from yrp.yrp.doctype.yrp_item_production_detail.yrp_item_production_detail import (
	get_ipd_primary_values,
)

from essdee_yrp.cutting import reports as cutting_reports
from essdee_yrp.essdee_yrp.doctype.sd_yrp_target_tracking.sd_yrp_target_tracking import (
	TARGET_TRACKING_DEPARTMENTS,
)
from essdee_yrp.finishing import report_sources as finishing_report_sources
from essdee_yrp.finishing import reports as finishing_reports

DOCTYPE = "SD YRP Target Tracking"
DEPARTMENTS = TARGET_TRACKING_DEPARTMENTS
SEWING_DEPARTMENTS = frozenset(DEPARTMENTS[5:])
MAX_RANGE_DAYS = 30
RANGE_REPORT_KEY = "planning-target-tracking-range"
PRODUCTION_SOURCE_DOCTYPES = (
	"SD YRP Cutting LaySheet",
	"SD YRP Cutting Plan",
	"SD YRP Cutting Order",
	"YRP Delivery Challan",
	"YRP Goods Received Note",
	"SD YRP Sewing Plan",
	"SD YRP Sewing Plan Entry Detail",
)
SEWING_LINE_PATTERNS = (
	re.compile(r"^(?:sewing[\s\-_]*|sew[\s\-_]*)?line[\s\-_]*([1-5])$", re.IGNORECASE),
	re.compile(r"^sew[\s\-_]*l([1-5])$", re.IGNORECASE),
)

SAVED_RECORD_FIELDS = [
	"name",
	"target_date",
	"department",
	"style",
	"styles_list",
	"planned_target",
	"has_planned_target",
	"reason",
	"achieved_target",
	"checking_op",
	"has_checking_op",
	"diff",
	"achieved_pct",
	"has_achieved_pct",
	"style_details_json",
	"snapshot_synced_on",
]


def can_view() -> bool:
	return bool(frappe.has_permission(DOCTYPE, "read"))


def can_write() -> bool:
	return bool(frappe.has_permission(DOCTYPE, "write") and frappe.has_permission(DOCTYPE, "create"))


def can_generate() -> bool:
	return bool(can_write() and _has_full_production_read_access())


def _has_full_production_read_access() -> bool:
	"""True only when the current user sees unscoped production totals and can safely persist shared snapshots."""

	user = frappe.session.user
	if user == "Administrator":
		return True
	if not all(frappe.has_permission(dt, "read") for dt in PRODUCTION_SOURCE_DOCTYPES):
		return False
	user_perms = get_user_permissions(user) if user else {}
	if user_perms:
		return False
	return True


def require_access() -> None:
	if not can_view():
		frappe.throw(_("You do not have permission to view Target Tracking."), frappe.PermissionError)


def require_write_access() -> None:
	if not can_write():
		frappe.throw(_("You do not have permission to edit Target Tracking."), frappe.PermissionError)


def normalize_sewing_department(work_station: str | None) -> str | None:
	"""Map Sewing Line 1..5 workstation names to canonical departments; ignore Line 6+."""

	text = cstr(work_station).strip()
	if not text:
		return None
	for pattern in SEWING_LINE_PATTERNS:
		match = pattern.match(text)
		if match:
			return f"Sewing Line {match.group(1)}"
	return None


def _contiguous_date_spans(dates: list) -> list[tuple]:
	"""Group dates into minimal contiguous ascending (start, end) spans to avoid querying gaps."""

	unique = sorted({getdate(d) for d in dates if d})
	if not unique:
		return []
	spans = []
	span_start = span_end = unique[0]
	for current in unique[1:]:
		if date_diff(current, span_end) == 1:
			span_end = current
		else:
			spans.append((span_start, span_end))
			span_start = span_end = current
	spans.append((span_start, span_end))
	return spans


def resolve_date_range(filters: dict | None) -> list:
	"""Validate single-date or <= 30-day custom range filters (newest first)."""

	filters = filters or {}
	mode = cstr(filters.get("mode")).strip().lower()
	date_value = cstr(filters.get("date")).strip()
	from_value = cstr(filters.get("from_date")).strip()
	to_value = cstr(filters.get("to_date")).strip()

	if mode == "range" or (not mode and (from_value or to_value)):
		if not from_value or not to_value:
			frappe.throw(_("Both From Date and To Date are required for a date range."))
		start = getdate(from_value)
		end = getdate(to_value)
		if start > end:
			frappe.throw(_("From Date cannot be after To Date."))
		span_days = date_diff(end, start) + 1
		if span_days > MAX_RANGE_DAYS:
			frappe.throw(_("Date range cannot exceed {0} days.").format(MAX_RANGE_DAYS))
		return [end - timedelta(days=offset) for offset in range(span_days)]

	single = date_value or from_value or to_value
	if not single:
		frappe.throw(_("Date is required."))
	return [getdate(single)]


def _classify_cutting_department(cutting_location: str | None, is_manual_entry: int) -> str | None:
	if cint(is_manual_entry):
		return "Hand Cutting"
	location = cstr(cutting_location).strip()
	if location == "Machine Cutting":
		return "Auto Cutting"
	if location == "Manual Cutting":
		return "Manual Cutting"
	return None


def _safe_json_dict(value) -> dict:
	if not value:
		return {}
	if isinstance(value, dict):
		return value
	if isinstance(value, str) and not value.strip():
		return {}
	try:
		parsed = update_if_string_instance(value)
	except Exception:
		return {}
	return parsed if isinstance(parsed, dict) else {}


def _safe_json_list(value) -> list:
	if not value:
		return []
	if isinstance(value, list):
		return value
	if isinstance(value, str) and not value.strip():
		return []
	try:
		parsed = json.loads(value) if isinstance(value, str) else value
	except Exception:
		return []
	return parsed if isinstance(parsed, list) else []


def _append_unique(target: list[str], values) -> None:
	for value in values or ():
		text = cstr(value).strip()
		if text and text not in target:
			target.append(text)


def _merge_style_detail(
	store: dict[tuple[str, str, str], dict] | None,
	key: tuple[str, str, str],
	*,
	primary_attribute: str = "Size",
	primary_values=(),
	attribute_names=(),
	row_attributes: dict[str, str] | None = None,
	values: dict[str, float] | None = None,
	total_qty: float = 0.0,
) -> None:
	"""Merge attribute-wise quantities for a single (date, department, style) bucket."""

	if store is None:
		return

	clean_values = {
		cstr(k).strip(): flt(v)
		for k, v in (values or {}).items()
		if cstr(k).strip() and flt(v)
	}
	clean_attrs = {
		cstr(k).strip(): cstr(v).strip()
		for k, v in (row_attributes or {}).items()
		if cstr(k).strip() and cstr(v).strip()
	}
	row_total = flt(total_qty) if flt(total_qty) else sum(clean_values.values())
	if not row_total and not clean_values:
		return

	entry = store.setdefault(
		key,
		{
			"style": key[2],
			"primary_attribute": cstr(primary_attribute).strip() or "Size",
			"primary_values": [],
			"attributes": [],
			"rows": {},
			"total_qty": 0.0,
		},
	)
	if primary_attribute and not entry.get("primary_attribute"):
		entry["primary_attribute"] = cstr(primary_attribute).strip()
	_append_unique(entry["primary_values"], primary_values)
	_append_unique(entry["primary_values"], clean_values.keys())
	_append_unique(entry["attributes"], attribute_names)
	_append_unique(entry["attributes"], clean_attrs.keys())

	if clean_values or clean_attrs:
		row_key = tuple(sorted(clean_attrs.items()))
		bucket = entry["rows"].setdefault(
			row_key,
			{
				"attributes": dict(clean_attrs),
				"values": defaultdict(float),
				"total_qty": 0.0,
			},
		)
		for primary_val, qty in clean_values.items():
			bucket["values"][primary_val] += qty
		bucket["total_qty"] += row_total

	entry["total_qty"] += row_total


def _finalize_style_detail(
	style: str,
	detail: dict | None,
	total_qty: float,
	*,
	checking_op: float | None = None,
) -> dict:
	"""Convert an accumulated style detail bucket into a clean JSON-serializable breakdown."""

	if not detail:
		return {
			"style": style,
			"total_qty": round(flt(total_qty), 2),
			"checking_op": round(flt(checking_op), 2) if checking_op is not None else None,
			"primary_attribute": "Size",
			"primary_values": [],
			"attributes": [],
			"rows": [],
		}

	raw_rows = list(detail["rows"].values())
	active_attrs = [
		attr
		for attr in detail["attributes"]
		if any(cstr(row["attributes"].get(attr)).strip() for row in raw_rows)
	]
	active_primary = [
		pv
		for pv in detail["primary_values"]
		if any(flt(row["values"].get(pv)) for row in raw_rows)
	]
	sorted_rows = sorted(
		raw_rows,
		key=lambda row: tuple(cstr(row["attributes"].get(attr)).strip() for attr in active_attrs),
	)
	formatted_rows = []
	for row in sorted_rows:
		row_total = round(flt(row["total_qty"]), 2)
		row_values = {
			pv: round(flt(row["values"].get(pv)), 2)
			for pv in active_primary
			if flt(row["values"].get(pv))
		}
		if not row_total and not row_values:
			continue
		formatted_rows.append(
			{
				"attributes": {
					attr: cstr(row["attributes"].get(attr)).strip()
					for attr in active_attrs
					if cstr(row["attributes"].get(attr)).strip()
				},
				"values": row_values,
				"total_qty": row_total,
			}
		)

	return {
		"style": style,
		"total_qty": round(flt(total_qty), 2),
		"checking_op": round(flt(checking_op), 2) if checking_op is not None else None,
		"primary_attribute": cstr(detail.get("primary_attribute")).strip() or "Size",
		"primary_values": active_primary,
		"attributes": active_attrs,
		"rows": formatted_rows,
	}


def collect_cutting_actuals(
	from_date, to_date, details: dict[tuple[str, str, str], dict] | None = None
) -> dict[tuple[str, str, str], float]:
	"""Aggregate Cut Output (pcs) for Auto, Manual, and Hand Cutting across all non-cancelled LaySheets."""

	actuals: dict[tuple[str, str, str], float] = defaultdict(float)
	if not frappe.has_permission("SD YRP Cutting LaySheet", "read"):
		return actuals

	laysheets = cutting_reports._accessible_laysheets(
		{
			"bundle_generated_date": ["between", [from_date, to_date]],
			"status": ["!=", "Cancelled"],
		},
		["name", "bundle_generated_date", "cutting_plan", "cutting_order", "is_manual_entry", "status", "posting_date"],
	)
	if not laysheets:
		return actuals

	document_cache = {}
	plan_names = {row["cutting_plan"] for row in laysheets if row.get("cutting_plan")}
	order_names = {row["cutting_order"] for row in laysheets if not row.get("cutting_plan") and row.get("cutting_order")}

	plans = {
		name: cutting_reports._cached_document(document_cache, "SD YRP Cutting Plan", name)
		for name in plan_names
	}
	orders = {
		name: cutting_reports._cached_document(document_cache, "SD YRP Cutting Order", name)
		for name in order_names
	}

	grouped: dict[tuple[str, str, str, str], list[str]] = defaultdict(list)
	for row in laysheets:
		if not row.get("bundle_generated_date"):
			continue
		date_str = str(getdate(row["bundle_generated_date"]))
		if row.get("cutting_plan"):
			parent_doctype = "SD YRP Cutting Plan"
			parent_name = row["cutting_plan"]
			parent_doc = plans.get(parent_name)
		elif row.get("cutting_order"):
			parent_doctype = "SD YRP Cutting Order"
			parent_name = row["cutting_order"]
			parent_doc = orders.get(parent_name)
		else:
			continue
		if not parent_doc or not cutting_reports._can_read_doc(parent_doc):
			continue
		is_manual = cint(row.get("is_manual_entry")) or cint(getattr(parent_doc, "is_manual_entry", 0))
		department = _classify_cutting_department(getattr(parent_doc, "cutting_location", ""), is_manual)
		if not department:
			continue
		grouped[(date_str, department, parent_doctype, parent_name)].append(row["name"])

	if not grouped:
		return actuals

	all_names = [name for names in grouped.values() for name in names]
	bundles_by_parent = cutting_reports._bundle_rows_by_laysheet({"all": {"names": all_names}})
	prepared_parents = {}
	find_variant = cutting_reports._variant_lookup()

	with attribute_read_scope():
		for (date_str, department, parent_doctype, parent_name), names in grouped.items():
			parent_key = (parent_doctype, parent_name)
			if parent_key not in prepared_parents:
				if parent_doctype == "SD YRP Cutting Plan":
					plan_doc = plans[parent_name]
					if plan_doc.version == "V1":
						prepared_parents[parent_key] = None
					else:
						prepared_parents[parent_key] = cutting_reports._prepare_cutting_plan_parent(
							plan_doc, None, {}, document_cache
						)
				else:
					prepared_parents[parent_key] = cutting_reports._prepare_cutting_order_parent(
						parent_name, None, document_cache
					)
			parent = prepared_parents[parent_key]
			if not parent:
				continue
			result = cutting_reports._build_parent_report(
				parent,
				{"names": names},
				bundles_by_parent,
				find_variant,
			)
			if not result:
				continue
			qty = flt(result.get("total_sum"))
			if not qty:
				continue
			style = cstr(result.get("style_no")).strip()
			key = (date_str, department, style)
			actuals[key] += qty
			if details is not None:
				primary_attr = cstr(result.get("primary_attribute")).strip() or "Size"
				primary_values = [
					cstr(v).strip()
					for v in (result.get("primary_attribute_values") or ())
					if cstr(v).strip()
				]
				dependent_attr = cstr(result.get("dependent_attribute")).strip()
				top_pack_attr = cstr(result.get("pack_attr")).strip()
				top_is_set_item = bool(cint(result.get("is_set_item")))
				top_set_item_attr = cstr(result.get("set_item_attr")).strip() if top_is_set_item else ""
				merged_any = False
				for item in result.get("items") or ():
					item_primary_attr = cstr(item.get("primary_attribute")).strip() or primary_attr
					pack_attr = top_pack_attr or cstr(item.get("pack_attr")).strip()
					is_set_item = top_is_set_item or bool(cint(item.get("is_set_item")))
					set_item_attr = top_set_item_attr or (cstr(item.get("set_attr")).strip() if is_set_item else "")
					preferred_attrs = [
						attr
						for attr in (pack_attr, set_item_attr)
						if attr and attr != dependent_attr and attr != item_primary_attr
					]
					raw_attrs = item.get("attributes") or {}
					row_attrs = {}
					for attr in preferred_attrs:
						if cstr(raw_attrs.get(attr)).strip():
							row_attrs[attr] = cstr(raw_attrs.get(attr)).strip()
					for attr, val in raw_attrs.items():
						attr_name = cstr(attr).strip()
						if (
							not attr_name
							or attr_name in row_attrs
							or attr_name == dependent_attr
							or attr_name == item_primary_attr
						):
							continue
						if cstr(val).strip():
							row_attrs[attr_name] = cstr(val).strip()
					item_values = {
						cstr(k).strip(): flt(v)
						for k, v in (item.get("values") or {}).items()
						if flt(v)
					}
					item_total = flt(item.get("total_qty")) or sum(item_values.values())
					if item_total:
						merged_any = True
						_merge_style_detail(
							details,
							key,
							primary_attribute=item_primary_attr,
							primary_values=primary_values,
							attribute_names=[*preferred_attrs, *row_attrs.keys()],
							row_attributes=row_attrs,
							values=item_values,
							total_qty=item_total,
						)
				if not merged_any:
					_merge_style_detail(
						details,
						key,
						primary_attribute=primary_attr,
						primary_values=primary_values,
						total_qty=qty,
					)

	return actuals


def collect_finishing_actuals(
	from_date, to_date, details: dict[tuple[str, str, str], dict] | None = None
) -> dict[tuple[str, str, str], float]:
	"""Aggregate Ironing DPR Total Qty (pcs) for Finishing."""

	actuals: dict[tuple[str, str, str], float] = defaultdict(float)
	if not frappe.has_permission("YRP Delivery Challan", "read"):
		return actuals
	if not frappe.db.get_single_value("SD YRP MRP Settings", "finishing_plan_ironing_process"):
		return actuals

	blocks = finishing_report_sources.get_ironing_dpr(
		from_date=str(from_date),
		to_date=str(to_date),
		summary=1,
	) or []
	for block in blocks:
		date_str = str(getdate(block.get("date"))) if block.get("date") else ""
		style = cstr(block.get("item")).strip()
		if not date_str:
			continue
		primary_values = [
			cstr(v).strip()
			for v in (block.get("primary_attributes") or ())
			if cstr(v).strip()
		]
		block_attrs = [
			cstr(a).strip()
			for a in (block.get("attributes") or ())
			if cstr(a).strip()
		]
		colour_attr = block_attrs[0] if block_attrs else "Colour"
		part_attr = block_attrs[1] if len(block_attrs) > 1 else "Part"
		key = (date_str, "Finishing", style)
		for row in block.get("rows") or ():
			row_qty = flt(row.get("total_qty"))
			if not row_qty:
				continue
			actuals[key] += row_qty
			if details is not None:
				row_attrs = {}
				colour = cstr(row.get("colour")).strip()
				part = cstr(row.get("part")).strip() if row.get("part") is not None else ""
				if colour:
					row_attrs[colour_attr] = colour
				if part:
					row_attrs[part_attr] = part
				row_values = {
					pv: flt(row.get(pv))
					for pv in primary_values
					if flt(row.get(pv))
				}
				_merge_style_detail(
					details,
					key,
					primary_attribute=cstr(block.get("primary_attribute")).strip() or "Size",
					primary_values=primary_values,
					attribute_names=block_attrs or list(row_attrs.keys()),
					row_attributes=row_attrs,
					values=row_values,
					total_qty=row_qty,
				)
	return actuals


def collect_packing_actuals(
	from_date, to_date, details: dict[tuple[str, str, str], dict] | None = None
) -> dict[tuple[str, str, str], float]:
	"""Aggregate Packing DPR Total Pieces (pcs) for Packing."""

	actuals: dict[tuple[str, str, str], float] = defaultdict(float)
	if not frappe.has_permission("YRP Goods Received Note", "read"):
		return actuals

	response = finishing_reports.get_finishing_packed_details(
		from_date=str(from_date),
		to_date=str(to_date),
		summary=1,
	) or {}
	for row in response.get("data") or ():
		date_str = str(getdate(row.get("date"))) if row.get("date") else ""
		style = cstr(row.get("item")).strip()
		qty = flt(row.get("total_pieces"))
		if date_str and qty:
			key = (date_str, "Packing", style)
			actuals[key] += qty
			if details is not None:
				primary_attr = cstr(row.get("primary_attribute")).strip() or "Size"
				sizes = [cstr(s).strip() for s in (row.get("sizes") or ()) if cstr(s).strip()]
				attr_rows = row.get("attribute_rows") or []
				if attr_rows:
					for attr_row in attr_rows:
						r_attrs = attr_row.get("attributes") or {}
						r_vals = {
							cstr(k).strip(): flt(v)
							for k, v in (attr_row.get("values") or {}).items()
							if flt(v)
						}
						r_total = flt(attr_row.get("total_qty")) or sum(r_vals.values())
						if r_total:
							_merge_style_detail(
								details,
								key,
								primary_attribute=primary_attr,
								primary_values=sizes,
								attribute_names=list(r_attrs.keys()),
								row_attributes=r_attrs,
								values=r_vals,
								total_qty=r_total,
							)
				else:
					size_qty = {
						cstr(k).strip(): flt(v)
						for k, v in (row.get("size_qty") or {}).items()
						if flt(v)
					}
					_merge_style_detail(
						details,
						key,
						primary_attribute=primary_attr,
						primary_values=sizes,
						attribute_names=(),
						row_attributes={},
						values=size_qty,
						total_qty=qty,
					)
	return actuals


def _sewing_output_types() -> tuple[str, str]:
	line_output_type = cstr(
		frappe.db.get_single_value("SD YRP MRP Settings", "sewing_line_output_type")
	).strip()
	checking_type = cstr(
		frappe.db.get_single_value("SD YRP MRP Settings", "type_wise_diff_summary")
	).strip()
	return line_output_type, checking_type


def collect_sewing_actuals(
	from_date, to_date, details: dict[tuple[str, str, str], dict] | None = None
) -> tuple[dict[tuple[str, str, str], float], dict[tuple[str, str, str], float]]:
	"""Aggregate Sewing Line 1..5 Line Output (sewing_line_output_type) and Checking Output (type_wise_diff_summary)."""

	line_actuals: dict[tuple[str, str, str], float] = defaultdict(float)
	checking_actuals: dict[tuple[str, str, str], float] = defaultdict(float)
	if not (
		frappe.has_permission("SD YRP Sewing Plan", "read")
		and frappe.has_permission("SD YRP Sewing Plan Entry Detail", "read")
	):
		return line_actuals, checking_actuals

	line_output_type, checking_type = _sewing_output_types()
	input_types = []
	if line_output_type:
		input_types.append(line_output_type)
	if checking_type and checking_type not in input_types:
		input_types.append(checking_type)
	if not input_types:
		return line_actuals, checking_actuals

	entries = frappe.get_list(
		"SD YRP Sewing Plan Entry Detail",
		filters={
			"entry_date": ["between", [from_date, to_date]],
			"input_type": ["in", input_types],
		},
		fields=["name", "entry_date", "sewing_plan", "work_station", "input_type"],
		limit_page_length=0,
	)
	if not entries:
		return line_actuals, checking_actuals

	matched_entries = []
	for entry in entries:
		department = normalize_sewing_department(entry.get("work_station"))
		if department and entry.get("entry_date") and entry.get("sewing_plan"):
			matched_entries.append((entry, department))
	if not matched_entries:
		return line_actuals, checking_actuals

	plan_names = list({entry["sewing_plan"] for entry, _dept in matched_entries})
	plan_meta = {
		row["name"]: {
			"item": cstr(row.get("item")).strip(),
			"lot": cstr(row.get("lot")).strip(),
		}
		for row in frappe.get_list(
			"SD YRP Sewing Plan",
			filters={"name": ["in", plan_names]},
			fields=["name", "item", "lot"],
			limit_page_length=0,
		)
	}
	entry_names = [entry["name"] for entry, _dept in matched_entries if entry["sewing_plan"] in plan_meta]
	if not entry_names:
		return line_actuals, checking_actuals

	detail_rows = frappe.db.sql(
		"""
		SELECT parent, item_variant, set_combination, SUM(quantity) AS qty
		FROM `tabSD YRP Sewing Plan Detail`
		WHERE parenttype = 'SD YRP Sewing Plan Entry Detail'
			AND parent IN %(entries)s
		GROUP BY parent, item_variant, set_combination
		""",
		{"entries": tuple(entry_names)},
		as_dict=True,
	)
	rows_by_entry: dict[str, list[dict]] = defaultdict(list)
	for row in detail_rows:
		rows_by_entry[row["parent"]].append(row)

	variant_attributes: dict[str, dict] = {}
	lot_ipds: dict[str, tuple[str | None, dict | None]] = {}
	ipd_primary_values: dict[str, list[str]] = {}
	if details is not None:
		line_entry_names = {
			entry["name"]
			for entry, _dept in matched_entries
			if entry["sewing_plan"] in plan_meta and line_output_type and entry["input_type"] == line_output_type
		}
		variants = {
			row["item_variant"]
			for name in line_entry_names
			for row in rows_by_entry.get(name, ())
			if row.get("item_variant")
		}
		lots = {
			plan_meta[entry["sewing_plan"]]["lot"]
			for entry, _dept in matched_entries
			if entry["name"] in line_entry_names and plan_meta[entry["sewing_plan"]]["lot"]
		}
		if variants or lots:
			with attribute_read_scope():
				if variants:
					variant_attributes = finishing_report_sources.get_variant_attributes(variants)
				if lots:
					lot_ipds = finishing_report_sources.get_lot_ipds(lots)
					for ipd_name, _ipd in lot_ipds.values():
						if ipd_name and ipd_name not in ipd_primary_values:
							ipd_primary_values[ipd_name] = list(get_ipd_primary_values(ipd_name) or ())

	for entry, department in matched_entries:
		plan = plan_meta.get(entry["sewing_plan"])
		if not plan:
			continue
		entry_rows = rows_by_entry.get(entry["name"], ())
		if not entry_rows:
			continue
		key = (str(getdate(entry["entry_date"])), department, plan["item"])
		is_line_output = bool(line_output_type and entry["input_type"] == line_output_type)
		is_checking = bool(checking_type and entry["input_type"] == checking_type)
		ipd_name, ipd = lot_ipds.get(plan["lot"], (None, None))
		primary_attr = cstr((ipd or {}).get("primary_item_attribute")).strip() or "Size"
		colour_attr = cstr((ipd or {}).get("packing_attribute")).strip() or "Colour"
		is_set_item = bool(cint((ipd or {}).get("is_set_item")))
		part_attr = cstr((ipd or {}).get("set_item_attribute")).strip() or "Part"
		primary_values = ipd_primary_values.get(ipd_name, []) if ipd_name else []

		for row in entry_rows:
			qty = flt(row.get("qty"))
			if not qty:
				continue
			if is_line_output:
				line_actuals[key] += qty
				if details is not None:
					attrs = variant_attributes.get(row.get("item_variant") or "", {})
					combination = _safe_json_dict(row.get("set_combination"))
					size = cstr(attrs.get(primary_attr)).strip()
					major_colour = cstr(combination.get("major_colour")).strip()
					variant_colour = cstr(attrs.get(colour_attr)).strip()
					colour = variant_colour or major_colour
					part = cstr(attrs.get(part_attr)).strip() if is_set_item else ""
					if is_set_item and variant_colour and major_colour and combination.get("major_part") and combination.get("major_part") != part:
						colour = f"{variant_colour} ({major_colour})"
					row_attrs = {}
					attr_order = []
					if colour:
						row_attrs[colour_attr] = colour
						attr_order.append(colour_attr)
					if is_set_item and part:
						row_attrs[part_attr] = part
						attr_order.append(part_attr)
					for attr_name, attr_val in attrs.items():
						if attr_name in (primary_attr, "Stage") or attr_name in row_attrs:
							continue
						if cstr(attr_val).strip():
							row_attrs[attr_name] = cstr(attr_val).strip()
							attr_order.append(attr_name)
					row_values = {size: qty} if size else {}
					_merge_style_detail(
						details,
						key,
						primary_attribute=primary_attr,
						primary_values=primary_values,
						attribute_names=attr_order,
						row_attributes=row_attrs,
						values=row_values,
						total_qty=qty,
					)
			if is_checking:
				checking_actuals[key] += qty

	return line_actuals, checking_actuals


def _collect_all_actuals(
	from_date,
	to_date,
	*,
	include_details: bool = True,
) -> tuple[
	dict[tuple[str, str, str], float],
	dict[tuple[str, str, str], float],
	dict[tuple[str, str, str], dict],
]:
	actuals: dict[tuple[str, str, str], float] = defaultdict(float)
	style_details: dict[tuple[str, str, str], dict] = {}
	detail_arg = style_details if include_details else None

	for key, qty in collect_cutting_actuals(from_date, to_date, details=detail_arg).items():
		actuals[key] += qty

	for key, qty in collect_finishing_actuals(from_date, to_date, details=detail_arg).items():
		actuals[key] += qty

	for key, qty in collect_packing_actuals(from_date, to_date, details=detail_arg).items():
		actuals[key] += qty

	sewing_line, checking = collect_sewing_actuals(from_date, to_date, details=detail_arg)
	for key, qty in sewing_line.items():
		actuals[key] += qty

	return actuals, checking, style_details


def _collect_actuals_for_spans(
	spans: list[tuple],
	*,
	include_details: bool = True,
) -> tuple[
	dict[tuple[str, str, str], float],
	dict[tuple[str, str, str], float],
	dict[tuple[str, str, str], dict],
]:
	"""Collect actuals only over the requested contiguous date spans (never querying large untouched gaps)."""

	actuals: dict[tuple[str, str, str], float] = defaultdict(float)
	checking: dict[tuple[str, str, str], float] = defaultdict(float)
	style_details: dict[tuple[str, str, str], dict] = {}
	for span_start, span_end in spans:
		span_act, span_chk, span_det = _collect_all_actuals(
			span_start, span_end, include_details=include_details
		)
		for key, qty in span_act.items():
			actuals[key] += qty
		for key, qty in span_chk.items():
			checking[key] += qty
		style_details.update(span_det)
	return actuals, checking, style_details


def _styles_by_slot(
	actuals: dict[tuple[str, str, str], float],
	checking: dict[tuple[str, str, str], float],
) -> dict[tuple[str, str], list[str]]:
	slots: dict[tuple[str, str], set[str]] = defaultdict(set)
	for (date_str, dept, style), qty in (*actuals.items(), *checking.items()):
		if dept in DEPARTMENTS and style and flt(qty):
			slots[(date_str, dept)].add(style)
	return {slot: sorted(styles) for slot, styles in slots.items()}


def _load_saved_records(from_date=None, to_date=None) -> dict[tuple[str, str], dict]:
	filters = {"style": ""}
	if from_date is not None and to_date is not None:
		filters["target_date"] = ["between", [from_date, to_date]]
	elif from_date is not None:
		filters["target_date"] = [">=", from_date]
	elif to_date is not None:
		filters["target_date"] = ["<=", to_date]

	rows = frappe.get_list(
		DOCTYPE,
		filters=filters,
		fields=SAVED_RECORD_FIELDS,
		order_by="target_date desc, department asc",
		limit_page_length=0,
	)
	defaults: dict[tuple[str, str], dict] = {}
	for row in rows:
		date_str = str(getdate(row["target_date"]))
		dept = cstr(row.get("department")).strip()
		defaults[(date_str, dept)] = {
			"name": row["name"],
			"target_date": date_str,
			"department": dept,
			"style": "",
			"styles_list": cstr(row.get("styles_list")).strip(),
			"planned_target": flt(row.get("planned_target")),
			"has_planned_target": bool(cint(row.get("has_planned_target"))),
			"reason": cstr(row.get("reason")).strip(),
			"achieved_target": flt(row.get("achieved_target")),
			"checking_op": flt(row.get("checking_op")) if cint(row.get("has_checking_op")) else None,
			"has_checking_op": bool(cint(row.get("has_checking_op"))),
			"diff": flt(row.get("diff")),
			"achieved_pct": flt(row.get("achieved_pct")) if cint(row.get("has_achieved_pct")) else None,
			"has_achieved_pct": bool(cint(row.get("has_achieved_pct"))),
			"style_details_json": cstr(row.get("style_details_json")),
			"snapshot_synced_on": row.get("snapshot_synced_on"),
		}
	return defaults


def _resolve_slot_planned_target(default_rec: dict | None) -> tuple[float, bool]:
	if default_rec and default_rec.get("has_planned_target"):
		return flt(default_rec.get("planned_target")), True
	return 0.0, False


def _resolve_slot_reason(default_rec: dict | None) -> str:
	return cstr(default_rec.get("reason")).strip() if default_rec else ""


def _row_from_stored_record(
	date_str: str,
	dept: str,
	default_rec: dict | None,
) -> dict:
	is_sewing = dept in SEWING_DEPARTMENTS
	planned, has_custom = _resolve_slot_planned_target(default_rec)
	reason = _resolve_slot_reason(default_rec)
	styles_text = cstr((default_rec or {}).get("styles_list")).strip()
	styles = [s.strip() for s in styles_text.split(",") if s.strip()]
	achieved = round(flt((default_rec or {}).get("achieved_target")), 2)
	checking_val = (
		round(flt(default_rec["checking_op"]), 2)
		if (is_sewing and default_rec and default_rec.get("has_checking_op"))
		else None
	)
	style_details = _safe_json_list((default_rec or {}).get("style_details_json"))
	return _make_row(
		date_str=date_str,
		department=dept,
		styles=styles,
		planned_target=planned,
		achieved_target=achieved,
		checking_op=checking_val,
		reason=reason,
		has_custom_target=has_custom,
		is_sewing=is_sewing,
		style_details=style_details,
	)


def _report_columns() -> list[dict]:
	return [
		{"fieldname": "date", "label": "Date", "fieldtype": "Date", "width": 115},
		{"fieldname": "department", "label": "Department", "fieldtype": "Data", "width": 150},
		{"fieldname": "style", "label": "Style", "fieldtype": "Data", "width": 220},
		{"fieldname": "planned_target", "label": "Planned Target", "fieldtype": "Float", "width": 135},
		{"fieldname": "achieved_target", "label": "Achieved Target Line OP", "fieldtype": "Float", "width": 175},
		{"fieldname": "checking_op", "label": "Checking OP", "fieldtype": "Float", "width": 125},
		{"fieldname": "diff", "label": "Diff", "fieldtype": "Float", "width": 110},
		{"fieldname": "achieved_pct", "label": "Achieved %", "fieldtype": "Percent", "width": 120},
		{"fieldname": "reason", "label": "Reason", "fieldtype": "Data", "width": 230},
	]


def build_report_rows(
	dates: list,
	actuals: dict[tuple[str, str, str], float],
	checking: dict[tuple[str, str, str], float],
	defaults: dict[tuple[str, str], dict],
	style_details: dict[tuple[str, str, str], dict] | None = None,
) -> list[dict]:
	"""Assemble consolidated Target Tracking rows: exactly one row per Date + Department with summed data."""

	achieved_by_slot: dict[tuple[str, str], float] = defaultdict(float)
	checking_by_slot: dict[tuple[str, str], float] = defaultdict(float)

	for (date_str, dept, _style), qty in actuals.items():
		if dept in DEPARTMENTS and flt(qty):
			achieved_by_slot[(date_str, dept)] += flt(qty)

	for (date_str, dept, _style), qty in checking.items():
		if dept in DEPARTMENTS and flt(qty):
			checking_by_slot[(date_str, dept)] += flt(qty)

	styles_map = _styles_by_slot(actuals, checking)
	detail_store = style_details or {}

	rows = []
	for current_date in dates:
		date_str = str(current_date)
		for dept in DEPARTMENTS:
			slot = (date_str, dept)
			is_sewing = dept in SEWING_DEPARTMENTS
			default_rec = defaults.get(slot)

			planned, has_custom = _resolve_slot_planned_target(default_rec)
			reason = _resolve_slot_reason(default_rec)
			styles = styles_map.get(slot, [])
			achieved = round(flt(achieved_by_slot.get(slot, 0.0)), 2)
			checking_val = round(flt(checking_by_slot.get(slot, 0.0)), 2)

			row_style_details = []
			for style in styles:
				style_qty = flt(actuals.get((date_str, dept, style), 0.0))
				style_checking = flt(checking.get((date_str, dept, style), 0.0))
				if not style_qty and not style_checking:
					continue
				row_style_details.append(
					_finalize_style_detail(
						style,
						detail_store.get((date_str, dept, style)),
						style_qty,
						checking_op=style_checking if (is_sewing and style_checking) else None,
					)
				)
			blank_qty = flt(actuals.get((date_str, dept, ""), 0.0))
			blank_checking = flt(checking.get((date_str, dept, ""), 0.0))
			if blank_qty or blank_checking:
				row_style_details.append(
					_finalize_style_detail(
						"",
						detail_store.get((date_str, dept, "")),
						blank_qty,
						checking_op=blank_checking if (is_sewing and blank_checking) else None,
					)
				)

			rows.append(
				_make_row(
					date_str=date_str,
					department=dept,
					styles=styles,
					planned_target=planned,
					achieved_target=achieved,
					checking_op=checking_val if (is_sewing and checking_val) else None,
					reason=reason,
					has_custom_target=has_custom,
					is_sewing=is_sewing,
					style_details=row_style_details,
				)
			)
	return rows


def _make_row(
	*,
	date_str: str,
	department: str,
	styles: list[str],
	planned_target: float,
	achieved_target: float,
	checking_op: float | None,
	reason: str,
	has_custom_target: bool,
	is_sewing: bool,
	style_details: list[dict],
) -> dict:
	planned = round(flt(planned_target), 2)
	achieved = round(flt(achieved_target), 2)
	diff = round(achieved - planned, 2)
	achieved_pct = round((achieved / planned) * 100.0, 1) if planned > 0 else None
	return {
		"date": date_str,
		"department": department,
		"style": ", ".join(styles),
		"styles": list(styles),
		"planned_target": planned,
		"achieved_target": achieved,
		"checking_op": checking_op,
		"diff": diff,
		"achieved_pct": achieved_pct,
		"reason": reason,
		"has_custom_target": has_custom_target,
		"is_sewing": is_sewing,
		"style_details": style_details,
	}


def _find_whole_department_record_name(
	target_date,
	department: str,
	*,
	for_update: bool = False,
) -> str | None:
	"""Look up the whole-department Target Tracking row; use FOR UPDATE for current reads under concurrency."""

	return frappe.db.get_value(
		DOCTYPE,
		{"target_date": getdate(target_date), "department": department, "style": ""},
		"name",
		for_update=for_update,
	)


def _recompute_snapshot_metrics_for_existing(
	existing_name: str,
	snapshot_fields: dict,
	*,
	for_update: bool = True,
) -> tuple[dict, dict]:
	"""Recompute diff and achieved_pct against the latest DB planned_target before set_value."""

	db_vals = frappe.db.get_value(
		DOCTYPE,
		existing_name,
		["planned_target", "has_planned_target", "reason"],
		as_dict=True,
		for_update=for_update,
	) or {}
	planned = round(flt(db_vals.get("planned_target")), 2) if cint(db_vals.get("has_planned_target")) else 0.0
	achieved = round(flt(snapshot_fields.get("achieved_target")), 2)
	diff = round(achieved - planned, 2)
	if planned > 0:
		achieved_pct = round((achieved / planned) * 100.0, 1)
		has_pct = 1
	else:
		achieved_pct = 0.0
		has_pct = 0
	return (
		{
			**snapshot_fields,
			"diff": diff,
			"achieved_pct": achieved_pct,
			"has_achieved_pct": has_pct,
		},
		db_vals,
	)


def _persist_snapshot_rows(
	rows: list[dict],
	defaults: dict[tuple[str, str], dict],
) -> int:
	"""Store computed report rows into SD YRP Target Tracking atomically without overwriting planned targets or reasons."""

	synced_at = now_datetime()
	written = 0
	for row in rows:
		slot = (row["date"], row["department"])
		existing = defaults.get(slot)
		styles_text = cstr(row.get("style")).strip()
		has_checking = 1 if row.get("checking_op") is not None else 0
		checking_val = round(flt(row.get("checking_op")), 2) if has_checking else 0.0
		has_pct = 1 if row.get("achieved_pct") is not None else 0
		pct_val = round(flt(row.get("achieved_pct")), 1) if has_pct else 0.0
		details_json = json.dumps(row.get("style_details") or [], separators=(",", ":"))
		snapshot_fields = {
			"styles_list": styles_text,
			"achieved_target": round(flt(row.get("achieved_target")), 2),
			"checking_op": checking_val,
			"has_checking_op": has_checking,
			"diff": round(flt(row.get("diff")), 2),
			"achieved_pct": pct_val,
			"has_achieved_pct": has_pct,
			"style_details_json": details_json,
			"snapshot_synced_on": synced_at,
		}

		existing_name = existing["name"] if existing else _find_whole_department_record_name(
			row["date"], row["department"], for_update=True
		)
		if existing_name:
			fields_to_write, db_meta = _recompute_snapshot_metrics_for_existing(
				existing_name, snapshot_fields, for_update=True
			)
			if db_meta:
				frappe.db.set_value(DOCTYPE, existing_name, fields_to_write, update_modified=False)
				eff_has_pct = bool(cint(fields_to_write["has_achieved_pct"]))
				defaults[slot] = {
					**(existing or {"name": existing_name, "target_date": row["date"], "department": row["department"], "style": ""}),
					"planned_target": flt(db_meta.get("planned_target")),
					"has_planned_target": bool(cint(db_meta.get("has_planned_target"))),
					"reason": cstr(db_meta.get("reason")).strip(),
					**fields_to_write,
					"checking_op": checking_val if has_checking else None,
					"has_checking_op": bool(has_checking),
					"achieved_pct": fields_to_write["achieved_pct"] if eff_has_pct else None,
					"has_achieved_pct": eff_has_pct,
				}
				written += 1
				continue

		doc = frappe.get_doc(
			{
				"doctype": DOCTYPE,
				"target_date": getdate(row["date"]),
				"department": row["department"],
				"style": "",
				"planned_target": round(flt(row.get("planned_target")), 2) if row.get("has_custom_target") else 0.0,
				"has_planned_target": 1 if row.get("has_custom_target") else 0,
				"reason": cstr(row.get("reason")).strip(),
				**snapshot_fields,
			}
		)
		fields_to_write = snapshot_fields
		try:
			doc.insert()
			saved_name = doc.name
			db_planned = flt(doc.planned_target)
			db_has_planned = bool(cint(doc.has_planned_target))
			db_reason = doc.reason or ""
		except (frappe.ValidationError, frappe.DuplicateEntryError, frappe.UniqueValidationError):
			# Concurrent transaction created the same (target_date, department, "") row first.
			# Use a locking current read (FOR UPDATE) so REPEATABLE READ sees the committed row.
			saved_name = _find_whole_department_record_name(row["date"], row["department"], for_update=True)
			if not saved_name:
				raise
			frappe.clear_last_message()
			fields_to_write, db_meta = _recompute_snapshot_metrics_for_existing(
				saved_name, snapshot_fields, for_update=True
			)
			frappe.db.set_value(DOCTYPE, saved_name, fields_to_write, update_modified=False)
			db_planned = flt(db_meta.get("planned_target"))
			db_has_planned = bool(cint(db_meta.get("has_planned_target")))
			db_reason = cstr(db_meta.get("reason")).strip()

		eff_has_pct = bool(cint(fields_to_write["has_achieved_pct"]))
		defaults[slot] = {
			"name": saved_name,
			"target_date": row["date"],
			"department": row["department"],
			"style": "",
			"planned_target": db_planned,
			"has_planned_target": db_has_planned,
			"reason": db_reason,
			**fields_to_write,
			"checking_op": checking_val if has_checking else None,
			"has_checking_op": bool(has_checking),
			"achieved_pct": fields_to_write["achieved_pct"] if eff_has_pct else None,
			"has_achieved_pct": eff_has_pct,
		}
		written += 1
	return written


def _expire_range_report_jobs() -> None:
	"""Expire cached background Date Range jobs so edits & new entries are reflected immediately."""

	frappe.db.sql(
		"""
		UPDATE `tabYRP Report Job`
		SET status = 'Expired', error_message = 'Target Tracking data updated.'
		WHERE report_key = %s AND status = 'Completed'
		""",
		(RANGE_REPORT_KEY,),
	)


def _stored_record_has_content(rec: dict | None) -> bool:
	if not rec:
		return False
	return bool(
		rec.get("snapshot_synced_on")
		or rec.get("has_planned_target")
		or cstr(rec.get("reason")).strip()
		or flt(rec.get("achieved_target")) > 0
		or rec.get("has_checking_op")
		or cstr(rec.get("styles_list")).strip()
	)


def _build_rows_from_doctype(
	defaults: dict[tuple[str, str], dict],
	*,
	allowed_dates: list | None = None,
) -> list[dict]:
	"""Build consolidated Target Tracking rows strictly from stored SD YRP Target Tracking records."""

	stored_date_strs = {
		date_str for (date_str, _dept), rec in defaults.items() if _stored_record_has_content(rec)
	}
	if not stored_date_strs:
		return []

	if allowed_dates is not None:
		ordered_dates = [str(d) for d in allowed_dates if str(d) in stored_date_strs]
	else:
		ordered_dates = sorted(stored_date_strs, reverse=True)

	rows = []
	for date_str in ordered_dates:
		for dept in DEPARTMENTS:
			slot = (date_str, dept)
			rows.append(_row_from_stored_record(date_str, dept, defaults.get(slot)))
	return rows


def run(filters=None, progress=None) -> dict:
	require_access()
	filters = filters or {}
	mode = cstr(filters.get("mode")).strip().lower()
	is_default = mode == "default" or (
		not mode
		and not cstr(filters.get("date")).strip()
		and not cstr(filters.get("from_date")).strip()
		and not cstr(filters.get("to_date")).strip()
	)
	if progress:
		progress(0, 2)

	if is_default:
		defaults = _load_saved_records()
		if progress:
			progress(1, 2)
		rows = _build_rows_from_doctype(defaults)
		if progress:
			progress(2, 2)
		return {
			"columns": _report_columns(),
			"result": rows,
		}

	dates = resolve_date_range(filters)
	from_date, to_date = min(dates), max(dates)
	defaults = _load_saved_records(from_date, to_date)
	if progress:
		progress(1, 2)
	rows = _build_rows_from_doctype(defaults, allowed_dates=dates)
	if progress:
		progress(2, 2)

	return {
		"columns": _report_columns(),
		"result": rows,
	}


def dependency_doctypes(filters=None) -> list[str]:
	return [
		DOCTYPE,
		"Item",
		"SD YRP Cutting LaySheet",
		"SD YRP Cutting LaySheet Bundle",
		"SD YRP Cutting Plan",
		"SD YRP Cutting Order",
		"SD YRP Cutting Order Detail",
		"SD YRP Lot",
		"SD YRP MRP Settings",
		"SD YRP IPD Settings",
		"SD YRP Sewing Plan",
		"SD YRP Sewing Plan Entry Detail",
		"SD YRP Sewing Plan Detail",
		"YRP Delivery Challan",
		"YRP Delivery Challan Item",
		"YRP Goods Received Note",
		"YRP Goods Received Note Item",
		"YRP Item Production Detail",
		"YRP Process",
	]


def _resolve_planned_dates(mode="date", date=None, from_date=None, to_date=None) -> list:
	clean_mode = cstr(mode).strip().lower()
	if clean_mode == "default" or (clean_mode != "range" and not date and not from_date and not to_date):
		clean_mode = "date"
		date = date or today()
	return sorted(resolve_date_range({"mode": clean_mode, "date": date, "from_date": from_date, "to_date": to_date}))


def _build_planned_targets_payload(
	dates: list,
	defaults: dict[tuple[str, str], dict],
) -> dict:
	rows = []
	for current_date in dates:
		date_str = str(current_date)
		for dept in DEPARTMENTS:
			slot = (date_str, dept)
			default_rec = defaults.get(slot)
			planned, has_planned = _resolve_slot_planned_target(default_rec)
			reason = _resolve_slot_reason(default_rec)
			stored_text = cstr((default_rec or {}).get("styles_list")).strip()
			styles = [s.strip() for s in stored_text.split(",") if s.strip()]
			rows.append(
				{
					"name": default_rec["name"] if default_rec else "",
					"target_date": date_str,
					"department": dept,
					"style": ", ".join(styles),
					"styles": styles,
					"planned_target": round(planned, 2) if has_planned else None,
					"reason": reason,
					"is_generated": bool(default_rec and default_rec.get("snapshot_synced_on")),
				}
			)

	return {
		"dates": [str(d) for d in dates],
		"departments": list(DEPARTMENTS),
		"can_write": can_write(),
		"can_generate": can_generate(),
		"rows": rows,
	}


@frappe.whitelist()
def get_planned_targets(mode="date", date=None, from_date=None, to_date=None) -> dict:
	"""Return stored 10-department Planned Target grid for selected date(s) without live production fetches."""

	require_access()
	dates = _resolve_planned_dates(mode=mode, date=date, from_date=from_date, to_date=to_date)
	from_d, to_d = dates[0], dates[-1]
	defaults = _load_saved_records(from_d, to_d)
	return _build_planned_targets_payload(dates, defaults)


def _row_has_production_data(row: dict) -> bool:
	return bool(
		flt(row.get("achieved_target")) > 0
		or (row.get("checking_op") is not None and flt(row.get("checking_op")) > 0)
		or row.get("styles")
	)


def _format_short_date(date_str: str) -> str:
	return frappe.utils.formatdate(date_str, "dd-MM-yyyy")


def _format_generate_summary(
	*,
	generated_dates: list[str],
	skipped_future_dates: list[str],
	skipped_empty_dates: list[str],
) -> str:
	gen_n = len(generated_dates)
	fut_n = len(skipped_future_dates)
	emp_n = len(skipped_empty_dates)

	if gen_n == 0:
		if fut_n and not emp_n:
			if fut_n == 1:
				return _(
					"Ready to enter Planned Targets for {0}. No empty records were created."
				).format(_format_short_date(skipped_future_dates[0]))
			return _(
				"Ready to enter Planned Targets for {0} future dates. No empty records were created."
			).format(fut_n)
		if emp_n and not fut_n:
			if emp_n == 1:
				return _(
					"No production data found for {0}. Enter Planned Targets if needed — no empty records were created."
				).format(_format_short_date(skipped_empty_dates[0]))
			return _(
				"No production data found for the selected {0} dates. Enter Planned Targets if needed — no empty records were created."
			).format(emp_n)
		return _(
			"No production data found for past/today dates, and {0} future {1} ready for Planned Target entry. No empty records were created."
		).format(fut_n, "date is" if fut_n == 1 else "dates are")

	dept_count = len(DEPARTMENTS)
	if gen_n == 1:
		base = _("Generated target tracking data for {0} ({1} departments).").format(
			_format_short_date(generated_dates[0]), dept_count
		)
	else:
		base = _("Generated target tracking data for {0} dates ({1} departments each).").format(
			gen_n, dept_count
		)

	notes: list[str] = []
	if emp_n:
		notes.append(f"{emp_n} {'date' if emp_n == 1 else 'dates'} with no production data")
	if fut_n:
		notes.append(f"{fut_n} future {'date' if fut_n == 1 else 'dates'}")
	if notes:
		return f"{base} Skipped {' and '.join(notes)}."
	return base


def _clear_empty_generated_date(
	date_str: str,
	defaults: dict[tuple[str, str], dict],
) -> bool:
	"""Clear stale generated snapshots for a date with zero production output while preserving planned targets and reasons."""

	mutated = False
	can_delete = bool(frappe.has_permission(DOCTYPE, "delete"))
	for dept in DEPARTMENTS:
		slot = (date_str, dept)
		rec = defaults.get(slot)
		if not rec or not rec.get("name"):
			continue
		db_vals = frappe.db.get_value(
			DOCTYPE,
			rec["name"],
			[
				"planned_target",
				"has_planned_target",
				"reason",
				"snapshot_synced_on",
				"achieved_target",
				"styles_list",
				"has_checking_op",
			],
			as_dict=True,
			for_update=True,
		)
		if not db_vals:
			defaults.pop(slot, None)
			continue

		db_has_planned = bool(cint(db_vals.get("has_planned_target")))
		db_planned = round(flt(db_vals.get("planned_target")), 2) if db_has_planned else 0.0
		db_reason = cstr(db_vals.get("reason")).strip()
		has_user_data = db_has_planned or bool(db_reason)
		if has_user_data or not can_delete:
			if (
				not db_vals.get("snapshot_synced_on")
				and not flt(db_vals.get("achieved_target"))
				and not cstr(db_vals.get("styles_list")).strip()
				and not cint(db_vals.get("has_checking_op"))
			):
				defaults[slot] = {
					**rec,
					"planned_target": db_planned,
					"has_planned_target": db_has_planned,
					"reason": db_reason,
				}
				continue
			diff = round(0.0 - db_planned, 2)
			has_pct = 1 if db_planned > 0 else 0
			frappe.db.set_value(
				DOCTYPE,
				rec["name"],
				{
					"styles_list": "",
					"achieved_target": 0.0,
					"checking_op": 0.0,
					"has_checking_op": 0,
					"diff": diff,
					"achieved_pct": 0.0,
					"has_achieved_pct": has_pct,
					"style_details_json": "[]",
					"snapshot_synced_on": None,
				},
				update_modified=False,
			)
			defaults[slot] = {
				**rec,
				"planned_target": db_planned,
				"has_planned_target": db_has_planned,
				"reason": db_reason,
				"styles_list": "",
				"achieved_target": 0.0,
				"checking_op": None,
				"has_checking_op": False,
				"diff": diff,
				"achieved_pct": 0.0 if has_pct else None,
				"has_achieved_pct": bool(has_pct),
				"style_details_json": "[]",
				"snapshot_synced_on": None,
			}
			mutated = True
		else:
			frappe.db.delete(DOCTYPE, {"name": rec["name"]})
			defaults.pop(slot, None)
			mutated = True
	return mutated


@frappe.whitelist()
def generate_target_tracking(mode="date", date=None, from_date=None, to_date=None) -> dict:
	"""Fetch live production data for eligible date(s) (<= today) and store into SD YRP Target Tracking only when production data exists."""

	require_write_access()
	if not _has_full_production_read_access():
		frappe.throw(
			_(
				"You need full read access to all production source records without User Permission restrictions to generate Target Tracking data."
			),
			frappe.PermissionError,
		)
	asc_dates = _resolve_planned_dates(mode=mode, date=date, from_date=from_date, to_date=to_date)
	from_d, to_d = asc_dates[0], asc_dates[-1]
	today_d = getdate(today())
	eligible_dates = [d for d in asc_dates if d <= today_d]
	future_dates = [d for d in asc_dates if d > today_d]

	defaults = _load_saved_records(from_d, to_d)
	generated_dates: list[str] = []
	skipped_empty_dates: list[str] = []
	written = 0
	cleared_any = False

	is_range_mode = cstr(mode).strip().lower() == "range" or len(asc_dates) > 1
	if eligible_dates:
		spans = _contiguous_date_spans(eligible_dates)
		actuals, checking, style_details = _collect_actuals_for_spans(spans, include_details=True)
		report_rows = build_report_rows(
			list(reversed(eligible_dates)),
			actuals,
			checking,
			defaults,
			style_details=style_details,
		)
		rows_by_date: dict[str, list[dict]] = defaultdict(list)
		for row in report_rows:
			rows_by_date[row["date"]].append(row)

		any_range_production = is_range_mode and any(_row_has_production_data(row) for row in report_rows)
		rows_to_persist: list[dict] = []
		for current_date in eligible_dates:
			date_str = str(current_date)
			date_rows = rows_by_date.get(date_str, [])
			if any_range_production or any(_row_has_production_data(row) for row in date_rows):
				rows_to_persist.extend(date_rows)
				generated_dates.append(date_str)
			else:
				skipped_empty_dates.append(date_str)
				if _clear_empty_generated_date(date_str, defaults):
					cleared_any = True

		if rows_to_persist:
			written = _persist_snapshot_rows(rows_to_persist, defaults)
		if rows_to_persist or cleared_any:
			_expire_range_report_jobs()

	skipped_future_dates = [str(d) for d in future_dates]
	payload = _build_planned_targets_payload(asc_dates, defaults)
	payload["generated_count"] = written
	payload["generated_dates"] = generated_dates
	payload["skipped_future_dates"] = skipped_future_dates
	payload["skipped_empty_dates"] = skipped_empty_dates
	payload["message"] = _format_generate_summary(
		generated_dates=generated_dates,
		skipped_future_dates=skipped_future_dates,
		skipped_empty_dates=skipped_empty_dates,
	)
	return payload


def _apply_upsert_to_existing(
	existing_name: str,
	*,
	planned_target=None,
	is_blank_target: bool = False,
	update_planned: bool = False,
	reason: str | None = None,
	update_reason: bool = False,
) -> dict | None:
	doc = frappe.get_doc(DOCTYPE, existing_name, for_update=True)
	if update_planned:
		if is_blank_target:
			doc.planned_target = 0
			doc.has_planned_target = 0
		else:
			doc.planned_target = flt(planned_target)
			doc.has_planned_target = 1
	if update_reason:
		doc.reason = cstr(reason).strip()
	has_actual_data = bool(
		doc.snapshot_synced_on
		or flt(doc.achieved_target) > 0
		or cint(doc.has_checking_op)
		or cstr(doc.styles_list).strip()
	)
	if not cint(doc.has_planned_target) and not cstr(doc.reason).strip() and not has_actual_data:
		if frappe.has_permission(DOCTYPE, "delete", doc=doc):
			doc.delete()
			return None
	doc.save()
	return {
		"name": doc.name,
		"target_date": str(doc.target_date),
		"department": doc.department,
		"planned_target": flt(doc.planned_target) if cint(doc.has_planned_target) else None,
		"has_planned_target": bool(cint(doc.has_planned_target)),
		"reason": doc.reason or "",
	}


def _upsert_record(
	target_date,
	department: str,
	*,
	planned_target=None,
	update_planned: bool = False,
	reason: str | None = None,
	update_reason: bool = False,
) -> dict | None:
	target_date = getdate(target_date)
	department = cstr(department).strip()
	if department not in DEPARTMENTS:
		frappe.throw(_("Invalid department: {0}").format(department))

	is_blank_target = planned_target is None or (isinstance(planned_target, str) and not planned_target.strip())
	if update_planned and not is_blank_target and flt(planned_target) < 0:
		frappe.throw(_("Planned Target cannot be negative."))

	existing_name = _find_whole_department_record_name(target_date, department, for_update=True)
	if existing_name:
		return _apply_upsert_to_existing(
			existing_name,
			planned_target=planned_target,
			is_blank_target=is_blank_target,
			update_planned=update_planned,
			reason=reason,
			update_reason=update_reason,
		)

	should_set_target = update_planned and not is_blank_target
	cleaned_reason = cstr(reason).strip() if update_reason else ""
	if not should_set_target and not cleaned_reason:
		return None

	doc = frappe.get_doc(
		{
			"doctype": DOCTYPE,
			"target_date": target_date,
			"department": department,
			"style": "",
			"planned_target": flt(planned_target) if should_set_target else 0,
			"has_planned_target": 1 if should_set_target else 0,
			"reason": cleaned_reason,
		}
	)
	try:
		doc.insert()
	except (frappe.ValidationError, frappe.DuplicateEntryError, frappe.UniqueValidationError):
		# Concurrent transaction inserted the same (target_date, department, "") row first.
		raced_name = _find_whole_department_record_name(target_date, department, for_update=True)
		if not raced_name:
			raise
		frappe.clear_last_message()
		return _apply_upsert_to_existing(
			raced_name,
			planned_target=planned_target,
			is_blank_target=is_blank_target,
			update_planned=update_planned,
			reason=reason,
			update_reason=update_reason,
		)
	return {
		"name": doc.name,
		"target_date": str(doc.target_date),
		"department": doc.department,
		"planned_target": flt(doc.planned_target) if cint(doc.has_planned_target) else None,
		"has_planned_target": bool(cint(doc.has_planned_target)),
		"reason": doc.reason or "",
	}


@frappe.whitelist()
def save_planned_targets(entries) -> dict:
	"""Bulk upsert whole-department planned target rows from the Planned Target tab."""

	require_write_access()
	if isinstance(entries, str):
		entries = json.loads(entries)
	if not isinstance(entries, list):
		frappe.throw(_("Entries must be a list."))

	seen_keys = set()
	saved = []
	for entry in entries:
		if not isinstance(entry, dict):
			continue
		target_date = entry.get("target_date")
		department = cstr(entry.get("department")).strip()
		style = cstr(entry.get("style")).strip()
		if style:
			frappe.throw(_("Planned Target must be entered for the whole department, not per style."))
		if not target_date or not department:
			continue
		key = (str(getdate(target_date)), department)
		if key in seen_keys:
			frappe.throw(_("Duplicate target entry for {0} · {1}.").format(_format_short_date(key[0]), department))
		seen_keys.add(key)
		result = _upsert_record(
			target_date,
			department,
			planned_target=entry.get("planned_target"),
			update_planned=True,
		)
		if result:
			saved.append(result)
	_expire_range_report_jobs()
	return {"saved": saved, "count": len(saved)}


@frappe.whitelist()
def save_reason(target_date, department, reason="") -> dict:
	"""Save or clear the Reason for a single (date, department) row inline."""

	require_write_access()
	result = _upsert_record(
		target_date,
		department,
		reason=reason,
		update_reason=True,
	)
	_expire_range_report_jobs()
	return {
		"target_date": str(getdate(target_date)),
		"department": cstr(department).strip(),
		"reason": result["reason"] if result else "",
		"name": result["name"] if result else "",
	}
