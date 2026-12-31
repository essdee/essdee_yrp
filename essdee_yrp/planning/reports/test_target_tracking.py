from __future__ import annotations

from datetime import date
from unittest import TestCase
from unittest.mock import patch

import frappe
from yrp.web_reports.background import needs_background

from essdee_yrp import hooks as app_hooks
from essdee_yrp.planning.reports import target_tracking as report
from essdee_yrp.web_reports import get_reports


class TestTargetTrackingLogic(TestCase):
	def test_format_short_date_and_generate_summary_use_dd_mm_yyyy(self):
		self.assertEqual(report._format_short_date("2026-12-08"), "08-12-2026")
		self.assertEqual(report._format_short_date("2026-01-22"), "22-01-2026")
		self.assertIn(
			"08-12-2026",
			report._format_generate_summary(
				generated_dates=["2026-12-08"],
				skipped_future_dates=[],
				skipped_empty_dates=[],
			),
		)
		self.assertIn(
			"08-12-2026",
			report._format_generate_summary(
				generated_dates=[],
				skipped_future_dates=["2026-12-08"],
				skipped_empty_dates=[],
			),
		)
		self.assertIn(
			"08-12-2026",
			report._format_generate_summary(
				generated_dates=[],
				skipped_future_dates=[],
				skipped_empty_dates=["2026-12-08"],
			),
		)

	def test_resolve_date_range_single_and_30_day_custom_limit(self):
		self.assertEqual(
			report.resolve_date_range({"mode": "date", "date": "2026-01-22"}),
			[date(2026, 1, 22)],
		)
		thirty_days = report.resolve_date_range(
			{"mode": "range", "from_date": "2026-01-01", "to_date": "2026-01-30"}
		)
		self.assertEqual(len(thirty_days), 30)
		self.assertEqual(thirty_days[0], date(2026, 1, 30))
		self.assertEqual(thirty_days[-1], date(2026, 1, 1))

		with self.assertRaises(frappe.ValidationError):
			report.resolve_date_range(
				{"mode": "range", "from_date": "2026-01-01", "to_date": "2026-01-31"}
			)
		with self.assertRaises(frappe.ValidationError):
			report.resolve_date_range(
				{"mode": "range", "from_date": "2026-01-10", "to_date": "2026-01-05"}
			)

	def test_contiguous_date_spans_splits_gaps(self):
		spans = report._contiguous_date_spans(
			[date(2026, 12, 26), date(2026, 10, 1), date(2026, 10, 2), date(2026, 12, 25)]
		)
		self.assertEqual(
			spans,
			[(date(2026, 10, 1), date(2026, 10, 2)), (date(2026, 12, 25), date(2026, 12, 26))],
		)

	def test_normalize_sewing_department_handles_lines_1_to_5_and_ignores_6(self):
		self.assertEqual(report.normalize_sewing_department("Sewing Line 1"), "Sewing Line 1")
		self.assertEqual(report.normalize_sewing_department("Sewing-Line 2"), "Sewing Line 2")
		self.assertEqual(report.normalize_sewing_department("line 3"), "Sewing Line 3")
		self.assertEqual(report.normalize_sewing_department("SEW L4"), "Sewing Line 4")
		self.assertEqual(report.normalize_sewing_department("Sewing Line 5"), "Sewing Line 5")
		self.assertIsNone(report.normalize_sewing_department("Sewing Line 6"))
		self.assertIsNone(report.normalize_sewing_department("Line 6"))
		self.assertIsNone(report.normalize_sewing_department("Plant-1"))

	def test_classify_cutting_department(self):
		self.assertEqual(report._classify_cutting_department("Machine Cutting", 0), "Auto Cutting")
		self.assertEqual(report._classify_cutting_department("Manual Cutting", 0), "Manual Cutting")
		self.assertEqual(report._classify_cutting_department("Manual Cutting", 1), "Hand Cutting")
		self.assertEqual(report._classify_cutting_department("", 1), "Hand Cutting")
		self.assertIsNone(report._classify_cutting_department("", 0))

	def test_build_report_rows_single_row_per_department_sums_styles_and_includes_details(self):
		dates = [date(2026, 1, 23)]
		actuals = {
			("2026-01-23", "Auto Cutting", "Tommy"): 14700,
			("2026-01-23", "Finishing", "Lucy"): 7084,
			("2026-01-23", "Finishing", "Aishwarya"): 9829,
			("2026-01-23", "Sewing Line 1", "Roy"): 1125,
			("2026-01-23", "Sewing Line 1", "Nova"): 375,
		}
		checking = {
			("2026-01-23", "Sewing Line 1", "Roy"): 852,
			("2026-01-23", "Sewing Line 1", "Nova"): 348,
		}
		defaults = {
			("2026-01-23", "Auto Cutting"): {
				"planned_target": 15000,
				"has_planned_target": True,
				"reason": "",
			},
			("2026-01-23", "Finishing"): {
				"planned_target": 15000,
				"has_planned_target": True,
				"reason": "Combined shift",
			},
			("2026-01-23", "Sewing Line 1"): {
				"planned_target": 1600,
				"has_planned_target": True,
				"reason": "",
			},
			("2026-01-23", "Sewing Line 4"): {
				"planned_target": 1200,
				"has_planned_target": True,
				"reason": "Line down",
			},
		}
		details = {}
		report._merge_style_detail(
			details,
			("2026-01-23", "Finishing", "Aishwarya"),
			primary_attribute="Size",
			primary_values=["36", "38", "40"],
			attribute_names=["Colour"],
			row_attributes={"Colour": "White"},
			values={"36": 4000, "38": 5829},
			total_qty=9829,
		)
		report._merge_style_detail(
			details,
			("2026-01-23", "Finishing", "Lucy"),
			primary_attribute="Size",
			primary_values=["36", "38"],
			attribute_names=["Colour"],
			row_attributes={"Colour": "Blue"},
			values={"36": 3084, "38": 4000},
			total_qty=7084,
		)

		rows = report.build_report_rows(dates, actuals, checking, defaults, style_details=details)
		self.assertEqual(len(rows), 10)
		by_dept = {r["department"]: r for r in rows}

		auto = by_dept["Auto Cutting"]
		self.assertEqual(auto["style"], "Tommy")
		self.assertEqual(auto["styles"], ["Tommy"])
		self.assertEqual(auto["planned_target"], 15000)
		self.assertEqual(auto["achieved_target"], 14700)
		self.assertIsNone(auto["checking_op"])
		self.assertEqual(auto["diff"], -300)
		self.assertEqual(auto["achieved_pct"], 98.0)

		finishing = by_dept["Finishing"]
		self.assertEqual(finishing["style"], "Aishwarya, Lucy")
		self.assertEqual(finishing["styles"], ["Aishwarya", "Lucy"])
		self.assertEqual(finishing["planned_target"], 15000)
		self.assertEqual(finishing["achieved_target"], 16913)
		self.assertEqual(finishing["diff"], 1913)
		self.assertEqual(finishing["achieved_pct"], 112.8)
		self.assertEqual(finishing["reason"], "Combined shift")
		self.assertEqual(len(finishing["style_details"]), 2)
		self.assertEqual(finishing["style_details"][0]["style"], "Aishwarya")
		self.assertEqual(finishing["style_details"][0]["primary_values"], ["36", "38"])
		self.assertEqual(finishing["style_details"][0]["attributes"], ["Colour"])
		self.assertEqual(
			finishing["style_details"][0]["rows"],
			[{"attributes": {"Colour": "White"}, "values": {"36": 4000.0, "38": 5829.0}, "total_qty": 9829.0}],
		)

		sew1 = by_dept["Sewing Line 1"]
		self.assertEqual(sew1["style"], "Nova, Roy")
		self.assertEqual(sew1["achieved_target"], 1500)
		self.assertEqual(sew1["checking_op"], 1200)
		self.assertEqual(sew1["diff"], -100)
		self.assertEqual(sew1["achieved_pct"], 93.8)
		self.assertEqual({d["style"]: d["checking_op"] for d in sew1["style_details"]}, {"Nova": 348.0, "Roy": 852.0})

		sew4 = by_dept["Sewing Line 4"]
		self.assertEqual(sew4["style"], "")
		self.assertEqual(sew4["styles"], [])
		self.assertEqual(sew4["planned_target"], 1200)
		self.assertEqual(sew4["achieved_target"], 0)
		self.assertEqual(sew4["diff"], -1200)
		self.assertEqual(sew4["achieved_pct"], 0.0)
		self.assertEqual(sew4["reason"], "Line down")
		self.assertEqual(sew4["style_details"], [])

		packing = by_dept["Packing"]
		self.assertEqual(packing["style"], "")
		self.assertEqual(packing["planned_target"], 0)
		self.assertEqual(packing["achieved_target"], 0)
		self.assertIsNone(packing["achieved_pct"])

	def test_run_reads_strictly_from_doctype_without_live_fetching_or_90_day_limit(self):
		updates = []
		stored_defaults = {
			("2024-05-01", "Auto Cutting"): {
				"name": "TT-OLD-1",
				"target_date": "2024-05-01",
				"department": "Auto Cutting",
				"style": "",
				"styles_list": "Legacy Polo",
				"planned_target": 10000.0,
				"has_planned_target": True,
				"reason": "Historical record",
				"achieved_target": 9500.0,
				"checking_op": None,
				"has_checking_op": False,
				"diff": -500.0,
				"achieved_pct": 95.0,
				"has_achieved_pct": True,
				"style_details_json": "[]",
				"snapshot_synced_on": "2024-05-01 18:00:00",
			},
			("2026-01-22", "Sewing Line 1"): {
				"name": "TT-NEW-1",
				"target_date": "2026-01-22",
				"department": "Sewing Line 1",
				"style": "",
				"styles_list": "Roy",
				"planned_target": 1200.0,
				"has_planned_target": True,
				"reason": "",
				"achieved_target": 1090.0,
				"checking_op": 850.0,
				"has_checking_op": True,
				"diff": -110.0,
				"achieved_pct": 90.8,
				"has_achieved_pct": True,
				"style_details_json": "[]",
				"snapshot_synced_on": "2026-01-22 18:00:00",
			},
		}
		with (
			patch.object(report, "require_access"),
			patch.object(report, "_load_saved_records", return_value=stored_defaults) as load_mock,
			patch.object(report, "_collect_all_actuals", side_effect=AssertionError("must not auto-fetch")),
			patch.object(report, "_collect_actuals_for_spans", side_effect=AssertionError("must not auto-fetch")),
			patch.object(report, "_persist_snapshot_rows", side_effect=AssertionError("must not auto-persist")),
		):
			payload = report.run(
				{"mode": "default"},
				progress=lambda current, total: updates.append((current, total)),
			)
		load_mock.assert_called_once_with()
		self.assertEqual(updates, [(0, 2), (1, 2), (2, 2)])
		self.assertEqual(len(payload["columns"]), 9)
		# 2 stored dates (including >90 days old 2024-05-01) x 10 departments = 20 rows, newest date first.
		self.assertEqual(len(payload["result"]), 20)
		self.assertEqual(payload["result"][0]["date"], "2026-01-22")
		self.assertEqual(payload["result"][0]["department"], "Auto Cutting")
		self.assertEqual(payload["result"][10]["date"], "2024-05-01")
		by_key = {(row["date"], row["department"]): row for row in payload["result"]}
		self.assertEqual(by_key[("2026-01-22", "Sewing Line 1")]["achieved_target"], 1090.0)
		self.assertEqual(by_key[("2026-01-22", "Sewing Line 1")]["checking_op"], 850.0)
		self.assertEqual(by_key[("2024-05-01", "Auto Cutting")]["style"], "Legacy Polo")
		self.assertEqual(by_key[("2024-05-01", "Auto Cutting")]["achieved_target"], 9500.0)

		# Single date with no stored records returns empty list without live fetching.
		with (
			patch.object(report, "require_access"),
			patch.object(report, "_load_saved_records", return_value={}),
			patch.object(report, "_collect_all_actuals", side_effect=AssertionError("must not auto-fetch")),
		):
			empty_payload = report.run({"mode": "date", "date": "2026-01-23"})
		self.assertEqual(empty_payload["result"], [])

	def test_web_reports_registration_sync_for_default_single_and_background_for_range(self):
		entries = {entry.key: entry for entry in get_reports()}
		self.assertIn("planning-target-tracking", entries)
		self.assertIn("planning-target-tracking-range", entries)
		single = entries["planning-target-tracking"]
		date_range = entries["planning-target-tracking-range"]
		self.assertFalse(needs_background(single, {"mode": "default"}))
		self.assertFalse(needs_background(single, {"mode": "date", "date": "2026-01-22"}))
		self.assertTrue(
			needs_background(date_range, {"mode": "range", "from_date": "2026-01-01", "to_date": "2026-01-02"})
		)
		deps = set(report.dependency_doctypes())
		self.assertIn("Item", deps)
		self.assertIn("SD YRP Target Tracking", deps)

	def test_sewing_output_types_reads_both_fields_from_mrp_settings(self):
		settings_values = {
			("SD YRP MRP Settings", "sewing_line_output_type"): "Custom Line Out",
			("SD YRP MRP Settings", "type_wise_diff_summary"): "Custom Checking",
		}
		with patch.object(
			report.frappe.db,
			"get_single_value",
			side_effect=lambda dt, field: settings_values.get((dt, field)),
		):
			self.assertEqual(report._sewing_output_types(), ("Custom Line Out", "Custom Checking"))

		# When both settings are blank, collect_sewing_actuals returns empty without querying entries.
		with (
			patch.object(report.frappe, "has_permission", return_value=True),
			patch.object(report, "_sewing_output_types", return_value=("", "")),
			patch.object(report.frappe, "get_list", side_effect=AssertionError("must not query when no input types")),
		):
			self.assertEqual(report.collect_sewing_actuals(date(2026, 1, 22), date(2026, 1, 22)), ({}, {}))

	def test_collect_sewing_actuals_captures_extra_attributes_and_empty_set_combination(self):
		entries = [
			{"name": "E1", "entry_date": date(2026, 1, 22), "sewing_plan": "SP-1", "work_station": "Sewing Line 1", "input_type": "Line Output"},
			{"name": "E2", "entry_date": date(2026, 1, 22), "sewing_plan": "SP-1", "work_station": "Sewing Line 1", "input_type": "Checking Output"},
			{"name": "E3", "entry_date": date(2026, 1, 22), "sewing_plan": "SP-1", "work_station": "Sewing Line 6", "input_type": "Line Output"},
		]
		details = {}
		with (
			patch.object(report.frappe, "has_permission", return_value=True),
			patch.object(report, "_sewing_output_types", return_value=("Line Output", "Checking Output")),
			patch.object(
				report.frappe,
				"get_list",
				side_effect=[entries, [{"name": "SP-1", "item": "Roy", "lot": "LOT-1"}]],
			),
			patch.object(
				report.frappe.db,
				"sql",
				return_value=[
					{"parent": "E1", "item_variant": "Roy-Piece-38-White-Slim", "set_combination": "", "qty": 490},
					{"parent": "E1", "item_variant": "Roy-Piece-40-White-Slim", "set_combination": '{"major_colour":"White"}', "qty": 600},
					{"parent": "E2", "item_variant": "Roy-Piece-38-White-Slim", "set_combination": "", "qty": 852},
				],
			),
			patch.object(
				report.finishing_report_sources,
				"get_variant_attributes",
				return_value={
					"Roy-Piece-38-White-Slim": {"Stage": "Piece", "Size": "38", "Colour": "White", "Fit": "Slim"},
					"Roy-Piece-40-White-Slim": {"Stage": "Piece", "Size": "40", "Colour": "White", "Fit": "Slim"},
				},
			),
			patch.object(
				report.finishing_report_sources,
				"get_lot_ipds",
				return_value={
					"LOT-1": (
						"IPD-1",
						{"primary_item_attribute": "Size", "packing_attribute": "Colour", "is_set_item": 0, "set_item_attribute": None},
					)
				},
			),
			patch.object(report, "get_ipd_primary_values", return_value=["36", "38", "40", "42"]),
		):
			line_op, checking_op = report.collect_sewing_actuals(date(2026, 1, 22), date(2026, 1, 22), details=details)
		self.assertEqual(dict(line_op), {("2026-01-22", "Sewing Line 1", "Roy"): 1090.0})
		self.assertEqual(dict(checking_op), {("2026-01-22", "Sewing Line 1", "Roy"): 852.0})
		finalized = report._finalize_style_detail("Roy", details.get(("2026-01-22", "Sewing Line 1", "Roy")), 1090.0, checking_op=852.0)
		self.assertEqual(finalized["primary_values"], ["38", "40"])
		self.assertEqual(finalized["attributes"], ["Colour", "Fit"])
		self.assertEqual(
			finalized["rows"],
			[{"attributes": {"Colour": "White", "Fit": "Slim"}, "values": {"38": 490.0, "40": 600.0}, "total_qty": 1090.0}],
		)

	def test_collect_finishing_and_packing_capture_style_attribute_details(self):
		finishing_details = {}
		with (
			patch.object(report.frappe, "has_permission", return_value=True),
			patch.object(report.frappe.db, "get_single_value", return_value="Ironing"),
			patch.object(
				report.finishing_report_sources,
				"get_ironing_dpr",
				return_value=[
					{
						"date": "2026-01-22",
						"item": "Sai gym vest",
						"primary_attribute": "Chest",
						"primary_attributes": ["36", "38"],
						"attributes": ["Colour"],
						"rows": [{"colour": "White", "part": None, "36": 200, "38": 300, "total_qty": 500}],
					}
				],
			),
		):
			fin_actuals = report.collect_finishing_actuals(date(2026, 1, 22), date(2026, 1, 22), details=finishing_details)
		self.assertEqual(dict(fin_actuals), {("2026-01-22", "Finishing", "Sai gym vest"): 500.0})
		fin_final = report._finalize_style_detail("Sai gym vest", finishing_details[("2026-01-22", "Finishing", "Sai gym vest")], 500.0)
		self.assertEqual(fin_final["primary_attribute"], "Chest")
		self.assertEqual(fin_final["rows"], [{"attributes": {"Colour": "White"}, "values": {"36": 200.0, "38": 300.0}, "total_qty": 500.0}])

		packing_details = {}
		with (
			patch.object(report.frappe, "has_permission", return_value=True),
			patch.object(
				report.finishing_reports,
				"get_finishing_packed_details",
				return_value={
					"data": [
						{
							"date": "2026-01-22",
							"item": "Sai gym vest",
							"primary_attribute": "Size",
							"sizes": ["36", "38"],
							"size_qty": {"36": 120, "38": 180},
							"attribute_rows": [
								{"attributes": {"Colour": "White"}, "values": {"36": 120, "38": 180}, "total_qty": 300}
							],
							"total_pieces": 300,
						}
					]
				},
			),
		):
			pack_actuals = report.collect_packing_actuals(date(2026, 1, 22), date(2026, 1, 22), details=packing_details)
		self.assertEqual(dict(pack_actuals), {("2026-01-22", "Packing", "Sai gym vest"): 300.0})
		pack_final = report._finalize_style_detail("Sai gym vest", packing_details[("2026-01-22", "Packing", "Sai gym vest")], 300.0)
		self.assertEqual(pack_final["attributes"], ["Colour"])
		self.assertEqual(pack_final["primary_values"], ["36", "38"])
		self.assertEqual(pack_final["rows"], [{"attributes": {"Colour": "White"}, "values": {"36": 120.0, "38": 180.0}, "total_qty": 300.0}])

	def test_hooks_register_no_target_tracking_doc_events_or_scheduled_sync(self):
		for doctype, events in (app_hooks.doc_events or {}).items():
			for event_name, handlers in (events or {}).items():
				handler_list = handlers if isinstance(handlers, (list, tuple)) else [handlers]
				for handler in handler_list:
					self.assertNotIn(
						"target_tracking",
						str(handler),
						f"Unexpected Target Tracking doc_event on {doctype}.{event_name}",
					)

		for schedule_type, entries in (app_hooks.scheduler_events or {}).items():
			values = entries.values() if isinstance(entries, dict) else [entries]
			for group in values:
				for handler in group if isinstance(group, (list, tuple)) else [group]:
					self.assertNotIn(
						"target_tracking",
						str(handler),
						f"Unexpected Target Tracking scheduler hook in {schedule_type}",
					)


class TestTargetTrackingRoles(TestCase):
	def test_only_production_planner_and_system_manager_can_edit(self):
		path = frappe.get_app_path(
			"essdee_yrp", "essdee_yrp", "doctype", "sd_yrp_target_tracking", "sd_yrp_target_tracking.json"
		)
		permissions = frappe.get_file_json(path)["permissions"]
		editors = {row["role"] for row in permissions if row.get("write") or row.get("create") or row.get("delete")}
		self.assertEqual(editors, {"Production Planner", "System Manager"})


class TestTargetTrackingPersistence(TestCase):
	TEST_DATE = "2026-02-14"
	TEST_DATE_NEXT = "2026-02-15"
	OLD_DATE = "2025-01-10"

	def tearDown(self):
		frappe.db.delete(
			report.DOCTYPE,
			{"target_date": ["in", [self.TEST_DATE, self.TEST_DATE_NEXT, self.OLD_DATE]]},
		)
		frappe.db.commit()

	def test_save_planned_targets_whole_department_only_and_get_planned_targets_never_fetches_live(self):
		report.save_planned_targets(
			[
				{"target_date": self.TEST_DATE, "department": "Auto Cutting", "planned_target": 15000},
				{"target_date": self.TEST_DATE, "department": "Finishing", "planned_target": 12000},
			]
		)
		with self.assertRaises(frappe.ValidationError):
			report.save_planned_targets(
				[
					{"target_date": self.TEST_DATE, "department": "Finishing", "style": "Aishwarya", "planned_target": 5000},
				]
			)

		saved_reason = report.save_reason(self.TEST_DATE, "Finishing", reason="Manpower shortage")
		self.assertEqual(saved_reason["reason"], "Manpower shortage")

		# Before Generate, get_planned_targets NEVER fetches live production data and marks is_generated=False.
		with patch.object(report, "_collect_actuals_for_spans", side_effect=AssertionError("must not fetch live")):
			pre_grid = report.get_planned_targets(mode="date", date=self.TEST_DATE)
		self.assertEqual(len(pre_grid["departments"]), 10)
		self.assertEqual(len(pre_grid["rows"]), 10)
		pre_fin = next(r for r in pre_grid["rows"] if r["department"] == "Finishing")
		self.assertEqual(pre_fin["planned_target"], 12000.0)
		self.assertEqual(pre_fin["style"], "")
		self.assertEqual(pre_fin["styles"], [])
		self.assertFalse(pre_fin["is_generated"])

		# Passing mode="default" to get_planned_targets resolves to Today (10 rows) without live fetching.
		with patch.object(report, "_collect_actuals_for_spans", side_effect=AssertionError("must not fetch live")):
			default_grid = report.get_planned_targets(mode="default")
		self.assertEqual(len(default_grid["rows"]), 10)

	def test_generate_target_tracking_persists_all_10_departments_preserves_targets_and_shows_all_in_run(self):
		details = {}
		report._merge_style_detail(
			details,
			(self.TEST_DATE, "Finishing", "Aishwarya"),
			primary_attribute="Size",
			primary_values=["36", "38"],
			attribute_names=["Colour"],
			row_attributes={"Colour": "White"},
			values={"36": 4000, "38": 6800},
			total_qty=10800,
		)
		actuals_payload = (
			{
				(self.TEST_DATE, "Auto Cutting", "Tommy"): 14500.0,
				(self.TEST_DATE, "Finishing", "Aishwarya"): 10800.0,
				(self.TEST_DATE, "Sewing Line 1", "Roy"): 1100.0,
			},
			{(self.TEST_DATE, "Sewing Line 1", "Roy"): 950.0},
			details,
		)
		with patch.object(report, "_collect_actuals_for_spans", return_value=actuals_payload):
			first_gen = report.generate_target_tracking(mode="date", date=self.TEST_DATE)
		self.assertEqual(first_gen["generated_count"], 10)

		# Enter planned target and reason, then re-Generate -> planned target and reason must be preserved.
		report.save_planned_targets(
			[{"target_date": self.TEST_DATE, "department": "Finishing", "planned_target": 12000}]
		)
		report.save_reason(self.TEST_DATE, "Finishing", reason="Planned shift")

		with patch.object(report, "_collect_actuals_for_spans", return_value=actuals_payload):
			generated = report.generate_target_tracking(mode="date", date=self.TEST_DATE)

		self.assertEqual(generated["generated_count"], 10)
		self.assertEqual(generated["dates"], [self.TEST_DATE])
		self.assertEqual(len(generated["rows"]), 10)
		self.assertTrue(all(r["is_generated"] for r in generated["rows"]))
		gen_fin = next(r for r in generated["rows"] if r["department"] == "Finishing")
		self.assertEqual(gen_fin["style"], "Aishwarya")
		self.assertEqual(gen_fin["planned_target"], 12000.0)
		self.assertEqual(gen_fin["reason"], "Planned shift")

		# Also generate an old date (> 90 days ago) to prove Target Tracking default has NO 90-day restriction.
		with patch.object(
			report,
			"_collect_actuals_for_spans",
			return_value=({(self.OLD_DATE, "Packing", "Old Style"): 500.0}, {}, {}),
		):
			old_gen = report.generate_target_tracking(mode="date", date=self.OLD_DATE)
		self.assertEqual(old_gen["generated_count"], 10)

		# Default run() returns ALL stored records (including OLD_DATE > 90 days ago) without live fetching.
		with (
			patch.object(report, "_collect_all_actuals", side_effect=AssertionError("must not auto-fetch")),
			patch.object(report, "_collect_actuals_for_spans", side_effect=AssertionError("must not auto-fetch")),
		):
			default_report = report.run({"mode": "default"})
			single_report = report.run({"mode": "date", "date": self.TEST_DATE})
			ungenerated_report = report.run({"mode": "date", "date": self.TEST_DATE_NEXT})
			range_report = report.run(
				{"mode": "range", "from_date": self.TEST_DATE, "to_date": self.TEST_DATE_NEXT}
			)

		default_by_key = {(r["date"], r["department"]): r for r in default_report["result"]}
		self.assertIn((self.TEST_DATE, "Finishing"), default_by_key)
		self.assertIn((self.OLD_DATE, "Packing"), default_by_key)
		self.assertEqual(default_by_key[(self.TEST_DATE, "Finishing")]["planned_target"], 12000.0)
		self.assertEqual(default_by_key[(self.TEST_DATE, "Finishing")]["achieved_target"], 10800.0)
		self.assertEqual(default_by_key[(self.TEST_DATE, "Finishing")]["diff"], -1200.0)
		self.assertEqual(default_by_key[(self.TEST_DATE, "Finishing")]["achieved_pct"], 90.0)
		self.assertEqual(default_by_key[(self.TEST_DATE, "Finishing")]["reason"], "Planned shift")
		self.assertEqual(len(default_by_key[(self.TEST_DATE, "Finishing")]["style_details"]), 1)
		self.assertEqual(default_by_key[(self.TEST_DATE, "Sewing Line 1")]["checking_op"], 950.0)
		self.assertEqual(default_by_key[(self.OLD_DATE, "Packing")]["style"], "Old Style")
		self.assertEqual(default_by_key[(self.OLD_DATE, "Packing")]["achieved_target"], 500.0)

		# Single date & range filter strictly to stored DocType rows.
		self.assertEqual(len(single_report["result"]), 10)
		self.assertEqual(ungenerated_report["result"], [])
		self.assertEqual(len(range_report["result"]), 10)
		self.assertEqual({r["date"] for r in range_report["result"]}, {self.TEST_DATE})

		# Updating Planned Target after Generate updates diff & achieved_pct without wiping achieved_target/styles.
		report.save_planned_targets(
			[{"target_date": self.TEST_DATE, "department": "Finishing", "planned_target": 10800}]
		)
		after_target_edit = report.run({"mode": "date", "date": self.TEST_DATE})
		fin_after = next(r for r in after_target_edit["result"] if r["department"] == "Finishing")
		self.assertEqual(fin_after["achieved_target"], 10800.0)
		self.assertEqual(fin_after["style"], "Aishwarya")
		self.assertEqual(fin_after["diff"], 0.0)
		self.assertEqual(fin_after["achieved_pct"], 100.0)

		# Range generation persists dates that have production data and enforces write permission + 30-day cap.
		with patch.object(
			report,
			"_collect_actuals_for_spans",
			return_value=(
				{
					(self.TEST_DATE, "Finishing", "Aishwarya"): 10800.0,
					(self.TEST_DATE_NEXT, "Packing", "Roy"): 400.0,
				},
				{},
				{},
			),
		):
			range_gen = report.generate_target_tracking(
				mode="range", from_date=self.TEST_DATE, to_date=self.TEST_DATE_NEXT
			)
		self.assertEqual(range_gen["generated_count"], 20)
		self.assertEqual(range_gen["generated_dates"], [self.TEST_DATE, self.TEST_DATE_NEXT])
		self.assertEqual(range_gen["skipped_empty_dates"], [])
		self.assertEqual(range_gen["skipped_future_dates"], [])
		self.assertEqual(range_gen["dates"], [self.TEST_DATE, self.TEST_DATE_NEXT])

		with patch.object(report, "can_write", return_value=False):
			with self.assertRaises(frappe.PermissionError):
				report.generate_target_tracking(mode="date", date=self.TEST_DATE)

		# Restricted users with write access on Target Tracking but without full production read access cannot Generate.
		with (
			patch.object(report, "can_write", return_value=True),
			patch.object(report, "_has_full_production_read_access", return_value=False),
			patch.object(report, "_collect_actuals_for_spans", side_effect=AssertionError("must not collect")),
		):
			restricted_grid = report.get_planned_targets(mode="date", date=self.TEST_DATE)
			self.assertTrue(restricted_grid["can_write"])
			self.assertFalse(restricted_grid["can_generate"])
			with self.assertRaises(frappe.PermissionError):
				report.generate_target_tracking(mode="date", date=self.TEST_DATE)

		with self.assertRaises(frappe.ValidationError):
			report.generate_target_tracking(mode="range", from_date="2026-01-01", to_date="2026-01-31")

	def test_generate_skips_future_and_empty_single_dates_while_including_all_dates_in_active_range(self):
		# Anchor "today" to TEST_DATE so tests never touch real production records on the site's current date.
		fake_today = self.TEST_DATE
		next_day = self.TEST_DATE_NEXT
		future_date = "2026-02-19"
		empty_past_date = "2026-02-13"
		try:
			with patch.object(report, "today", return_value=fake_today):
				# 1. Future date alone: never calls production collector, creates 0 empty DB records,
				#    AND still returns the 10-row Planned Target grid so the user can enter Planned Targets!
				with patch.object(
					report, "_collect_actuals_for_spans", side_effect=AssertionError("must not query future dates")
				):
					fut_res = report.generate_target_tracking(mode="date", date=future_date)
				self.assertEqual(fut_res["generated_count"], 0)
				self.assertEqual(fut_res["generated_dates"], [])
				self.assertEqual(fut_res["skipped_future_dates"], [future_date])
				self.assertEqual(fut_res["skipped_empty_dates"], [])
				self.assertEqual(fut_res["dates"], [future_date])
				self.assertEqual(len(fut_res["rows"]), 10)
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": future_date}), 0)
				self.assertEqual(report.run({"mode": "date", "date": future_date})["result"], [])

				# User CAN enter & save Planned Targets on future dates (no restriction!), and clearing removes it.
				report.save_planned_targets(
					[{"target_date": future_date, "department": "Auto Cutting", "planned_target": 8000}]
				)
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": future_date}), 1)
				fut_report = report.run({"mode": "date", "date": future_date})["result"]
				self.assertEqual(len(fut_report), 10)
				self.assertEqual(
					next(r for r in fut_report if r["department"] == "Auto Cutting")["planned_target"], 8000.0
				)
				report.save_planned_targets(
					[{"target_date": future_date, "department": "Auto Cutting", "planned_target": None}]
				)
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": future_date}), 0)
				self.assertEqual(report.run({"mode": "date", "date": future_date})["result"], [])

				# 2. Single past date with ZERO production output -> creates 0 empty DB records,
				#    while returning the 10-row Planned Target grid for optional target entry.
				with patch.object(report, "_collect_actuals_for_spans", return_value=({}, {}, {})):
					empty_res = report.generate_target_tracking(mode="date", date=empty_past_date)
				self.assertEqual(empty_res["generated_count"], 0)
				self.assertEqual(empty_res["generated_dates"], [])
				self.assertEqual(empty_res["skipped_empty_dates"], [empty_past_date])
				self.assertEqual(empty_res["skipped_future_dates"], [])
				self.assertEqual(len(empty_res["rows"]), 10)
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": empty_past_date}), 0)
				self.assertEqual(report.run({"mode": "date", "date": empty_past_date})["result"], [])

				# 3. Date range with data on only ONE date (fake_today) persists ALL non-future dates in the range
				#    (including empty_past_date with 0 output), skips persisting future date (0 empty DB rows),
				#    and returns ALL 3 dates in the Planned Target grid!
				with patch.object(
					report,
					"_collect_actuals_for_spans",
					return_value=({(fake_today, "Auto Cutting", "Tommy"): 500.0}, {}, {}),
				):
					range_res = report.generate_target_tracking(
						mode="range", from_date=empty_past_date, to_date=next_day
					)
				self.assertEqual(range_res["generated_count"], 20)
				self.assertEqual(range_res["generated_dates"], [empty_past_date, fake_today])
				self.assertEqual(range_res["dates"], [empty_past_date, fake_today, next_day])
				self.assertEqual(len(range_res["rows"]), 30)
				self.assertEqual(range_res["skipped_future_dates"], [next_day])
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": empty_past_date}), 10)
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": fake_today}), 10)
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": next_day}), 0)

				# 4. Re-generating a single previously generated date that now has zero output cleans up stale empty rows
				#    while keeping any department row that has a saved Planned Target — even one saved concurrently
				#    while Generate is querying production sources!
				def concurrent_collect_returning_empty(_spans, include_details=True):
					report.save_planned_targets(
						[{"target_date": fake_today, "department": "Finishing", "planned_target": 1200}]
					)
					return {}, {}, {}

				with patch.object(
					report, "_collect_actuals_for_spans", side_effect=concurrent_collect_returning_empty
				):
					cleared_res = report.generate_target_tracking(mode="date", date=fake_today)
				self.assertEqual(cleared_res["generated_count"], 0)
				self.assertEqual(cleared_res["skipped_empty_dates"], [fake_today])
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": fake_today}), 1)
				fin_row = next(r for r in cleared_res["rows"] if r["department"] == "Finishing")
				self.assertEqual(fin_row["planned_target"], 1200.0)
				self.assertFalse(fin_row["is_generated"])
				fin_db = frappe.db.get_value(
					report.DOCTYPE,
					{"target_date": fake_today, "department": "Finishing", "style": ""},
					["planned_target", "diff", "has_achieved_pct"],
					as_dict=True,
				)
				self.assertEqual(fin_db["planned_target"], 1200.0)
				self.assertEqual(fin_db["diff"], -1200.0)
				self.assertEqual(fin_db["has_achieved_pct"], 1)

				# 5. Even for roles WITHOUT delete permission, clearing that remaining Planned Target leaves
				#    no empty all-zero rows in Target Tracking run().
				real_has_perm = report.frappe.has_permission

				def deny_delete(doctype, ptype="read", *args, **kwargs):
					if doctype == report.DOCTYPE and ptype == "delete":
						return False
					return real_has_perm(doctype, ptype, *args, **kwargs)

				with patch.object(report.frappe, "has_permission", side_effect=deny_delete):
					report.save_planned_targets(
						[{"target_date": fake_today, "department": "Finishing", "planned_target": None}]
					)
				self.assertEqual(frappe.db.count(report.DOCTYPE, {"target_date": fake_today}), 1)
				self.assertEqual(report.run({"mode": "date", "date": fake_today})["result"], [])
		finally:
			frappe.db.delete(
				report.DOCTYPE,
				{"target_date": ["in", [fake_today, next_day, future_date, empty_past_date]]},
			)
			frappe.db.commit()

	def test_db_unique_constraint_and_concurrent_insert_recovery(self):
		# First row inserted normally.
		first = frappe.get_doc(
			{
				"doctype": report.DOCTYPE,
				"target_date": self.TEST_DATE,
				"department": "Finishing",
				"style": "",
				"planned_target": 1200,
				"has_planned_target": 1,
				"reason": "Initial",
			}
		)
		first.insert()

		# Even bypassing Python validate(), the DB unique index rejects a duplicate (target_date, department, style).
		dup = frappe.get_doc(
			{
				"doctype": report.DOCTYPE,
				"target_date": self.TEST_DATE,
				"department": "Finishing",
				"style": "",
				"planned_target": 999,
				"has_planned_target": 1,
			}
		)
		with self.assertRaises((frappe.UniqueValidationError, frappe.DuplicateEntryError)):
			dup.db_insert()
		frappe.clear_last_message()

		# Simulate a concurrent race in _persist_snapshot_rows where initial lookup saw None before insert collided.
		real_find = report._find_whole_department_record_name
		calls = {"n": 0}

		def raced_find(target_date, department, *, for_update=False):
			calls["n"] += 1
			if calls["n"] == 1:
				return None
			return real_find(target_date, department, for_update=for_update)

		defaults_cache = {}
		msg_count_before = len(getattr(frappe.local, "message_log", []))
		with patch.object(report, "_find_whole_department_record_name", side_effect=raced_find):
			written = report._persist_snapshot_rows(
				[
					report._make_row(
						date_str=self.TEST_DATE,
						department="Finishing",
						styles=["Roy"],
						planned_target=0.0,
						achieved_target=1080.0,
						checking_op=None,
						reason="",
						has_custom_target=False,
						is_sewing=False,
						style_details=[],
					)
				],
				defaults_cache,
			)
		self.assertEqual(written, 1)
		self.assertEqual(len(getattr(frappe.local, "message_log", [])), msg_count_before)
		self.assertEqual(
			frappe.db.count(report.DOCTYPE, {"target_date": self.TEST_DATE, "department": "Finishing", "style": ""}),
			1,
		)
		self.assertEqual(defaults_cache[(self.TEST_DATE, "Finishing")]["planned_target"], 1200.0)
		self.assertEqual(defaults_cache[(self.TEST_DATE, "Finishing")]["achieved_target"], 1080.0)
		self.assertEqual(defaults_cache[(self.TEST_DATE, "Finishing")]["diff"], -120.0)
		self.assertEqual(defaults_cache[(self.TEST_DATE, "Finishing")]["achieved_pct"], 90.0)
		self.assertEqual(defaults_cache[(self.TEST_DATE, "Finishing")]["reason"], "Initial")

		# Simulate a concurrent race in _upsert_record (e.g. save_planned_targets racing with snapshot sync).
		calls["n"] = 0
		msg_count_before = len(getattr(frappe.local, "message_log", []))
		with patch.object(report, "_find_whole_department_record_name", side_effect=raced_find):
			updated = report._upsert_record(
				self.TEST_DATE,
				"Finishing",
				planned_target=1500,
				update_planned=True,
			)
		self.assertEqual(updated["name"], first.name)
		self.assertEqual(updated["planned_target"], 1500.0)
		self.assertEqual(updated["reason"], "Initial")
		self.assertEqual(len(getattr(frappe.local, "message_log", [])), msg_count_before)
		self.assertEqual(
			frappe.db.count(report.DOCTYPE, {"target_date": self.TEST_DATE, "department": "Finishing", "style": ""}),
			1,
		)

		# Editing an existing whole-department row to assign a style must be rejected.
		existing_doc = frappe.get_doc(report.DOCTYPE, first.name)
		existing_doc.style = "Roy"
		with self.assertRaises(frappe.ValidationError):
			existing_doc.save()
		frappe.clear_last_message()
