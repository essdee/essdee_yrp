from unittest.mock import patch

import frappe

from essdee_yrp.time_and_action import sheet
from essdee_yrp.time_and_action.create import create_time_and_action
from essdee_yrp.time_and_action.sheet import get_time_and_action_sheet
from essdee_yrp.time_and_action.test_rules import DEPENDENCIES, STEPS, save_actuals, set_window
from essdee_yrp.time_and_action.testing import (
	TimeAndActionTestCase,
	make_lot,
	make_master,
	use_company_holidays,
)

TIME_AND_ACTION = "SD YRP Time and Action"


class TestTimeAndActionSheet(TimeAndActionTestCase):
	def setUp(self):
		use_company_holidays([], "2025-01-01", "2028-12-31")
		set_window(3650, 3650)
		self.master = make_master(STEPS, DEPENDENCIES)
		self.lot = make_lot()
		frappe.db.set_value("SD YRP Lot", self.lot, "total_cutting_qty", 480)
		self.name = create_time_and_action("SD YRP Lot", self.lot, self.master.name, "2026-11-02")

	def sheet_row(self, **filters):
		payload = get_time_and_action_sheet(masters=[self.master.name], **filters)
		return payload, {row["name"]: row for row in payload["rows"]}.get(self.name)

	def test_master_steps_are_the_columns_in_action_order(self):
		payload, _row = self.sheet_row()
		self.assertEqual([step["action"] for step in payload["steps"]], [action for action, _ in STEPS])
		self.assertEqual([row["name"] for row in payload["rows"]], [self.name])

	def test_row_carries_lot_item_qty_and_master(self):
		_, row = self.sheet_row()
		expected = frappe.db.get_value(TIME_AND_ACTION, self.name, ["item", "qty", "status"], as_dict=True)
		self.assertEqual(
			(row["lot"], row["item"], row["qty"], row["status"]),
			(self.lot, expected.item, expected.qty, expected.status),
		)
		self.assertEqual((row["master"], row["master_description"]), (self.master.name, "TA-TEST master"))
		self.assertEqual(row["cutting_qty"], 480)

	def test_step_cells_hold_planned_rescheduled_and_actual_dates(self):
		first = STEPS[0][0]
		save_actuals(self.name, {first: "2026-11-09"})
		_, row = self.sheet_row()
		detail = frappe.db.get_value(
			"SD YRP Time and Action Detail",
			{"parent": self.name, "action": first},
			["date", "rescheduled_date", "date_diff", "lead_time"],
			as_dict=True,
		)
		cell = row["steps"][first]
		self.assertEqual(str(cell["actual"]), "2026-11-09")
		self.assertEqual((cell["planned"], cell["rescheduled"]), (detail.date, detail.rescheduled_date))
		self.assertEqual((cell["diff"], cell["lead_time"]), (detail.date_diff, detail.lead_time))
		self.assertIsNone(row["steps"][STEPS[1][0]]["actual"])

	def test_filters_status_and_search(self):
		self.assertIsNotNone(self.sheet_row(search=self.lot[-6:])[1])
		self.assertIsNone(self.sheet_row(search="TA-NO-SUCH-LOT")[1])
		self.assertIsNone(self.sheet_row(status="Completed")[1])
		self.assertIsNotNone(self.sheet_row(status="")[1])

	def test_masters_filter_accepts_a_json_list(self):
		names = [
			row["name"]
			for row in get_time_and_action_sheet(masters=frappe.as_json([self.master.name]))["rows"]
		]
		self.assertEqual(names, [self.name])

	def test_season_filter_follows_the_lot(self):
		self.assertIsNone(self.sheet_row(season="TA-NO-SUCH-SEASON")[1])

	def test_reads_with_one_query(self):
		with patch.object(sheet.frappe, "get_doc", side_effect=AssertionError("no per-row get_doc")):
			self.sheet_row()

	def test_needs_time_and_action_read(self):
		with patch.object(sheet.frappe, "has_permission", return_value=False):
			self.assertRaises(frappe.PermissionError, get_time_and_action_sheet)

	def test_steps_merge_masters_in_their_own_order(self):
		without = ["FABRIC", "CUTTING", "SEWING", "DISPATCH"]
		with_embellishment = ["FABRIC", "CUTTING", "EMBELLISHMENT", "SEWING", "DISPATCH"]
		self.assertEqual(
			sheet.merge_step_order([without, with_embellishment]),
			["FABRIC", "CUTTING", "EMBELLISHMENT", "SEWING", "DISPATCH"],
		)
