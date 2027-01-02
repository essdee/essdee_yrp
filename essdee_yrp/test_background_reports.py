from types import SimpleNamespace
from unittest.mock import patch

import frappe
from frappe.core.doctype.prepared_report.prepared_report import generate_report
from frappe.desk.query_report import export_query
from frappe.desk.query_report import run as run_desk_report
from frappe.tests import IntegrationTestCase
from frappe.utils import add_to_date, now_datetime, set_request

REPORT = "SD YRP Purchase Order Itemwise"
MODULE = "essdee_yrp.overrides.report"


class TestBackgroundReports(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		self.saved_request = getattr(frappe.local, "request", None)
		self.was_prepared = frappe.db.get_value("Report", REPORT, "prepared_report")
		self.set_prepared(1)
		self.filters = {"purchase_order": f"_Test Missing {frappe.generate_hash(length=8)}"}
		self.start_request()

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.local.request = self.saved_request
		for name in self.get_runs():
			frappe.delete_doc("Prepared Report", name, ignore_permissions=True, force=True)
		self.set_prepared(self.was_prepared)
		frappe.db.commit()

	def set_prepared(self, value):
		frappe.db.set_value("Report", REPORT, "prepared_report", value, update_modified=False)
		frappe.clear_document_cache("Report", REPORT)

	def start_request(self):
		set_request(method="GET", path="/api/method/frappe.desk.query_report.run")

	def get_runs(self):
		return frappe.get_all(
			"Prepared Report",
			filters={"report_name": REPORT, "filters": ("like", f"%{self.filters['purchase_order']}%")},
			pluck="name",
		)

	def run_live(self, **arguments):
		return run_desk_report(REPORT, filters=dict(self.filters), ignore_prepared_report=True, are_default_filters=True, **arguments)

	def queue(self):
		with patch("frappe.core.doctype.prepared_report.prepared_report.enqueue"):
			self.assertRaisesRegex(frappe.ValidationError, "being prepared", self.run_live)

	def finish(self, name):
		frappe.local.request = None
		generate_report(name)
		self.start_request()

	def test_live_request_is_queued_once_and_then_reads_the_result(self):
		self.queue()
		self.queue()
		runs = self.get_runs()
		self.assertEqual(len(runs), 1)
		self.finish(runs[0])
		stored = self.run_live()
		frappe.local.request = None
		direct = self.run_live()
		self.assertEqual(stored["columns"], direct["columns"])
		self.assertEqual(stored["result"], direct["result"])

	def test_failed_run_shows_its_error_then_can_be_queued_again(self):
		self.queue()
		name = self.get_runs()[0]
		frappe.db.set_value("Prepared Report", name, {"status": "Error", "error_message": "Broken"})
		self.assertRaises(frappe.ValidationError, self.run_live)
		self.assertEqual(len(self.get_runs()), 1)
		frappe.db.set_value("Prepared Report", name, "creation", add_to_date(now_datetime(), minutes=-6))
		self.queue()
		self.assertEqual(len(self.get_runs()), 2)

	def test_old_result_is_not_reused(self):
		self.queue()
		name = self.get_runs()[0]
		self.finish(name)
		frappe.db.set_value("Prepared Report", name, "creation", add_to_date(now_datetime(), hours=-2))
		self.queue()
		self.assertEqual(len(self.get_runs()), 2)

	def test_total_row_is_not_doubled(self):
		report = frappe.get_doc("Report", REPORT)
		report.add_total_row = 1
		run = SimpleNamespace(get_prepared_data=lambda: b'{"columns": ["A"], "result": [[1], [2], ["Total"]]}')
		self.assertEqual(report.read_prepared_result(run)[1], [[1], [2]])

	def test_desk_export_with_changed_columns_does_not_run_live(self):
		frappe.local.form_dict = frappe._dict(
			report_name=REPORT, file_format_type="CSV", filters=frappe.as_json(self.filters),
			custom_columns='[{"fieldname": "name", "label": "Name"}]', visible_idx="[]",
		)
		with patch("frappe.core.doctype.prepared_report.prepared_report.enqueue"):
			self.assertRaisesRegex(frappe.ValidationError, "being prepared", export_query)

	def test_partner_and_other_reports_stay_live(self):
		report = frappe.get_doc("Report", REPORT)
		self.assertTrue(report.must_run_in_background)
		with patch(f"{MODULE}.is_partner_user", return_value=True):
			self.assertFalse(report.must_run_in_background)
		self.assertFalse(frappe.get_doc("Report", "SD YRP Lot Consumption Report").must_run_in_background)
