from unittest import TestCase
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.essdee_yrp.report.sd_yrp_work_order_report import sd_yrp_work_order_report as report
from essdee_yrp.planning.reports.report_test_support import PlanningReportLiveChecks


class TestPlanningWorkOrder(TestCase):
	def test_dynamic_received_columns_keep_desk_order(self):
		columns = report.get_columns(["Accepted", "Rework"])
		names = [column["fieldname"] for column in columns]
		self.assertEqual(names[10:18], [
			"total_no_of_pieces_delivered", "total_no_of_pieces_received", "delivered_weight", "received_weight",
			"Accepted", "Rework", "others", "pending",
		])
		self.assertEqual(names[-4:], ["first_dc_date", "last_dc_date", "first_grn_date", "last_grn_date"])

	def test_cloth_weights_reduce_delivery_by_returns_and_skip_garment_processes(self):
		rows = [
			{"work_order": "WO-CLOTH", "process_name": "Knitting"},
			{"work_order": "WO-NOT-SENT", "process_name": "Knitting"},
			{"work_order": "WO-GARMENT", "process_name": "Stitching"},
		]
		with (
			patch.object(frappe, "get_all", return_value=["Knitting"]),
			patch.object(report, "get_delivery_weights", return_value=(("WO-CLOTH", 840.5),)) as deliveries,
			patch.object(
				report, "get_receipt_weights", return_value=(("WO-CLOTH", 0, 700.25), ("WO-CLOTH", 1, 100.5))
			),
		):
			weights = report.get_cloth_weights(rows)
		deliveries.assert_called_once_with(("WO-CLOTH", "WO-NOT-SENT"))
		self.assertEqual(weights, {
			"WO-CLOTH": {"delivered_weight": 740.0, "received_weight": 700.25},
			"WO-NOT-SENT": {"delivered_weight": 0, "received_weight": 0},
		})

	def test_empty_settings_error_is_not_swallowed(self):
		with patch.object(frappe.db, "get_single_value", return_value=None):
			with self.assertRaises(AttributeError):
				report.execute({"based_on": "WO Status"})


class TestPlanningWorkOrderLive(PlanningReportLiveChecks, IntegrationTestCase):
	report_key = "planning-work-order"
	filters = {"based_on": "Date", "from_date": "1900-01-01", "to_date": "1900-01-01"}
	expected_column = "work_order"

	def setUp(self):
		super().setUp()
		self.previous_types = frappe.db.get_single_value("SD YRP MRP Settings", "received_type_list")
		frappe.db.set_single_value("SD YRP MRP Settings", "received_type_list", "Accepted,Rework")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.set_single_value("SD YRP MRP Settings", "received_type_list", self.previous_types)
		super().tearDown()
