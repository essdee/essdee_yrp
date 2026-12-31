"""Backend runners and capabilities for Cutting & Finishing Work Entry Reports."""

from __future__ import annotations

import json
from collections.abc import Mapping

import frappe
from frappe import _
from frappe.utils import cint, flt, getdate

from essdee_yrp.hr.work_entry import (
	CUTTING_DESIGNATIONS,
	DEFAULT_UOM,
	FINISHING_DESIGNATIONS,
	MAX_PAGE_LENGTH,
	WORK_ENTRY_DETAIL_DOCTYPE,
	WORK_ENTRY_DOCTYPE,
	_check_scope_access,
	_format_number,
	_format_qty_by_uom,
	_resolve_role_profile,
	get_cutting_work_entry_capability,
	get_finishing_work_entry_capability,
	search_hr_employees,
)


def can_read_cutting_work_entry_report() -> bool:
	return bool(
		get_cutting_work_entry_capability()["can_read"]
		and frappe.has_permission(WORK_ENTRY_DOCTYPE, ptype="read")
	)


def can_read_finishing_work_entry_report() -> bool:
	return bool(
		get_finishing_work_entry_capability()["can_read"]
		and frappe.has_permission(WORK_ENTRY_DOCTYPE, ptype="read")
	)


def require_cutting_access() -> None:
	_check_scope_access("cutting")
	frappe.has_permission(WORK_ENTRY_DOCTYPE, ptype="read", throw=True)


def require_finishing_access() -> None:
	_check_scope_access("finishing")
	frappe.has_permission(WORK_ENTRY_DOCTYPE, ptype="read", throw=True)


def work_entry_report_dependency_doctypes(filters=None) -> list[str]:
	return [WORK_ENTRY_DOCTYPE, WORK_ENTRY_DETAIL_DOCTYPE]


def _parse_employees(value) -> list[str]:
	if value is None:
		return []
	if isinstance(value, str):
		text = value.strip()
		if not text:
			return []
		if text[0] in ("[", "{", '"'):
			try:
				parsed = json.loads(text)
			except ValueError:
				items = text.split(",")
			else:
				if isinstance(parsed, (list, tuple)):
					items = parsed
				else:
					items = [parsed]
		else:
			items = text.split(",")
	elif isinstance(value, dict):
		items = [value]
	elif isinstance(value, (list, tuple, set)):
		items = value
	else:
		items = [value]

	result: list[str] = []
	seen: set[str] = set()
	for item in items:
		if item is None:
			continue
		if isinstance(item, dict):
			raw = item.get("name") or item.get("employee") or item.get("value") or ""
		else:
			raw = item
		cleaned = str(raw).strip()
		if cleaned and cleaned not in seen:
			seen.add(cleaned)
			result.append(cleaned)
	return result


def _clean_emp_name(emp_id: str, raw_name: str) -> str:
	emp = str(emp_id or "").strip()
	name_val = str(raw_name or "").strip()
	if emp and name_val:
		suffix = f"({emp})"
		if name_val.endswith(suffix):
			name_val = name_val[: -len(suffix)].strip()
	return name_val


def _quiet_hr_call(fn, default=None):
	msg_log = getattr(frappe.local, "message_log", None)
	msg_count = len(msg_log) if isinstance(msg_log, list) else None
	err_log = getattr(frappe.local, "error_log", None)
	err_count = len(err_log) if isinstance(err_log, list) else None
	try:
		return fn()
	except Exception:
		return default
	finally:
		if msg_count is not None:
			del msg_log[msg_count:]
		if err_count is not None:
			del err_log[err_count:]


def _fetch_hr_employee_names(emp_ids: list[str]) -> list[dict]:
	from essdee_yrp.hr import payroll

	site = payroll.PayrollHrSite.connect()
	res = site.call(
		"frappe.client.get_list",
		doctype="Employee",
		fields=["name", "employee_name"],
		filters=[["name", "in", emp_ids]],
		limit_page_length=0,
	)
	if isinstance(res, list):
		return res
	list_res = site.get_list(
		"Employee",
		["name", "employee_name"],
		[["name", "in", emp_ids]],
		limit=max(len(emp_ids), 20),
	)
	return list_res if isinstance(list_res, list) else []


def _resolve_employee_names_bulk(entries: list[dict]) -> dict[str, str]:
	resolved: dict[str, str] = {}
	all_emp_ids: set[str] = set()
	for entry in entries:
		emp_id = (entry.get("employee") or "").strip()
		if not emp_id:
			continue
		all_emp_ids.add(emp_id)
		cleaned = _clean_emp_name(emp_id, entry.get("employee_name") or "")
		if cleaned and cleaned != emp_id and emp_id not in resolved:
			resolved[emp_id] = cleaned

	missing = sorted(eid for eid in all_emp_ids if eid not in resolved)
	if not missing:
		return resolved

	if frappe.db.exists("DocType", "Employee"):
		for row in frappe.get_all(
			"Employee",
			filters={"name": ["in", missing]},
			fields=["name", "employee_name"],
			limit_page_length=0,
		):
			eid = (row.get("name") or "").strip()
			ename = _clean_emp_name(eid, row.get("employee_name") or "")
			if eid and ename and ename != eid:
				resolved[eid] = ename

	still_missing = [eid for eid in missing if eid not in resolved]
	if (
		still_missing
		and frappe.db.exists("DocType", "SD YRP Cutter")
		and frappe.get_meta("SD YRP Cutter").has_field("employee")
	):
		for row in frappe.get_all(
			"SD YRP Cutter",
			filters={"employee": ["in", still_missing]},
			fields=["employee", "employee_name"],
			limit_page_length=0,
		):
			eid = (row.get("employee") or "").strip()
			ename = _clean_emp_name(eid, row.get("employee_name") or "")
			if eid and ename and ename != eid and eid not in resolved:
				resolved[eid] = ename

	still_missing = [eid for eid in still_missing if eid not in resolved]
	if still_missing:
		hr_rows = _quiet_hr_call(lambda: _fetch_hr_employee_names(still_missing), default=[])
		for row in hr_rows or []:
			if not isinstance(row, dict):
				continue
			eid = (row.get("name") or "").strip()
			ename = _clean_emp_name(eid, row.get("employee_name") or "")
			if eid and ename and ename != eid and eid not in resolved:
				resolved[eid] = ename

	return resolved


def _coerce_filters(filters) -> dict:
	if filters is None:
		return {}
	if isinstance(filters, str):
		raw = filters.strip()
		if not raw:
			return {}
		try:
			parsed = frappe.parse_json(raw)
		except (TypeError, ValueError) as exc:
			raise frappe.ValidationError(_("Filters must be a valid JSON object.")) from exc
		if not isinstance(parsed, Mapping):
			frappe.throw(_("Filters must be a valid JSON object."), frappe.ValidationError)
		return dict(parsed)
	if isinstance(filters, Mapping):
		return dict(filters)
	frappe.throw(_("Filters must be an object."), frappe.ValidationError)


def _parse_optional_date(value):
	if value is None:
		return None
	if isinstance(value, str) and not value.strip():
		return None
	try:
		return getdate(value)
	except Exception as exc:
		raise frappe.ValidationError(_("Invalid date: {0}").format(value)) from exc


def _extract_filter_employees(parsed_filters: dict) -> list[str]:
	raw_employees = parsed_filters.get("employees")
	if raw_employees not in (None, "", [], ()):
		employees = _parse_employees(raw_employees)
		if employees:
			return employees
	return _parse_employees(parsed_filters.get("employee"))


def _summarize_cutting_children(rows: list[dict]) -> dict:
	"""Aggregate Cutting detail rows into Pcs qty, Dozen qty (pieces / 12), formatted label, and salaries."""
	pcs_qty = 0.0
	dozen_pcs_qty = 0.0
	pcs_salary = 0.0
	dozen_salary = 0.0
	for row in rows:
		qty = flt(row.get("qty")) or flt(row.get("total_qty"))
		amt = flt(row.get("amount"))
		uom = (row.get("uom") or DEFAULT_UOM).strip() or DEFAULT_UOM
		if uom == "Dozen":
			if qty > 0:
				dozen_pcs_qty += qty
			dozen_salary += amt
		else:
			if qty > 0:
				pcs_qty += qty
			pcs_salary += amt

	pcs_qty = flt(pcs_qty, 2)
	dozen_qty = flt(dozen_pcs_qty / 12.0, 2) if dozen_pcs_qty > 0 else 0.0
	parts: list[str] = []
	if pcs_qty > 0:
		parts.append(f"{_format_number(pcs_qty)} Pcs")
	if dozen_qty > 0:
		parts.append(f"{_format_number(dozen_qty)} Dozen")
	label = " · ".join(parts) or "0"
	return {
		"pcs_qty": pcs_qty,
		"dozen_qty": dozen_qty,
		"dozen_pcs_qty": flt(dozen_pcs_qty, 2),
		"qty_by_uom": label,
		"pcs_salary": flt(pcs_salary, 2),
		"dozen_salary": flt(dozen_salary, 2),
	}


def _aggregate_employee_entries(
	scope: str,
	emp_id: str,
	emp_entries: list[dict],
	details_by_parent: dict[str, list[dict]],
	resolved_names: dict[str, str],
) -> tuple[dict, list[dict]]:
	emp_children: list[dict] = []
	emp_advance = 0.0
	emp_qty = 0.0
	emp_value = 0.0
	distinct_dates: set[str] = set()

	for entry in emp_entries:
		if entry.get("date"):
			distinct_dates.add(str(getdate(entry["date"])))
		children = details_by_parent.get(entry["name"], [])
		entry_val = flt(entry.get("total_amount"))
		if entry_val == 0.0 and children:
			entry_val = sum(flt(c.get("amount")) for c in children)
		entry_qty = flt(entry.get("total_qty"))
		if entry_qty == 0.0 and children:
			entry_qty = sum(flt(c.get("total_qty")) or flt(c.get("qty")) for c in children)

		if children:
			emp_children.extend(children)
		elif entry_qty > 0 or entry_val > 0:
			emp_children.append(
				{
					"uom": DEFAULT_UOM,
					"qty": entry_qty,
					"total_qty": entry_qty,
					"amount": entry_val,
				}
			)

		emp_advance += flt(entry.get("advance"))
		emp_qty += entry_qty
		emp_value += entry_val

	unique_ops = list(
		dict.fromkeys(
			(c.get("operation") or "").strip()
			for c in emp_children
			if (c.get("operation") or "").strip()
		)
	)
	resolved_name = resolved_names.get(emp_id) or emp_id
	sorted_entry_names = [e["name"] for e in emp_entries if e.get("name")]

	emp_salary_amount = flt(emp_value, 2)
	emp_adv_rounded = flt(emp_advance, 2) if scope == "finishing" else 0.0
	emp_net_total_value = (
		flt(emp_salary_amount - emp_adv_rounded, 2)
		if scope == "finishing"
		else emp_salary_amount
	)

	if scope == "cutting":
		cut_info = _summarize_cutting_children(emp_children)
		qty_by_uom_label = cut_info["qty_by_uom"]
		pcs_qty = cut_info["pcs_qty"]
		dozen_qty = cut_info["dozen_qty"]
		pcs_salary = cut_info["pcs_salary"]
		dozen_salary = cut_info["dozen_salary"]
	else:
		qty_by_uom_label, _emp_uom_map = _format_qty_by_uom(emp_children)
		pcs_qty = 0.0
		dozen_qty = 0.0
		pcs_salary = 0.0
		dozen_salary = 0.0

	row = {
		"employee": emp_id,
		"employee_name": resolved_name,
		"operation": ", ".join(unique_ops) or ("Cutting" if scope == "cutting" else "—"),
		"day_count": len(distinct_dates),
		"advance": emp_adv_rounded,
		"total_qty": flt(emp_qty, 2),
		"pcs_qty": pcs_qty,
		"dozen_qty": dozen_qty,
		"qty_by_uom": qty_by_uom_label,
		"pcs_salary": pcs_salary,
		"dozen_salary": dozen_salary,
		"salary_amount": emp_salary_amount,
		"total_value": emp_net_total_value,
		"work_entries": sorted_entry_names,
	}
	return row, emp_children


def _run_work_entry_report(scope: str, report_mode: str, filters, progress=None) -> dict:
	parsed_filters = _coerce_filters(filters)
	employees = _extract_filter_employees(parsed_filters)

	query_filters: list = [
		["docstatus", "=", 1],
		["entry_type", "=", "Cutting" if scope == "cutting" else "Manual"],
	]

	if report_mode == "daily":
		target_date = _parse_optional_date(parsed_filters.get("date"))
		if not target_date:
			frappe.throw(_("Date is required."), frappe.ValidationError)
		query_filters.append(["date", "=", target_date])
	else:
		from_date = _parse_optional_date(parsed_filters.get("from_date"))
		to_date = _parse_optional_date(parsed_filters.get("to_date"))
		if from_date and to_date and from_date > to_date:
			frappe.throw(_("From Date cannot be after To Date."), frappe.ValidationError)
		if not from_date and not to_date and not employees:
			frappe.throw(
				_("Select From Date, To Date, or at least one Employee."),
				frappe.ValidationError,
			)
		if from_date:
			query_filters.append(["date", ">=", from_date])
		if to_date:
			query_filters.append(["date", "<=", to_date])

	if employees:
		query_filters.append(["employee", "in", employees])

	entries = frappe.get_all(
		WORK_ENTRY_DOCTYPE,
		filters=query_filters,
		fields=[
			"name",
			"date",
			"employee",
			"employee_name",
			"employee_designation",
			"advance",
			"total_qty",
			"total_amount",
		],
		order_by="date desc, employee asc, name asc",
		limit_page_length=0,
	)

	entry_names = [e["name"] for e in entries if e.get("name")]
	details_by_parent: dict[str, list[dict]] = {}
	if entry_names:
		child_rows = frappe.get_all(
			WORK_ENTRY_DETAIL_DOCTYPE,
			filters={
				"parent": ["in", entry_names],
				"parenttype": WORK_ENTRY_DOCTYPE,
			},
			fields=["parent", "operation", "uom", "qty", "total_qty", "amount"],
			order_by="idx asc",
			limit_page_length=0,
		)
		for child in child_rows:
			details_by_parent.setdefault(child["parent"], []).append(child)

	resolved_names = _resolve_employee_names_bulk(entries)

	entries_by_day: dict[str, list[dict]] = {}
	for entry in entries:
		if not entry.get("date"):
			continue
		day_iso = str(getdate(entry["date"]))
		entries_by_day.setdefault(day_iso, []).append(entry)

	sorted_days = sorted(entries_by_day.keys(), reverse=True)
	total_days = len(sorted_days)
	days: list[dict] = []
	distinct_employees_across_days: set[str] = set()
	all_child_rows: list[dict] = []
	entries_by_emp_overall: dict[str, list[dict]] = {}

	if total_days == 0:
		if progress:
			progress(1, 1)
	else:
		for idx, day_iso in enumerate(sorted_days, start=1):
			day_entries = entries_by_day[day_iso]
			by_emp: dict[str, list[dict]] = {}
			for entry in day_entries:
				emp_id = (entry.get("employee") or "").strip()
				by_emp.setdefault(emp_id, []).append(entry)
				entries_by_emp_overall.setdefault(emp_id, []).append(entry)

			day_rows: list[dict] = []
			day_child_rows: list[dict] = []
			for emp_id in sorted(by_emp.keys()):
				emp_entries = sorted(by_emp[emp_id], key=lambda e: e.get("name") or "")
				if emp_id:
					distinct_employees_across_days.add(emp_id)

				agg_row, emp_children = _aggregate_employee_entries(
					scope,
					emp_id,
					emp_entries,
					details_by_parent,
					resolved_names,
				)
				day_child_rows.extend(emp_children)
				day_rows.append({"date": day_iso, **agg_row})

			all_child_rows.extend(day_child_rows)
			if scope == "cutting":
				day_cut_info = _summarize_cutting_children(day_child_rows)
				day_qty_by_uom_label = day_cut_info["qty_by_uom"]
				day_pcs_qty = day_cut_info["pcs_qty"]
				day_dozen_qty = day_cut_info["dozen_qty"]
				day_pcs_salary = day_cut_info["pcs_salary"]
				day_dozen_salary = day_cut_info["dozen_salary"]
			else:
				day_qty_by_uom_label, _day_uom_map = _format_qty_by_uom(day_child_rows)
				day_pcs_qty = 0.0
				day_dozen_qty = 0.0
				day_pcs_salary = 0.0
				day_dozen_salary = 0.0

			day_entry_count = sum(len(r["work_entries"]) for r in day_rows)
			days.append(
				{
					"date": day_iso,
					"employee_count": len(day_rows),
					"entry_count": day_entry_count,
					"total_advance": flt(sum(r["advance"] for r in day_rows), 2) if scope == "finishing" else 0.0,
					"total_qty": flt(sum(r["total_qty"] for r in day_rows), 2),
					"pcs_qty": day_pcs_qty,
					"dozen_qty": day_dozen_qty,
					"qty_by_uom": day_qty_by_uom_label,
					"pcs_salary": day_pcs_salary,
					"dozen_salary": day_dozen_salary,
					"total_salary_amount": flt(sum(r["salary_amount"] for r in day_rows), 2),
					"total_value": flt(sum(r["total_value"] for r in day_rows), 2),
					"rows": day_rows,
				}
			)
			if progress:
				progress(idx, total_days)

	summary_rows: list[dict] = []
	for emp_id in sorted(entries_by_emp_overall.keys()):
		emp_entries = sorted(
			entries_by_emp_overall[emp_id],
			key=lambda e: (str(getdate(e["date"])) if e.get("date") else "", e.get("name") or ""),
		)
		summary_row, _summary_children = _aggregate_employee_entries(
			scope,
			emp_id,
			emp_entries,
			details_by_parent,
			resolved_names,
		)
		summary_rows.append(summary_row)

	if scope == "cutting":
		grand_cut_info = _summarize_cutting_children(all_child_rows)
		grand_qty_by_uom_label = grand_cut_info["qty_by_uom"]
		grand_pcs_qty = grand_cut_info["pcs_qty"]
		grand_dozen_qty = grand_cut_info["dozen_qty"]
		grand_pcs_salary = grand_cut_info["pcs_salary"]
		grand_dozen_salary = grand_cut_info["dozen_salary"]
	else:
		grand_qty_by_uom_label, _grand_uom_map = _format_qty_by_uom(all_child_rows)
		grand_pcs_qty = 0.0
		grand_dozen_qty = 0.0
		grand_pcs_salary = 0.0
		grand_dozen_salary = 0.0

	return {
		"scope": scope,
		"report_mode": report_mode,
		"days": days,
		"summary_rows": summary_rows,
		"totals": {
			"day_count": len(days),
			"row_count": sum(len(d["rows"]) for d in days),
			"summary_row_count": len(summary_rows),
			"employee_count": len(distinct_employees_across_days),
			"total_advance": flt(sum(d["total_advance"] for d in days), 2) if scope == "finishing" else 0.0,
			"total_qty": flt(sum(d["total_qty"] for d in days), 2),
			"pcs_qty": grand_pcs_qty,
			"dozen_qty": grand_dozen_qty,
			"qty_by_uom": grand_qty_by_uom_label,
			"pcs_salary": grand_pcs_salary,
			"dozen_salary": grand_dozen_salary,
			"total_salary_amount": flt(sum(d["total_salary_amount"] for d in days), 2),
			"total_value": flt(sum(d["total_value"] for d in days), 2),
		},
	}


def run_cutting_daily(filters, progress=None) -> dict:
	require_cutting_access()
	return _run_work_entry_report("cutting", "daily", filters, progress=progress)


def run_cutting_range(filters, progress=None) -> dict:
	require_cutting_access()
	return _run_work_entry_report("cutting", "range", filters, progress=progress)


def run_finishing_daily(filters, progress=None) -> dict:
	require_finishing_access()
	return _run_work_entry_report("finishing", "daily", filters, progress=progress)


def run_finishing_range(filters, progress=None) -> dict:
	require_finishing_access()
	return _run_work_entry_report("finishing", "range", filters, progress=progress)


def _merge_candidate(
	candidates: dict[str, dict],
	emp_id: str,
	employee_name: str = "",
	designation: str = "",
) -> None:
	eid = str(emp_id or "").strip()
	if not eid:
		return
	clean_name = _clean_emp_name(eid, employee_name)
	clean_desig = str(designation or "").strip()
	existing = candidates.get(eid)
	if existing is None:
		candidates[eid] = {
			"employee_name": clean_name if clean_name and clean_name != eid else "",
			"designation": clean_desig,
		}
		return
	if not existing["employee_name"] and clean_name and clean_name != eid:
		existing["employee_name"] = clean_name
	if not existing["designation"] and clean_desig:
		existing["designation"] = clean_desig


@frappe.whitelist()
def search_work_entry_report_employees(txt="", department_scope="", page_length=25) -> list[dict]:
	scope = _check_scope_access(department_scope)
	profile = _resolve_role_profile(scope)
	allowed_entry_types = list(profile["entry_types"])
	limit = min(max(cint(page_length or 25), 1), MAX_PAGE_LENGTH)
	query = str(txt or "").strip()
	query_low = query.lower()

	if scope == "cutting" or allowed_entry_types == ["Cutting"]:
		entry_types = ["Cutting"]
		include_cutters = True
		hr_designations = CUTTING_DESIGNATIONS
	elif scope == "finishing" or allowed_entry_types == ["Manual"]:
		entry_types = ["Manual"]
		include_cutters = False
		hr_designations = FINISHING_DESIGNATIONS
	else:
		entry_types = ["Cutting", "Manual"]
		include_cutters = True
		hr_designations = None

	has_local_emp = bool(frappe.db.exists("DocType", "Employee"))
	matching_local_emp_ids: list[str] = []
	if query and has_local_emp:
		matching_local_emp_ids = frappe.get_all(
			"Employee",
			or_filters=[
				["name", "like", f"%{query}%"],
				["employee_name", "like", f"%{query}%"],
			],
			pluck="name",
			limit_page_length=limit * 2,
		)

	type_placeholders = ", ".join(["%s"] * len(entry_types))
	sql_params: list = list(entry_types)
	search_clause = ""
	if query:
		like_pat = f"%{query_low}%"
		sub_clauses = [
			"LOWER(employee) LIKE %s",
			"LOWER(COALESCE(employee_name, '')) LIKE %s",
		]
		sql_params.extend([like_pat, like_pat])
		if matching_local_emp_ids:
			emp_placeholders = ", ".join(["%s"] * len(matching_local_emp_ids))
			sub_clauses.append(f"employee IN ({emp_placeholders})")
			sql_params.extend(matching_local_emp_ids)
		search_clause = f"AND ({' OR '.join(sub_clauses)})"

	sql_params.append(limit * 2)
	we_rows = frappe.db.sql(
		f"""
		SELECT
			TRIM(employee) AS employee,
			MAX(
				CASE
					WHEN TRIM(COALESCE(employee_name, '')) NOT IN ('', TRIM(employee))
					THEN TRIM(employee_name)
					ELSE NULL
				END
			) AS employee_name,
			MAX(NULLIF(TRIM(employee_designation), '')) AS employee_designation
		FROM `tabSD YRP Work Entry`
		WHERE docstatus = 1
			AND COALESCE(TRIM(employee), '') != ''
			AND entry_type IN ({type_placeholders})
			{search_clause}
		GROUP BY TRIM(employee)
		ORDER BY TRIM(employee) ASC
		LIMIT %s
		""",
		tuple(sql_params),
		as_dict=True,
	)

	candidates: dict[str, dict] = {}
	for row in we_rows:
		_merge_candidate(
			candidates,
			row.get("employee") or "",
			row.get("employee_name") or "",
			row.get("employee_designation") or "",
		)

	if (
		include_cutters
		and frappe.db.exists("DocType", "SD YRP Cutter")
		and frappe.get_meta("SD YRP Cutter").has_field("employee")
	):
		cutter_rows = frappe.get_all(
			"SD YRP Cutter",
			filters={"piece_rate": 1, "employee": ["is", "set"]},
			fields=["cutter", "employee", "employee_name"],
			order_by="employee asc",
			limit_page_length=0,
		)
		for row in cutter_rows:
			eid = (row.get("employee") or "").strip()
			if not eid:
				continue
			ename = _clean_emp_name(eid, row.get("employee_name") or "")
			if query_low and not (
				query_low in eid.lower()
				or query_low in ename.lower()
				or eid in matching_local_emp_ids
			):
				continue
			_merge_candidate(candidates, eid, ename)

	if candidates and has_local_emp:
		needs_local = [
			eid
			for eid, info in candidates.items()
			if not info["employee_name"] or not info["designation"]
		]
		if needs_local:
			for row in frappe.get_all(
				"Employee",
				filters={"name": ["in", needs_local]},
				fields=["name", "employee_name", "designation"],
				limit_page_length=0,
			):
				_merge_candidate(
					candidates,
					row.get("name") or "",
					row.get("employee_name") or "",
					row.get("designation") or "",
				)

	hr_rows = _quiet_hr_call(
		lambda: search_hr_employees(txt=query, page_length=limit, designations=hr_designations),
		default=[],
	)
	for row in hr_rows or []:
		if not isinstance(row, dict):
			continue
		_merge_candidate(
			candidates,
			row.get("name") or "",
			row.get("employee_name") or "",
			row.get("designation") or "",
		)

	results: list[dict] = []
	for eid, info in candidates.items():
		emp_name = info["employee_name"]
		designation = info["designation"]
		results.append(
			{
				"name": eid,
				"label": f"{emp_name} ({eid})" if emp_name and emp_name != eid else eid,
				"employee_name": emp_name or eid,
				"description": designation or eid,
			}
		)
		if len(results) >= limit:
			break
	return results
