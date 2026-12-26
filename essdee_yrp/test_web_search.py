from unittest import TestCase
from unittest.mock import patch

import frappe

from essdee_yrp import web_search


class TestDepartmentCapabilities(TestCase):
	def test_returns_every_source_keyed_by_name(self):
		sources = {
			"cutting": lambda: {"cutting-plans": {"can_read": True}},
			"merch": lambda: {"sections": {}},
		}
		with patch.dict(web_search.CAPABILITY_SOURCES, sources, clear=True):
			self.assertEqual(
				web_search.get_department_capabilities(),
				{"cutting": {"cutting-plans": {"can_read": True}}, "merch": {"sections": {}}},
			)

	def test_filters_to_requested_departments_only(self):
		called = []

		def make(name):
			def fn():
				called.append(name)
				return {"ok": name}

			return fn

		sources = {"sales": make("sales"), "planning": make("planning"), "cutting": make("cutting")}
		with patch.dict(web_search.CAPABILITY_SOURCES, sources, clear=True):
			result = web_search.get_department_capabilities(departments='["sales", "planning", "unknown"]')
		self.assertEqual(result, {"sales": {"ok": "sales"}, "planning": {"ok": "planning"}})
		self.assertEqual(called, ["sales", "planning"])

	def test_planning_dashboard_subsource_skips_full_planning_capabilities(self):
		called = []
		sources = {"sales": lambda: {"sections": {}}, "planning": lambda: called.append("planning") or {}}
		with (
			patch.dict(web_search.CAPABILITY_SOURCES, sources, clear=True),
			patch.object(web_search.planning_dashboard, "has_dashboard_access", return_value=True),
		):
			result = web_search.get_department_capabilities(departments='["sales", "planning_dashboard"]')
		self.assertEqual(called, [])
		self.assertEqual(result, {"sales": {"sections": {}}, "planning": {"sections": {"dashboard": {"can_read": True}}}})

	def test_planning_dashboard_doctypes_match_frontend_workspace_sections(self):
		from pathlib import Path
		import re

		src = (
			Path(__file__).resolve().parent.parent
			/ "frontend/src/departments/workspace/workspaceSections.js"
		).read_text(encoding="utf-8")
		match = re.search(r"PLANNING_DASHBOARD_DOCTYPES\s*=\s*\[([\s\S]*?)\]", src)
		self.assertIsNotNone(match, "PLANNING_DASHBOARD_DOCTYPES not found in workspaceSections.js")
		frontend_doctypes = tuple(re.findall(r'"([^"]+)"', match.group(1)))
		self.assertEqual(frontend_doctypes, web_search.planning_dashboard.DASHBOARD_DOCTYPES)

	def test_shares_one_report_access_scope(self):
		scopes = []

		def source():
			scopes.append(frappe.local.report_access)
			return {}

		with patch.dict(web_search.CAPABILITY_SOURCES, {"first": source, "second": source}, clear=True):
			web_search.get_department_capabilities()
		self.assertIsNotNone(scopes[0])
		self.assertIs(scopes[0], scopes[1])

	def test_covers_every_department_capability_endpoint(self):
		self.assertEqual(
			set(web_search.CAPABILITY_SOURCES),
			{
				"cutting",
				"cutting_reports",
				"fabric_store",
				"cut_panel_store",
				"sewing",
				"finishing",
				"quality",
				"merch",
				"purchase",
				"merch_purchase",
				"merch_pd",
				"sales",
				"planning",
				"pd",
				"accounts",
				"hr",
			},
		)

	def test_a_limited_user_gets_a_payload_without_errors(self):
		frappe.set_user("Guest")
		try:
			payload = web_search.get_department_capabilities()
		finally:
			frappe.set_user("Administrator")
		self.assertFalse(payload["merch"]["sections"]["lots"]["can_read"])
