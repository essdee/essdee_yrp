"""Retired Time and Action fields pass only while the source holds no data in them."""

import runpy
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.migration.engine import MigrationError, build_plan, transform_document
from essdee_yrp.migration.live import (
	F15SourceBridge,
	_assert_retired_source_is_empty,
	build_live_schema_analysis,
)
from essdee_yrp.migration.rules import RETIRED_SOURCE_DOCTYPES, RETIRED_TIME_AND_ACTION_FIELDS, RULES

BRIDGE = Path(__file__).resolve().parents[2] / "scripts" / "f15_source_bridge.py"


class RetiredFieldRulesTest(unittest.TestCase):
	def build(self):
		source = {
			"Work Station Action": {"fields": [{"fieldname": "colour", "fieldtype": "Data"}]},
			"Other": {"fields": [{"fieldname": "colour", "fieldtype": "Data"}]},
		}
		target = {name: {"fields": []} for name in source}
		return build_plan(source, target, rules=RULES)

	def test_only_declared_fields_are_accepted_without_a_target(self):
		self.assertEqual(self.build().issues, ("Other: colour: target field 'colour' does not exist",))

	def test_every_retired_field_is_declared_and_no_other_rule_is_lost(self):
		for doctype, fieldnames in RETIRED_TIME_AND_ACTION_FIELDS.items():
			self.assertLessEqual(set(fieldnames), set(RULES[doctype].ignored_fields))

	def test_a_document_with_data_in_a_retired_field_is_blocked(self):
		plan = self.build()
		transform_document({"doctype": "Work Station Action", "name": "A", "colour": ""}, plan)
		with self.assertRaisesRegex(MigrationError, "Work Station Action.colour"):
			transform_document({"doctype": "Work Station Action", "name": "A", "colour": "Red"}, plan)


class RetiredSourceGuardTest(unittest.TestCase):
	def test_analyse_blocks_and_names_the_populated_fields(self):
		rows = [{"source": "Time and Action.lot", "rows": 3}]
		source = SimpleNamespace(iter_retired_usage=lambda fields, doctypes: iter(rows))
		with (
			patch("essdee_yrp.migration.live._assert_target_site"),
			self.assertRaisesRegex(MigrationError, "Time and Action.lot: 3 rows"),
		):
			build_live_schema_analysis(SimpleNamespace(), source)

	def test_empty_source_passes_and_asks_for_every_retired_name(self):
		bridge = F15SourceBridge(SimpleNamespace())
		with patch.object(bridge, "_run", return_value=iter([])) as run:
			_assert_retired_source_is_empty(bridge)
		command, option, scope = run.call_args.args[0]
		self.assertEqual((command, option), ("retired-usage", "--scope-json"))
		scope = frappe.parse_json(scope)
		self.assertEqual(scope["doctypes"], list(RETIRED_SOURCE_DOCTYPES))
		self.assertEqual(set(scope["fields"]), set(RETIRED_TIME_AND_ACTION_FIELDS))


class RetiredUsageBridgeTest(IntegrationTestCase):
	"""The bridge counts real rows: text, number, child table, Single and whole DocType."""

	SCOPE = {
		"doctypes": ["ToDo", "No Such DocType"],
		"fields": {
			"ToDo": ["description", "no_such_field"],
			"DocField": ["reqd"],
			"User": ["roles"],
			"System Settings": ["time_zone", "no_such_field"],
			"No Such DocType": ["lot"],
		},
	}

	def usage(self):
		usage = runpy.run_path(str(BRIDGE))["retired_usage"]
		return {row["source"]: row["rows"] for row in usage(frappe, self.SCOPE)}

	def test_populated_sources_are_counted_and_missing_ones_are_not(self):
		frappe.db.delete("ToDo")
		self.assertNotIn("ToDo", self.usage())
		frappe.get_doc({"doctype": "ToDo", "description": "Retired"}).insert()
		usage = self.usage()
		self.assertEqual((usage["ToDo"], usage["ToDo.description"]), (1, 1))
		self.assertEqual(usage["DocField.reqd"], frappe.db.count("DocField", {"reqd": 1}))
		self.assertEqual(usage["User.roles"], frappe.db.count("Has Role", {"parenttype": "User"}))
		self.assertEqual(usage["System Settings.time_zone"], 1)
		self.assertFalse([name for name in usage if "no_such" in name or "No Such" in name])
