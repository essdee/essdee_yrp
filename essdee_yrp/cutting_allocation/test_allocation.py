from unittest.mock import patch

import frappe

from essdee_yrp.cutting_allocation import web
from essdee_yrp.time_and_action.create import create_time_and_action
from essdee_yrp.time_and_action.sheet import get_time_and_action_sheet
from essdee_yrp.time_and_action.test_rules import DEPENDENCIES, STEPS, set_window
from essdee_yrp.time_and_action.testing import (
	TimeAndActionTestCase,
	make_lot,
	make_master,
	use_company_holidays,
)

TIME_AND_ACTION = "SD YRP Time and Action"
SETTINGS = "SD YRP T and A Settings"
COMPUTED = ("planned_cutting_start_date", "planned_cutting_end_date", "planned_cutting_dispatch_date")


class TestCuttingAllocation(TimeAndActionTestCase):
	def setUp(self):
		use_company_holidays([], "2025-01-01", "2028-12-31")
		frappe.db.set_single_value(SETTINGS, "cutting_holiday_list", None)
		for field in ("machine_cutting_work_station", "manual_cutting_work_station"):
			frappe.db.set_single_value(SETTINGS, field, None)
		# Keep the site's own cutting queues out of the test's queues; rolled back after each test.
		frappe.db.sql("update `tabSD YRP Time and Action` set cutting_type = null")
		set_window(3650, 3650)
		self.master = make_master(STEPS, DEPENDENCIES)
		self.first, self.second, self.manual = (self.make_time_and_action() for _ in range(3))

	def make_time_and_action(self, qty=8000):
		name = create_time_and_action("SD YRP Lot", make_lot(), self.master.name, "2026-11-02")
		frappe.db.set_value(TIME_AND_ACTION, name, "qty", qty)
		return name

	def save(self, name, **values):
		return web.save_cutting_allocation(name, frappe.as_json(values))

	def stored(self, name):
		values = frappe.db.get_value(TIME_AND_ACTION, name, ["cutting_duration", *COMPUTED], as_dict=True)
		return (values.cutting_duration, *(str(values[field]) for field in COMPUTED))

	def allocate_two(self):
		self.save(
			self.first,
			cutting_type="Machine",
			cutting_priority=1,
			cutting_target=4000,
			fixed_cutting_start_date="2026-12-01",
		)
		return self.save(self.second, cutting_type="Machine", cutting_priority=2, cutting_target=4000)

	def test_saving_chains_the_next_priority_from_the_previous_end(self):
		self.allocate_two()
		self.assertEqual(self.stored(self.first), (2.0, "2026-12-01", "2026-12-03", "2026-12-04"))
		self.assertEqual(self.stored(self.second), (2.0, "2026-12-04", "2026-12-06", "2026-12-07"))

	def test_reply_carries_every_recomputed_row_of_the_cutting_type(self):
		rows = {row["name"]: row for row in self.allocate_two()["rows"]}
		self.assertEqual(set(rows), {self.first, self.second})
		self.assertEqual(str(rows[self.second]["planned_cutting_start_date"]), "2026-12-04")

	def test_lower_priority_number_goes_first_and_takes_over_the_queue_start(self):
		self.allocate_two()
		self.save(self.first, cutting_priority=3)
		self.assertEqual(self.stored(self.second)[1:3], ("2026-12-01", "2026-12-03"))
		self.assertEqual(self.stored(self.first)[1:3], ("2026-12-04", "2026-12-06"))
		self.assertEqual(self.fixed_starts(), {self.second: "2026-12-01", self.first: "None"})

	def test_only_the_first_row_keeps_a_typed_start_later_ones_chain(self):
		self.allocate_two()
		self.save(self.second, fixed_cutting_start_date="2026-12-20")
		self.assertEqual(self.stored(self.second)[1], "2026-12-04")
		self.assertEqual(self.fixed_starts(), {self.first: "2026-12-01", self.second: "None"})

	def test_new_priority_chains_after_the_last_one(self):
		self.allocate_two()
		third = self.make_time_and_action()
		self.save(third, cutting_type="Machine", cutting_priority=3, cutting_target=4000)
		self.assertEqual(self.stored(third)[1], "2026-12-07")

	def test_rows_say_which_one_holds_the_queue_start(self):
		rows = {row["name"]: row for row in self.allocate_two()["rows"]}
		self.assertEqual(
			(rows[self.first]["is_cutting_start"], rows[self.second]["is_cutting_start"]), (True, False)
		)
		sheet_rows = {
			row["name"]: row for row in get_time_and_action_sheet(masters=[self.master.name])["rows"]
		}
		self.assertEqual(sheet_rows[self.first]["is_cutting_start"], True)
		self.assertEqual(sheet_rows[self.manual]["is_cutting_start"], False)

	def test_saving_cutting_inputs_never_touches_action_rows(self):
		before = frappe.get_all(
			"SD YRP Time and Action Detail", filters={"parent": self.first}, fields=["*"], order_by="idx"
		)
		self.allocate_two()
		after = frappe.get_all(
			"SD YRP Time and Action Detail", filters={"parent": self.first}, fields=["*"], order_by="idx"
		)
		self.assertEqual(after, before)

	def fixed_starts(self):
		return {
			name: str(frappe.db.get_value(TIME_AND_ACTION, name, "fixed_cutting_start_date"))
			for name in (self.first, self.second)
		}

	def test_cutting_types_chain_separately(self):
		self.allocate_two()
		self.save(self.manual, cutting_type="Manual", cutting_priority=1, cutting_target=4000)
		self.assertEqual(self.stored(self.manual), (2.0, "None", "None", "None"))

	def test_duration_is_the_planned_qty_over_the_target(self):
		self.allocate_two()
		frappe.db.set_value(TIME_AND_ACTION, self.first, "qty", 12000)
		self.save(self.first, cutting_target=4000)
		self.assertEqual(self.stored(self.first), (3.0, "2026-12-01", "2026-12-04", "2026-12-05"))

	def test_allocation_qty_is_no_longer_an_input(self):
		self.assertRaises(frappe.ValidationError, self.save, self.first, cutting_allocation_qty=12000)

	def test_blank_numbers_save_as_zero_and_blank_priority_leaves_the_queue(self):
		self.allocate_two()
		self.save(self.first, cutting_priority="", cutting_target="")
		self.save(self.second, cutting_priority=None)
		self.assertEqual(
			frappe.db.get_value(
				TIME_AND_ACTION, self.first, ["cutting_priority", "cutting_target"], as_dict=True
			),
			{"cutting_priority": 0, "cutting_target": 0},
		)
		self.assertEqual(self.stored(self.second)[1:], ("None", "None", "None"))

	def test_moving_to_another_cutting_type_reschedules_the_one_it_left(self):
		self.allocate_two()
		self.save(self.first, cutting_type="Manual")
		self.assertEqual(self.stored(self.second)[1:], ("None", "None", "None"))

	def test_clearing_the_cutting_type_clears_the_dates(self):
		self.allocate_two()
		self.save(self.second, cutting_type=None)
		self.assertEqual(self.stored(self.second), (0, "None", "None", "None"))

	def test_autosave_keeps_the_modified_timestamp(self):
		before = frappe.db.get_value(TIME_AND_ACTION, self.first, "modified")
		self.allocate_two()
		self.assertEqual(frappe.db.get_value(TIME_AND_ACTION, self.first, "modified"), before)

	def test_only_allocation_inputs_are_saved(self):
		self.assertRaises(frappe.ValidationError, self.save, self.first, status="Completed")

	def test_target_cannot_be_negative(self):
		self.assertRaises(frappe.ValidationError, self.save, self.first, cutting_target=-1)

	def test_needs_write_permission(self):
		with patch.object(web.frappe, "has_permission", return_value=False):
			self.assertRaises(frappe.PermissionError, self.save, self.first, cutting_priority=1)

	def test_cutting_holiday_list_setting_is_used(self):
		frappe.db.set_single_value(SETTINGS, "cutting_holiday_list", use_company_holidays(["2026-12-02"]))
		use_company_holidays([], "2025-01-01", "2028-12-31")
		self.allocate_two()
		self.assertEqual(self.stored(self.first)[1:3], ("2026-12-01", "2026-12-04"))

	def test_desk_save_reschedules_too(self):
		self.allocate_two()
		doc = frappe.get_doc(TIME_AND_ACTION, self.first)
		doc.cutting_target = 8000
		doc.save()
		self.assertEqual(self.stored(self.second)[1], "2026-12-03")

	def test_sheet_rows_carry_the_cutting_allocation(self):
		self.allocate_two()
		rows = {row["name"]: row for row in get_time_and_action_sheet(masters=[self.master.name])["rows"]}
		row = rows[self.second]
		self.assertEqual(
			(row["cutting_type"], row["cutting_priority"], row["cutting_target"]), ("Machine", 2, 4000)
		)
		self.assertEqual(str(row["planned_cutting_end_date"]), "2026-12-06")
		self.assertNotIn("cutting_allocation_qty", row)

	def test_sheet_says_whether_the_user_can_edit_the_cutting_allocation(self):
		self.assertTrue(get_time_and_action_sheet(masters=[self.master.name])["can_edit_cutting"])
		with patch(
			"essdee_yrp.time_and_action.sheet.frappe.has_permission",
			side_effect=lambda doctype, ptype="read", *args, **kwargs: ptype != "write",
		):
			self.assertFalse(get_time_and_action_sheet(masters=[self.master.name])["can_edit_cutting"])
