"""Tests for Cutting & Finishing Work Entry Reports."""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import frappe
from frappe.tests.utils import FrappeTestCase
from yrp.web_reports.background import needs_background
from yrp.web_reports.jobs import execute_report_job, get_report_job, run_web_report
from yrp.web_reports.registry import clear_web_report_cache, get_web_report, get_web_reports

from essdee_yrp import setup
from essdee_yrp.cutting import reports as cutting_reports
from essdee_yrp.cutting import web_capabilities as cutting_web_capabilities
from essdee_yrp.finishing import web_workspace as finishing_web_workspace
from essdee_yrp.hr import payroll, work_entry_report
from essdee_yrp.hr.test_work_entry import (
	_create_rate,
	_ensure_test_employee,
	_ensure_test_item,
	_ensure_test_lot,
)
from essdee_yrp.report_export import get_export_permission

TEST_ITEM_1 = "_TEST-WER-ITEM-001"
TEST_ITEM_2 = "_TEST-WER-ITEM-002"
TEST_LOT_1 = "_TEST-WER-LOT-001"
TEST_LOT_2 = "_TEST-WER-LOT-002"

USER_CUTTING = "wer.cutting.user@example.com"
USER_FINISHING = "wer.finishing.user@example.com"
USER_PROD_MGR = "wer.prod.mgr@example.com"
USER_HR_MGR = "wer.hr.mgr@example.com"
USER_FACTORY_MGR = "wer.factory.mgr@example.com"
USER_SALES = "wer.sales.user@example.com"


def _ensure_role(role_name: str) -> None:
	if not frappe.db.exists("Role", role_name):
		frappe.get_doc({"doctype": "Role", "role_name": role_name, "desk_access": 1}).insert(
			ignore_permissions=True
		)


def _ensure_user_with_exact_roles(email: str, first_name: str, roles: list[str]) -> str:
	for r in roles:
		_ensure_role(r)
	if not frappe.db.exists("User", email):
		user_doc = frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": first_name,
				"enabled": 1,
				"send_welcome_email": 0,
			}
		).insert(ignore_permissions=True)
	else:
		user_doc = frappe.get_doc("User", email)
	user_doc.set("roles", [{"role": r} for r in roles])
	user_doc.save(ignore_permissions=True)
	frappe.clear_cache(user=email)
	return email


class TestWorkEntryReport(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		_ensure_role("Production Manager")
		frappe.reload_doc("essdee_yrp", "doctype", "sd_yrp_work_entry", force=True)
		frappe.clear_cache(doctype="SD YRP Work Entry")

	def setUp(self):
		super().setUp()
		frappe.set_user("Administrator")
		clear_web_report_cache()
		setup.ensure_work_entry_operations()
		self.item1 = _ensure_test_item(TEST_ITEM_1)
		self.item2 = _ensure_test_item(TEST_ITEM_2)
		self.lot1 = _ensure_test_lot(TEST_LOT_1, self.item1)
		self.lot2 = _ensure_test_lot(TEST_LOT_2, self.item2)

		_create_rate(self.item1, "Cutting", 3.0, status="Approved", uom="Pcs")
		_create_rate(self.item2, "Cutting", 24.0, status="Approved", uom="Dozen")
		_create_rate(self.item1, "Ironing", 2.0, status="Approved", uom="Pcs")
		_create_rate(self.item2, "Packing", 5.0, status="Approved", uom="Pcs")
		_create_rate(self.item2, "Box Folding", 1.5, status="Approved", uom="Dozen")

	def tearDown(self):
		frappe.set_user("Administrator")
		clear_web_report_cache()
		frappe.db.rollback()
		super().tearDown()

	def _make_work_entry(
		self,
		*,
		entry_type: str,
		date_str: str,
		employee: str,
		employee_name: str = "",
		employee_designation: str = "",
		advance: float = 0.0,
		details: list[dict],
		submit: bool = True,
		cancel: bool = False,
	):
		doc = frappe.get_doc(
			{
				"doctype": "SD YRP Work Entry",
				"entry_type": entry_type,
				"date": date_str,
				"unit": "Unit - 2",
				"employee": employee,
				"employee_name": employee_name,
				"employee_designation": employee_designation,
				"advance": advance,
				"details": details,
			}
		)
		doc.insert(ignore_permissions=True)
		if submit or cancel:
			doc.flags.ignore_permissions = True
			doc.submit()
		if cancel:
			doc.flags.ignore_permissions = True
			doc.cancel()
		return doc

	def test_web_report_registry_and_background_policy(self):
		all_reports = get_web_reports()
		expected_keys = (
			"cutting-work-entry-daily",
			"cutting-work-entry-range",
			"finishing-work-entry-daily",
			"finishing-work-entry-range",
		)
		for key in expected_keys:
			self.assertIn(key, all_reports)
			entry = get_web_report(key)
			self.assertEqual(entry.kind, "callable")
			self.assertEqual(entry.permission_doctypes, ("SD YRP Work Entry",))
			self.assertEqual(entry.filters["employee"], "Data")
			self.assertEqual(entry.filters["employees"], "JSON")
			self.assertEqual(
				work_entry_report.work_entry_report_dependency_doctypes(),
				["SD YRP Work Entry", "SD YRP Work Entry Detail"],
			)

		self.assertFalse(
			needs_background(get_web_report("cutting-work-entry-daily"), {"date": "2032-01-10"})
		)
		self.assertFalse(
			needs_background(get_web_report("finishing-work-entry-daily"), {"date": "2032-01-10"})
		)
		self.assertTrue(
			needs_background(
				get_web_report("cutting-work-entry-range"),
				{"from_date": "2032-01-10", "to_date": "2032-01-10"},
			)
		)
		self.assertTrue(
			needs_background(
				get_web_report("finishing-work-entry-range"),
				{"employees": ["EMP-001"]},
			)
		)

	def test_parse_employees_variants(self):
		parse = work_entry_report._parse_employees
		self.assertEqual(parse(None), [])
		self.assertEqual(parse(""), [])
		self.assertEqual(parse("   "), [])
		self.assertEqual(parse('["SD0200112", " SD0200113 ", "", "SD0200112"]'), ["SD0200112", "SD0200113"])
		self.assertEqual(
			parse('[{"name": "SD0200112"}, {"name": "SD0200114"}, {"name": ""}]'),
			["SD0200112", "SD0200114"],
		)
		self.assertEqual(parse("SD0200112, SD0200115 , SD0200112,"), ["SD0200112", "SD0200115"])
		self.assertEqual(
			parse((" SD0200112 ", {"name": "SD0200116"}, None, "")),
			["SD0200112", "SD0200116"],
		)

	def test_validation_errors(self):
		for runner in (work_entry_report.run_cutting_daily, work_entry_report.run_finishing_daily):
			with self.assertRaisesRegex(frappe.ValidationError, "Date is required"):
				runner({})
			with self.assertRaisesRegex(frappe.ValidationError, "Date is required"):
				runner({"date": "   "})

		for runner in (work_entry_report.run_cutting_range, work_entry_report.run_finishing_range):
			with self.assertRaisesRegex(frappe.ValidationError, "From Date cannot be after To Date"):
				runner({"from_date": "2032-02-15", "to_date": "2032-02-10"})
			with self.assertRaisesRegex(
				frappe.ValidationError, "Select From Date, To Date, or at least one Employee"
			):
				runner({})
			with self.assertRaisesRegex(
				frappe.ValidationError, "Select From Date, To Date, or at least one Employee"
			):
				runner({"from_date": "", "to_date": "", "employees": "[]"})

	def test_daily_sync_execution_cutting_and_finishing(self):
		report_date = "2032-03-05"
		cut_we = self._make_work_entry(
			entry_type="Cutting",
			date_str=report_date,
			employee="WER-CUT-01",
			employee_name="PANDIYAN (WER-CUT-01)",
			advance=99.0,  # Cutting forces advance to 0
			details=[
				{"lot": self.lot1, "item": self.item1, "operation": "Cutting", "uom": "Pcs", "qty": 100},
				{"lot": self.lot2, "item": self.item2, "operation": "Cutting", "uom": "Dozen", "qty": 60},
			],
		)
		fin_we = self._make_work_entry(
			entry_type="Manual",
			date_str=report_date,
			employee="WER-FIN-01",
			employee_name="UTHIRAM",
			advance=75.5,
			details=[
				{"lot": self.lot1, "item": self.item1, "operation": "Ironing", "uom": "Pcs", "qty": 50},
				{"lot": self.lot2, "item": self.item2, "operation": "Packing", "uom": "Pcs", "qty": 30},
			],
		)

		# Draft and Cancelled entries on the same date must be excluded
		self._make_work_entry(
			entry_type="Cutting",
			date_str=report_date,
			employee="WER-CUT-DRAFT",
			employee_name="Draft Cutter",
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Cutting", "uom": "Pcs", "qty": 40}],
			submit=False,
		)
		self._make_work_entry(
			entry_type="Manual",
			date_str=report_date,
			employee="WER-FIN-CANCEL",
			employee_name="Cancelled Finisher",
			advance=25.0,
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Ironing", "uom": "Pcs", "qty": 25}],
			cancel=True,
		)

		cut_res = run_web_report("cutting-work-entry-daily", {"date": report_date})
		self.assertEqual(cut_res["mode"], "sync")
		self.assertEqual(cut_res["scope"], "cutting")
		self.assertEqual(cut_res["report_mode"], "daily")
		self.assertEqual(len(cut_res["days"]), 1)

		cut_day = cut_res["days"][0]
		self.assertEqual(cut_day["date"], report_date)
		self.assertEqual(cut_day["employee_count"], 1)
		self.assertEqual(cut_day["entry_count"], 1)
		self.assertEqual(cut_day["total_advance"], 0.0)
		self.assertEqual(cut_day["total_qty"], 160.0)
		self.assertEqual(cut_day["pcs_qty"], 100.0)
		self.assertEqual(cut_day["dozen_qty"], 5.0)
		self.assertEqual(cut_day["qty_by_uom"], "100 Pcs · 5 Dozen")
		self.assertEqual(cut_day["pcs_salary"], 300.0)
		self.assertEqual(cut_day["dozen_salary"], 120.0)
		# 100 * 3.0 + (24.0 / 12) * 60 = 300 + 120 = 420.0
		self.assertEqual(cut_day["total_value"], 420.0)
		self.assertEqual(
			cut_day["rows"],
			[
				{
					"date": report_date,
					"employee": "WER-CUT-01",
					"employee_name": "PANDIYAN",
					"operation": "Cutting",
					"day_count": 1,
					"advance": 0.0,
					"total_qty": 160.0,
					"pcs_qty": 100.0,
					"dozen_qty": 5.0,
					"qty_by_uom": "100 Pcs · 5 Dozen",
					"pcs_salary": 300.0,
					"dozen_salary": 120.0,
					"salary_amount": 420.0,
					"total_value": 420.0,
					"work_entries": [cut_we.name],
				}
			],
		)
		self.assertEqual(
			cut_res["totals"],
			{
				"day_count": 1,
				"row_count": 1,
				"summary_row_count": 1,
				"employee_count": 1,
				"total_advance": 0.0,
				"total_qty": 160.0,
				"pcs_qty": 100.0,
				"dozen_qty": 5.0,
				"qty_by_uom": "100 Pcs · 5 Dozen",
				"pcs_salary": 300.0,
				"dozen_salary": 120.0,
				"total_salary_amount": 420.0,
				"total_value": 420.0,
			},
		)

		fin_res = run_web_report("finishing-work-entry-daily", {"date": report_date})
		self.assertEqual(fin_res["mode"], "sync")
		self.assertEqual(fin_res["scope"], "finishing")
		self.assertEqual(fin_res["report_mode"], "daily")
		self.assertEqual(len(fin_res["days"]), 1)

		fin_day = fin_res["days"][0]
		# 50 * 2.0 + 30 * 5.0 = 100 + 150 = 250.0 salary_amount; advance = 75.5; total_value = 250.0 - 75.5 = 174.5
		self.assertEqual(
			fin_day["rows"],
			[
				{
					"date": report_date,
					"employee": "WER-FIN-01",
					"employee_name": "UTHIRAM",
					"operation": "Ironing, Packing",
					"day_count": 1,
					"advance": 75.5,
					"total_qty": 80.0,
					"pcs_qty": 0.0,
					"dozen_qty": 0.0,
					"qty_by_uom": "80 Pcs",
					"pcs_salary": 0.0,
					"dozen_salary": 0.0,
					"salary_amount": 250.0,
					"total_value": 174.5,
					"work_entries": [fin_we.name],
				}
			],
		)
		self.assertEqual(
			fin_res["totals"],
			{
				"day_count": 1,
				"row_count": 1,
				"summary_row_count": 1,
				"employee_count": 1,
				"total_advance": 75.5,
				"total_qty": 80.0,
				"pcs_qty": 0.0,
				"dozen_qty": 0.0,
				"qty_by_uom": "80 Pcs",
				"pcs_salary": 0.0,
				"dozen_salary": 0.0,
				"total_salary_amount": 250.0,
				"total_value": 174.5,
			},
		)

	def test_range_aggregation_descending_days_progress_and_employee_filtering(self):
		d1 = "2032-04-03"
		d2 = "2032-04-12"
		d3 = "2032-04-21"

		# Day 1 (2032-04-03): EMP-B (Ironing + Packing, advance=40) and EMP-A (Ironing, advance=10)
		we_d1_b = self._make_work_entry(
			entry_type="Manual",
			date_str=d1,
			employee="WER-EMP-B",
			employee_name="Bala",
			advance=40.0,
			details=[
				{"lot": self.lot1, "item": self.item1, "operation": "Ironing", "uom": "Pcs", "qty": 20},
				{"lot": self.lot2, "item": self.item2, "operation": "Packing", "uom": "Pcs", "qty": 10},
			],
		)
		we_d1_a = self._make_work_entry(
			entry_type="Manual",
			date_str=d1,
			employee="WER-EMP-A",
			employee_name="Arun",
			advance=10.0,
			details=[
				{"lot": self.lot1, "item": self.item1, "operation": "Ironing", "uom": "Pcs", "qty": 30},
			],
		)

		# Day 2 (2032-04-12): EMP-A (Box Folding in Dozen: 2 Dozen * 12 * 1.5 = 36.0, advance=0)
		we_d2_a = self._make_work_entry(
			entry_type="Manual",
			date_str=d2,
			employee="WER-EMP-A",
			employee_name="Arun",
			advance=0.0,
			details=[
				{"lot": self.lot2, "item": self.item2, "operation": "Box Folding", "uom": "Dozen", "qty": 2},
			],
		)

		# Day 3 (2032-04-21): EMP-C (Packing: 15 * 5.0 = 75.0, advance=25.0)
		we_d3_c = self._make_work_entry(
			entry_type="Manual",
			date_str=d3,
			employee="WER-EMP-C",
			employee_name="Charan",
			advance=25.0,
			details=[
				{"lot": self.lot2, "item": self.item2, "operation": "Packing", "uom": "Pcs", "qty": 15},
			],
		)

		# Cutting entry in same range must not mix into Finishing
		self._make_work_entry(
			entry_type="Cutting",
			date_str=d2,
			employee="WER-EMP-CUT",
			employee_name="Cutter",
			details=[
				{"lot": self.lot1, "item": self.item1, "operation": "Cutting", "uom": "Pcs", "qty": 200},
			],
		)

		progress_calls: list[tuple[int, int]] = []
		res = work_entry_report.run_finishing_range(
			{"from_date": "2032-04-01", "to_date": "2032-04-30"},
			progress=lambda cur, tot: progress_calls.append((cur, tot)),
		)
		self.assertEqual(progress_calls, [(1, 3), (2, 3), (3, 3)])
		self.assertEqual([d["date"] for d in res["days"]], [d3, d2, d1])

		# Within d1, employees sorted ascending: WER-EMP-A then WER-EMP-B
		d1_obj = res["days"][2]
		self.assertEqual([r["employee"] for r in d1_obj["rows"]], ["WER-EMP-A", "WER-EMP-B"])
		self.assertEqual(d1_obj["rows"][0]["work_entries"], [we_d1_a.name])
		self.assertEqual(d1_obj["rows"][1]["work_entries"], [we_d1_b.name])
		self.assertEqual(d1_obj["rows"][1]["operation"], "Ironing, Packing")
		self.assertEqual(d1_obj["rows"][1]["advance"], 40.0)
		# d1 values: EMP-A salary=60, adv=10 -> val=50; EMP-B salary=90, adv=40 -> val=50 => salary=150, adv=50, net=100
		self.assertEqual(d1_obj["total_salary_amount"], 150.0)
		self.assertEqual(d1_obj["total_advance"], 50.0)
		self.assertEqual(d1_obj["total_value"], 100.0)
		self.assertEqual(d1_obj["employee_count"], 2)
		self.assertEqual(d1_obj["entry_count"], 2)

		self.assertEqual(res["days"][1]["rows"][0]["work_entries"], [we_d2_a.name])
		self.assertEqual(res["days"][0]["rows"][0]["work_entries"], [we_d3_c.name])

		# Cumulative summary_rows across the range (1 row per employee summing all days worked)
		self.assertEqual([r["employee"] for r in res["summary_rows"]], ["WER-EMP-A", "WER-EMP-B", "WER-EMP-C"])
		emp_a_summary = res["summary_rows"][0]
		self.assertEqual(emp_a_summary["day_count"], 2)
		self.assertEqual(emp_a_summary["operation"], "Ironing, Box Folding")
		self.assertEqual(emp_a_summary["advance"], 10.0)
		self.assertEqual(emp_a_summary["salary_amount"], 96.0)
		self.assertEqual(emp_a_summary["total_value"], 86.0)
		self.assertEqual(emp_a_summary["work_entries"], [we_d1_a.name, we_d2_a.name])

		# Grand totals: 3 days, 4 rows, 3 distinct employees (A, B, C)
		# Salary = 75 + 36 + 150 = 261.0; Advance = 25 + 0 + 50 = 75.0; Total Value = 261.0 - 75.0 = 186.0
		self.assertEqual(
			res["totals"],
			{
				"day_count": 3,
				"row_count": 4,
				"summary_row_count": 3,
				"employee_count": 3,
				"total_advance": 75.0,
				"total_qty": 77.0,
				"pcs_qty": 0.0,
				"dozen_qty": 0.0,
				"qty_by_uom": "75 Pcs · 2 Dozen",
				"pcs_salary": 0.0,
				"dozen_salary": 0.0,
				"total_salary_amount": 261.0,
				"total_value": 186.0,
			},
		)

		# Single-employee filter using `employee` string (no date bounds required when employee is provided!)
		emp_a_only = run_web_report(
			"finishing-work-entry-range--test-never",
			{"employee": "WER-EMP-A"},
		)
		self.assertEqual([d["date"] for d in emp_a_only["days"]], [d2, d1])
		self.assertEqual(
			emp_a_only["totals"],
			{
				"day_count": 2,
				"row_count": 2,
				"summary_row_count": 1,
				"employee_count": 1,
				"total_advance": 10.0,
				"total_qty": 32.0,
				"pcs_qty": 0.0,
				"dozen_qty": 0.0,
				"qty_by_uom": "2 Dozen · 30 Pcs",
				"pcs_salary": 0.0,
				"dozen_salary": 0.0,
				"total_salary_amount": 96.0,
				"total_value": 86.0,
			},
		)

		# Multi-employee filter
		multi_emp = run_web_report(
			"finishing-work-entry-range--test-never",
			{
				"from_date": "2032-04-01",
				"to_date": "2032-04-30",
				"employees": ["WER-EMP-B", "WER-EMP-C"],
			},
		)
		self.assertEqual([d["date"] for d in multi_emp["days"]], [d3, d1])
		self.assertEqual(
			multi_emp["totals"],
			{
				"day_count": 2,
				"row_count": 2,
				"summary_row_count": 2,
				"employee_count": 2,
				"total_advance": 65.0,
				"total_qty": 45.0,
				"pcs_qty": 0.0,
				"dozen_qty": 0.0,
				"qty_by_uom": "45 Pcs",
				"pcs_salary": 0.0,
				"dozen_salary": 0.0,
				"total_salary_amount": 165.0,
				"total_value": 100.0,
			},
		)

		# Empty range reports determinate (1, 1) progress
		empty_progress: list[tuple[int, int]] = []
		empty_res = work_entry_report.run_cutting_range(
			{"from_date": "2035-01-01", "to_date": "2035-01-05"},
			progress=lambda cur, tot: empty_progress.append((cur, tot)),
		)
		self.assertEqual(empty_progress, [(1, 1)])
		self.assertEqual(empty_res["days"], [])
		self.assertEqual(empty_res["totals"]["day_count"], 0)
		self.assertEqual(empty_res["totals"]["qty_by_uom"], "0")

	def test_background_job_lifecycle_for_range_report(self):
		self._make_work_entry(
			entry_type="Cutting",
			date_str="2032-05-10",
			employee="WER-BG-01",
			employee_name="Background Cutter",
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Cutting", "uom": "Pcs", "qty": 50}],
		)

		enqueued_jobs: list[str] = []

		def _fake_enqueue(*args, **kwargs):
			if "job" in kwargs:
				enqueued_jobs.append(kwargs["job"])

		with (
			patch("yrp.web_reports.jobs.get_workers", return_value=[MagicMock()]),
			patch("yrp.web_reports.jobs.frappe.enqueue", side_effect=_fake_enqueue),
			patch("yrp.web_reports.jobs.frappe.db.commit"),
			patch("yrp.web_reports.jobs.frappe.db.rollback"),
		):
			bg_env = run_web_report(
				"cutting-work-entry-range",
				{"from_date": "2032-05-01", "to_date": "2032-05-31"},
				refresh=1,
			)
			self.assertEqual(bg_env["mode"], "background")
			self.assertEqual(bg_env["job"]["status"], "Queued")
			self.assertEqual(len(enqueued_jobs), 1)

			try:
				execute_report_job(enqueued_jobs[0])
				completed = get_report_job("cutting-work-entry-range", enqueued_jobs[0], include_result=1)
				self.assertEqual(completed["job"]["status"], "Completed")
				self.assertEqual(completed["scope"], "cutting")
				self.assertEqual(completed["report_mode"], "range")
				self.assertEqual(completed["totals"]["total_qty"], 50.0)
				self.assertEqual(completed["totals"]["total_value"], 150.0)
			finally:
				for file_name in frappe.get_all(
					"File",
					filters={"attached_to_doctype": "YRP Report Job", "attached_to_name": enqueued_jobs[0]},
					pluck="name",
				):
					frappe.delete_doc("File", file_name, ignore_permissions=True, force=True)

	def test_bulk_employee_name_resolution_and_hr_offline_safety(self):
		report_date = "2032-06-15"
		local_emp = _ensure_test_employee("WER-LOCAL-EMP", "LOCAL MURUGAN", designation="CUTTER")
		cutter_emp = "WER-CUTTER-ONLY-EMP"
		hr_emp = "WER-HR-ONLY-EMP"
		unknown_emp = "WER-UNKNOWN-EMP"

		frappe.get_doc(
			{
				"doctype": "SD YRP Cutter",
				"cutter": "_TEST-WER-CUTTER-MAP",
				"piece_rate": 1,
				"employee": local_emp,
				"employee_name": "LOCAL MURUGAN",
			}
		).insert(ignore_permissions=True)
		# Map a non-local employee ID directly on SD YRP Cutter via db_set
		cutter_only_doc = frappe.get_doc(
			{
				"doctype": "SD YRP Cutter",
				"cutter": "_TEST-WER-CUTTER-NONLOCAL",
				"piece_rate": 1,
			}
		).insert(ignore_permissions=True)
		frappe.db.set_value(
			"SD YRP Cutter",
			cutter_only_doc.name,
			{"employee": cutter_emp, "employee_name": "CUTTER SENTHIL"},
			update_modified=False,
		)

		for eid in (local_emp, cutter_emp, hr_emp, unknown_emp):
			doc = self._make_work_entry(
				entry_type="Cutting",
				date_str=report_date,
				employee=eid,
				employee_name="",
				details=[{"lot": self.lot1, "item": self.item1, "operation": "Cutting", "uom": "Pcs", "qty": 10}],
			)
			# Force blank employee_name in DB to test report-time bulk resolution
			frappe.db.set_value("SD YRP Work Entry", doc.name, "employee_name", "", update_modified=False)

		fake_site = MagicMock()
		fake_site.call.return_value = [{"name": hr_emp, "employee_name": "HR PANDIYAN"}]
		with patch.object(payroll.PayrollHrSite, "connect", return_value=fake_site):
			res = work_entry_report.run_cutting_daily({"date": report_date})
		names_by_emp = {r["employee"]: r["employee_name"] for r in res["days"][0]["rows"]}
		self.assertEqual(names_by_emp[local_emp], "LOCAL MURUGAN")
		self.assertEqual(names_by_emp[cutter_emp], "CUTTER SENTHIL")
		self.assertEqual(names_by_emp[hr_emp], "HR PANDIYAN")
		self.assertEqual(names_by_emp[unknown_emp], unknown_emp)

		# Verify HR site failure never fails report or pollutes message_log / error_log
		frappe.local.message_log = []
		frappe.local.error_log = []

		def _failing_connect():
			frappe.log_error(title="HR simulated failure", message="offline", defer_insert=True)
			frappe.throw("HR site unreachable")

		with patch.object(payroll.PayrollHrSite, "connect", side_effect=_failing_connect):
			offline_res = work_entry_report.run_cutting_daily({"date": report_date})
		offline_names = {r["employee"]: r["employee_name"] for r in offline_res["days"][0]["rows"]}
		self.assertEqual(offline_names[hr_emp], hr_emp)
		self.assertEqual(frappe.local.message_log, [])
		self.assertEqual(frappe.local.error_log, [])

	def test_role_isolation_capabilities_and_export_permissions(self):
		report_date = "2032-07-08"
		self._make_work_entry(
			entry_type="Cutting",
			date_str=report_date,
			employee="WER-ROLE-CUT",
			employee_name="Role Cutter",
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Cutting", "uom": "Pcs", "qty": 25}],
		)
		self._make_work_entry(
			entry_type="Manual",
			date_str=report_date,
			employee="WER-ROLE-FIN",
			employee_name="Role Finisher",
			advance=10.0,
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Ironing", "uom": "Pcs", "qty": 25}],
		)

		cutting_user = _ensure_user_with_exact_roles(USER_CUTTING, "WER Cutting", ["Cutting User"])
		finishing_user = _ensure_user_with_exact_roles(USER_FINISHING, "WER Finishing", ["Finishing User"])
		prod_mgr = _ensure_user_with_exact_roles(USER_PROD_MGR, "WER Prod Mgr", ["Production Manager"])
		hr_mgr = _ensure_user_with_exact_roles(USER_HR_MGR, "WER HR Mgr", ["HR Manager"])
		factory_mgr = _ensure_user_with_exact_roles(USER_FACTORY_MGR, "WER Factory Mgr", ["Factory Manager"])
		sales_user = _ensure_user_with_exact_roles(USER_SALES, "WER Sales", ["Sales User"])

		# 1. Cutting User
		frappe.set_user(cutting_user)
		self.assertTrue(work_entry_report.can_read_cutting_work_entry_report())
		self.assertFalse(work_entry_report.can_read_finishing_work_entry_report())
		self.assertTrue(cutting_reports.get_report_permissions()["work-entry-report"])
		self.assertTrue(cutting_web_capabilities.get_capabilities()["reports"]["can_read"])
		fin_caps_for_cutter = finishing_web_workspace.get_capabilities()["sections"]
		self.assertNotIn(
			"work_entry_report",
			fin_caps_for_cutter.get("reports", {}).get("reports", {}),
		)
		self.assertTrue(get_export_permission("cutting-work-entry-daily"))
		self.assertFalse(get_export_permission("finishing-work-entry-daily"))

		cut_out = run_web_report(
			"cutting-work-entry-daily",
			{"date": report_date, "employees": ["WER-ROLE-CUT"]},
		)
		self.assertEqual(cut_out["totals"]["total_qty"], 25.0)
		cut_range_out = run_web_report(
			"cutting-work-entry-range--test-never",
			{"from_date": report_date, "to_date": report_date},
		)
		self.assertEqual(cut_range_out["totals"]["total_qty"], 25.0)

		for fin_key, fin_filters in (
			("finishing-work-entry-daily", {"date": report_date}),
			("finishing-work-entry-range--test-never", {"from_date": report_date, "to_date": report_date}),
		):
			with self.assertRaises(frappe.PermissionError):
				run_web_report(fin_key, fin_filters)

		# 2. Finishing User
		frappe.set_user(finishing_user)
		self.assertFalse(work_entry_report.can_read_cutting_work_entry_report())
		self.assertTrue(work_entry_report.can_read_finishing_work_entry_report())
		self.assertFalse(cutting_reports.get_report_permissions()["work-entry-report"])
		self.assertTrue(finishing_web_workspace.has_report_access())
		fin_caps = finishing_web_workspace.get_capabilities()["sections"]
		self.assertIn("reports", fin_caps)
		self.assertEqual(
			fin_caps["reports"]["reports"]["work_entry_report"],
			{"label": "Work Entry Report", "can_read": True},
		)
		self.assertTrue(get_export_permission("finishing-work-entry-daily"))
		self.assertFalse(get_export_permission("cutting-work-entry-daily"))

		fin_out = run_web_report(
			"finishing-work-entry-daily",
			{"date": report_date, "employees": ["WER-ROLE-FIN"]},
		)
		self.assertEqual(fin_out["totals"]["total_qty"], 25.0)
		self.assertEqual(fin_out["totals"]["total_advance"], 10.0)

		for cut_key, cut_filters in (
			("cutting-work-entry-daily", {"date": report_date}),
			("cutting-work-entry-range--test-never", {"from_date": report_date, "to_date": report_date}),
		):
			with self.assertRaises(frappe.PermissionError):
				run_web_report(cut_key, cut_filters)

		# 3. Managers (Production Manager, HR Manager, Factory Manager)
		for mgr_user in (prod_mgr, hr_mgr, factory_mgr):
			with self.subTest(manager=mgr_user):
				frappe.set_user(mgr_user)
				self.assertTrue(work_entry_report.can_read_cutting_work_entry_report())
				self.assertTrue(work_entry_report.can_read_finishing_work_entry_report())
				self.assertTrue(cutting_reports.get_report_permissions()["work-entry-report"])
				self.assertTrue(cutting_web_capabilities.get_capabilities()["reports"]["can_read"])
				self.assertTrue(finishing_web_workspace.has_report_access())
				mgr_fin_reports = finishing_web_workspace.get_capabilities()["sections"]["reports"]["reports"]
				self.assertTrue(mgr_fin_reports["work_entry_report"]["can_read"])
				self.assertTrue(get_export_permission("cutting-work-entry-daily"))
				self.assertTrue(get_export_permission("finishing-work-entry-daily"))
				self.assertEqual(
					run_web_report("cutting-work-entry-daily", {"date": report_date})["totals"]["total_qty"],
					25.0,
				)
				self.assertEqual(
					run_web_report("finishing-work-entry-daily", {"date": report_date})["totals"]["total_qty"],
					25.0,
				)

		# 4. Unauthorized user
		frappe.set_user(sales_user)
		self.assertFalse(work_entry_report.can_read_cutting_work_entry_report())
		self.assertFalse(work_entry_report.can_read_finishing_work_entry_report())
		for key, flt_args in (
			("cutting-work-entry-daily", {"date": report_date}),
			("finishing-work-entry-daily", {"date": report_date}),
		):
			with self.assertRaises(frappe.PermissionError):
				run_web_report(key, flt_args)
		with self.assertRaises(frappe.PermissionError):
			work_entry_report.search_work_entry_report_employees(txt="")

	def test_search_work_entry_report_employees(self):
		report_date = "2032-08-10"
		self._make_work_entry(
			entry_type="Cutting",
			date_str=report_date,
			employee="WER-SRCH-CUT-1",
			employee_name="KUMAR CUTTER",
			employee_designation="CUTTER",
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Cutting", "uom": "Pcs", "qty": 10}],
		)
		self._make_work_entry(
			entry_type="Manual",
			date_str=report_date,
			employee="WER-SRCH-FIN-1",
			employee_name="RAVI IRONER",
			employee_designation="IRONER",
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Ironing", "uom": "Pcs", "qty": 10}],
		)
		# Draft entry should not appear via Work Entry query
		self._make_work_entry(
			entry_type="Manual",
			date_str=report_date,
			employee="WER-SRCH-DRAFT",
			employee_name="DRAFT WORKER",
			details=[{"lot": self.lot1, "item": self.item1, "operation": "Ironing", "uom": "Pcs", "qty": 10}],
			submit=False,
		)

		cutter_emp = _ensure_test_employee("WER-SRCH-CUTTER-MAP", "MAPPED VELU", designation="HAND CUTTER")
		frappe.get_doc(
			{
				"doctype": "SD YRP Cutter",
				"cutter": "_TEST-WER-SRCH-CUTTER",
				"piece_rate": 1,
				"employee": cutter_emp,
				"employee_name": "MAPPED VELU",
			}
		).insert(ignore_permissions=True)

		fake_site = MagicMock()
		fake_site.call.return_value = [
			{
				"name": "WER-SRCH-HR-1",
				"employee_name": "SELVAM HR",
				"designation": "CUTTER",
				"employment_type": "Piece Rate",
			},
			{
				"name": "WER-SRCH-CUT-1",
				"employee_name": "KUMAR CUTTER",
				"designation": "CUTTER",
				"employment_type": "Piece Rate",
			},
		]

		with patch.object(payroll.PayrollHrSite, "connect", return_value=fake_site):
			cut_matches = work_entry_report.search_work_entry_report_employees(
				txt="WER-SRCH-", department_scope="cutting"
			)
		cut_by_id = {row["name"]: row for row in cut_matches}
		self.assertIn("WER-SRCH-CUT-1", cut_by_id)
		self.assertIn("WER-SRCH-CUTTER-MAP", cut_by_id)
		self.assertIn("WER-SRCH-HR-1", cut_by_id)
		self.assertNotIn("WER-SRCH-FIN-1", cut_by_id)
		self.assertNotIn("WER-SRCH-DRAFT", cut_by_id)
		self.assertEqual(
			cut_by_id["WER-SRCH-CUT-1"],
			{
				"name": "WER-SRCH-CUT-1",
				"label": "KUMAR CUTTER (WER-SRCH-CUT-1)",
				"employee_name": "KUMAR CUTTER",
				"description": "CUTTER",
			},
		)
		# Verify deduplication (WER-SRCH-CUT-1 appeared in both WE and HR results)
		self.assertEqual([r["name"] for r in cut_matches].count("WER-SRCH-CUT-1"), 1)

		# Finishing search returns Manual WE employees (case-insensitive by name) and excludes Cutting/Cutters
		with patch.object(
			payroll.PayrollHrSite, "connect", side_effect=frappe.ValidationError("HR offline")
		):
			fin_matches = work_entry_report.search_work_entry_report_employees(
				txt="ravi", department_scope="finishing"
			)
		self.assertEqual(
			fin_matches,
			[
				{
					"name": "WER-SRCH-FIN-1",
					"label": "RAVI IRONER (WER-SRCH-FIN-1)",
					"employee_name": "RAVI IRONER",
					"description": "IRONER",
				}
			],
		)
