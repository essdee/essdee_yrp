from unittest.mock import patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp.cutter_filter import (
	extract_unit_tokens,
	filter_cutters_for_unit,
	normalize_unit_text,
	validate_cutter_for_unit,
)


class TestCutterFilter(UnitTestCase):
	def test_normalize_unit_text_handles_spelling_variants_and_company_suffix(self):
		self.assertEqual(normalize_unit_text("Chengapalli Cutting"), "chengapali cuting")
		self.assertEqual(normalize_unit_text("Chengappali - EKMPL"), "chengapali")
		self.assertEqual(normalize_unit_text("Chengappalli"), "chengapali")
		self.assertEqual(normalize_unit_text("Kunnathur Cutting"), "kunathur cuting")

	def test_extract_unit_tokens_ignores_noise_words(self):
		tokens, _targets = extract_unit_tokens(cutting_location="Chengapalli Cutting")
		self.assertEqual(tokens, ["chengapali"])
		tokens_k, _ = extract_unit_tokens(cutting_location="Kunnathur Cutting")
		self.assertEqual(tokens_k, ["kunathur"])

	def test_filter_cutters_matches_employee_branch_department_or_designation(self):
		records = [
			{
				"name": "Cutter A",
				"employee": "EMP-001",
				"branch": "Chengappali",
				"department": "Cutting - EKMPL",
				"designation": "Cutter",
			},
			{
				"name": "Cutter B",
				"employee": "EMP-002",
				"branch": "Kunnathur",
				"department": "Cutting - EKMPL",
				"designation": "Cutter",
			},
			{
				"name": "Cutter C",
				"employee": "EMP-003",
				"branch": "",
				"department": "Chengapalli Cutting - EKMPL",
				"designation": "Master Cutter",
			},
			{
				"name": "Unmapped Cutter",
				"employee": "",
				"branch": "",
				"department": "",
				"designation": "",
			},
		]
		chengapalli = filter_cutters_for_unit(records, cutting_location="Chengapalli Cutting")
		self.assertEqual([r["name"] for r in chengapalli], ["Cutter A", "Cutter C"])

		kunnathur = filter_cutters_for_unit(records, cutting_location="Kunnathur Cutting")
		self.assertEqual([r["name"] for r in kunnathur], ["Cutter B"])

	def test_filter_cutters_keeps_legacy_unmapped_cutters_when_no_employee_is_mapped_anywhere(self):
		records = [
			{"name": "Seed Cutter", "employee": "", "branch": "", "department": "", "designation": ""}
		]
		result = filter_cutters_for_unit(records, cutting_location="Chengapalli Cutting")
		self.assertEqual([r["name"] for r in result], ["Seed Cutter"])

	def test_validate_cutter_for_unit_rejects_cutter_from_other_unit(self):
		records = [
			{"name": "Cutter A", "employee": "EMP-1", "branch": "Chengapalli", "department": "Cutting", "designation": "Cutter"},
			{"name": "Cutter B", "employee": "EMP-2", "branch": "Kunnathur", "department": "Cutting", "designation": "Cutter"},
		]
		with (
			patch(
				"essdee_yrp.cutter_filter.resolve_cutting_unit_context",
				return_value={"cutting_location": "Chengapalli Cutting", "supplier": "SUP-1", "supplier_name": "Seed Cutting Unit"},
			),
			patch("essdee_yrp.cutter_filter.is_simple_cutting_unit", return_value=True),
			patch("essdee_yrp.cutter_filter.get_cutter_records", return_value=records),
		):
			validate_cutter_for_unit("Cutter A", supplier="SUP-1")
			with self.assertRaises(frappe.ValidationError):
				validate_cutter_for_unit("Cutter B", supplier="SUP-1")

	def test_existing_units_machine_and_manual_cutting_are_not_filtered(self):
		from essdee_yrp.cutter_filter import get_cutters_for_unit

		records = [
			{"name": "Simple Cutter", "employee": "EMP-1", "branch": "Chengapalli", "department": "Cutting", "designation": "Cutter"},
			{"name": "Legacy Cutter", "employee": "", "branch": "", "department": "", "designation": ""},
		]
		with (
			patch("essdee_yrp.cutter_filter.get_cutter_records", return_value=records),
			patch("essdee_yrp.cutter_filter.get_simple_cutting_locations", return_value={"Chengapalli Cutting", "Kunnathur Cutting"}),
			patch("essdee_yrp.cutter_filter.get_unit_location", return_value=None),
		):
			# Machine Cutting and Manual Cutting return all cutters unfiltered, even when Simple Cutting has Employee mappings.
			self.assertEqual(
				get_cutters_for_unit(cutting_location="Machine Cutting"),
				["Simple Cutter", "Legacy Cutter"],
			)
			self.assertEqual(
				get_cutters_for_unit(cutting_location="Manual Cutting"),
				["Simple Cutter", "Legacy Cutter"],
			)
			validate_cutter_for_unit("Legacy Cutter", cutting_location="Machine Cutting")
			validate_cutter_for_unit("Legacy Cutter", cutting_location="Manual Cutting")

			# Simple Cutting unit still filters by Employee mapping.
			self.assertEqual(
				get_cutters_for_unit(cutting_location="Chengapalli Cutting"),
				["Simple Cutter"],
			)
			with self.assertRaises(frappe.ValidationError):
				validate_cutter_for_unit("Legacy Cutter", cutting_location="Chengapalli Cutting")

	def test_get_cutter_records_uses_only_available_cutter_fields_and_live_employee_mapping(self):
		from essdee_yrp.cutter_filter import get_cutter_records

		class _CutterMeta:
			def has_field(self, fieldname):
				return fieldname in {"cutter", "piece_rate", "employee", "employee_name"}

		cutter_rows = [
			frappe._dict(name="Cutter A", employee="EMP-001", employee_name="Alice"),
			frappe._dict(name="Cutter B", employee="EMP-002", employee_name="Bob"),
			frappe._dict(name="Cutter Left", employee="EMP-003", employee_name="Charlie"),
		]
		emp_rows = [
			frappe._dict(
				name="EMP-001",
				employee_name="Alice",
				branch="Chengapalli",
				department="Cutting - EKMPL",
				designation="Cutter",
				status="Active",
			),
			frappe._dict(
				name="EMP-002",
				employee_name="Bob",
				branch="Kunnathur",
				department="Cutting - EKMPL",
				designation="Cutter",
				status="Active",
			),
			frappe._dict(
				name="EMP-003",
				employee_name="Charlie",
				branch="Chengapalli",
				department="Cutting - EKMPL",
				designation="Cutter",
				status="Left",
			),
		]

		def fake_get_all(doctype, *args, **kwargs):
			if doctype == "SD YRP Cutter":
				self.assertEqual(kwargs.get("fields"), ["name", "employee", "employee_name"])
				return cutter_rows
			if doctype == "Employee":
				return emp_rows
			return []

		with (
			patch("essdee_yrp.cutter_filter.frappe.get_meta", return_value=_CutterMeta()),
			patch("essdee_yrp.cutter_filter.frappe.get_all", side_effect=fake_get_all),
		):
			records = get_cutter_records()

		self.assertEqual([r["name"] for r in records], ["Cutter A", "Cutter B"])
		self.assertEqual(records[0]["branch"], "Chengapalli")
		self.assertEqual(records[1]["branch"], "Kunnathur")
		chengapalli = filter_cutters_for_unit(records, cutting_location="Chengapalli Cutting")
		self.assertEqual([r["name"] for r in chengapalli], ["Cutter A"])

	def test_search_and_query_return_only_cutter_name_without_extra_details(self):
		from essdee_yrp.cutter_filter import cutter_query, search_cutters_for_link

		records = [
			{
				"name": "Cutter A",
				"employee": "EMP-001",
				"employee_name": "Alice",
				"branch": "Chengapalli",
				"department": "Cutting - EKMPL",
				"designation": "Cutter",
				"description": "Alice · Chengapalli · Cutting - EKMPL · Cutter",
			}
		]
		with (
			patch("essdee_yrp.cutter_filter.frappe.has_permission"),
			patch("essdee_yrp.cutter_filter.get_cutters_for_unit", return_value=records),
		):
			self.assertEqual(
				search_cutters_for_link("", {"cutting_location": "Chengapalli Cutting"}),
				[{"name": "Cutter A", "label": "Cutter A"}],
			)
			self.assertEqual(
				cutter_query("SD YRP Cutter", "", "name", 0, 20, {"cutting_location": "Chengapalli Cutting"}),
				[("Cutter A",)],
			)
