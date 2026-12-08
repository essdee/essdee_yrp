from unittest.mock import patch

import frappe

from essdee_yrp.finishing_allocation import web
from essdee_yrp.finishing_allocation.auto import (
	allocate_finishing_plan_lot,
	allocate_open_lots,
	allocate_time_and_action_lot,
	allocate_work_order_lot,
)
from essdee_yrp.finishing_allocation.test_allocation import UNITS, make_allocation, make_unit, planned_lot
from essdee_yrp.time_and_action.create import create_time_and_action
from essdee_yrp.time_and_action.lot_progress import LotProgress
from essdee_yrp.time_and_action.sheet import get_pending_counts, get_sheet_tab_rows
from essdee_yrp.time_and_action.test_create import submitted_production_order
from essdee_yrp.time_and_action.test_rules import DEPENDENCIES, STEPS, save_actuals, set_window
from essdee_yrp.time_and_action.testing import TimeAndActionTestCase, make_master, use_company_holidays

FINISHING_ACTION = STEPS[-1][0]


def make_packing_work_order(lot, supplier, includes_packing=1):
	"""A bare packing Work Order, written without validation; returns it for the hook."""
	doc = frappe.get_doc(
		{
			"doctype": "YRP Work Order",
			"name": f"WO-FA-AUTO-{frappe.generate_hash(length=6)}",
			"lot": lot,
			"supplier": supplier,
			"includes_packing": includes_packing,
		}
	)
	doc.db_insert()
	return doc


def make_finishing_plan(lot, work_order, fp_status="Ready to Pack"):
	"""A bare Finishing Plan, written without validation; returns it for the hook."""
	doc = frappe.get_doc(
		{
			"doctype": "SD YRP Finishing Plan",
			"name": f"FP-FA-AUTO-{frappe.generate_hash(length=6)}",
			"lot": lot,
			"work_order": work_order,
			"fp_status": fp_status,
		}
	)
	doc.db_insert()
	return doc


class TestFinishingAllocationAuto(TimeAndActionTestCase):
	def setUp(self):
		use_company_holidays([])
		set_window(3650, 3650)
		self.master = make_master(STEPS, DEPENDENCIES).name
		self.manual, self.lot = planned_lot(1200), planned_lot(6000)
		self.unit_a = make_allocation(UNITS[0], "2026-12-01", [{"lot": self.manual, "target": 5000}])

	def create(self, lot, *units):
		return create_time_and_action(
			"SD YRP Lot", lot, self.master, "2026-11-02", planned_suppliers={FINISHING_ACTION: list(units)}
		)

	def lots(self, unit):
		return [(row["lot"], row["target"]) for row in web.get_allocation(unit)["rows"]]

	def test_lot_appears_on_its_finishing_unit_without_add(self):
		self.create(self.lot, make_unit("FA-TEST-NOT-A-UNIT"), UNITS[0])
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000), (self.lot, 5000)])
		unallocated = [row["lot"] for row in web.get_unallocated_lots(self.lot)]
		self.assertNotIn(self.lot, unallocated)

	def test_saving_the_time_and_action_again_adds_no_duplicate(self):
		name = self.create(self.lot, UNITS[0])
		frappe.get_doc("SD YRP Time and Action", name).save()
		self.assertEqual([lot for lot, _target in self.lots(UNITS[0])].count(self.lot), 1)

	def test_manual_row_on_another_unit_is_kept(self):
		make_allocation(UNITS[1], "2026-12-01", [{"lot": self.lot, "target": 700}])
		self.create(self.lot, UNITS[0])
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000)])
		self.assertEqual(self.lots(UNITS[1]), [(self.lot, 700)])

	def test_lot_without_a_finishing_unit_stays_for_add_lots(self):
		self.create(self.lot, make_unit("FA-TEST-NOT-A-UNIT"))
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000)])
		self.assertIn(self.lot, [row["lot"] for row in web.get_unallocated_lots(self.lot)])

	def test_closed_lot_is_not_added(self):
		doc = frappe.get_doc("SD YRP Time and Action", self.create(self.lot))
		doc.append("planned_suppliers", {"action": FINISHING_ACTION, "supplier": UNITS[0]})
		doc.status = "Completed"
		allocate_time_and_action_lot(doc)
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000)])

	def test_packing_work_order_supplier_is_the_unit_when_nothing_is_planned(self):
		self.create(self.lot)
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000)])
		allocate_work_order_lot(make_packing_work_order(self.lot, UNITS[0]))
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000), (self.lot, 5000)])

	def test_planned_supplier_wins_over_the_work_order_supplier(self):
		make_allocation(UNITS[1], "2026-12-01", [])
		make_packing_work_order(self.lot, UNITS[0])
		self.create(self.lot, UNITS[1])
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000)])
		self.assertEqual(self.lots(UNITS[1]), [(self.lot, 12000)])

	def test_non_packing_work_order_is_ignored(self):
		self.create(self.lot)
		allocate_work_order_lot(make_packing_work_order(self.lot, UNITS[0], includes_packing=0))
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000)])

	def test_open_lot_missed_by_the_hooks_is_backfilled_once(self):
		self.create(self.lot)
		make_packing_work_order(self.lot, UNITS[0])
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000)])
		self.assertEqual(allocate_open_lots().get(UNITS[0]), [self.lot])
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000), (self.lot, 5000)])
		self.assertIsNone(allocate_open_lots().get(UNITS[0]))

	def test_open_lot_without_a_finishing_unit_is_listed_as_unassigned(self):
		self.create(self.lot)
		payload = web.get_allocations()
		self.assertIn(self.lot, [row["lot"] for row in payload["unassigned"]])
		self.assertNotIn(self.manual, [row["lot"] for row in payload["unassigned"]])

	def test_saving_a_finishing_plan_allocates_its_lot(self):
		work_order = make_packing_work_order(self.lot, UNITS[0])
		allocate_finishing_plan_lot(make_finishing_plan(self.lot, work_order.name))
		self.assertEqual(self.lots(UNITS[0]), [(self.manual, 5000), (self.lot, 5000)])

	def test_partially_dispatched_lot_with_an_in_progress_time_and_action_stays_open(self):
		self.create(self.lot, UNITS[0])
		work_order = make_packing_work_order(self.lot, UNITS[0])
		make_finishing_plan(self.lot, work_order.name, "Partially Dispatched")
		row = next(row for row in web.get_allocation(UNITS[0])["rows"] if row["lot"] == self.lot)
		self.assertTrue(row["is_done"])
		self.assertTrue(row["is_open"])
		manual = next(row for row in web.get_allocation(UNITS[0])["rows"] if row["lot"] == self.manual)
		self.assertFalse(manual["is_open"])

	def test_in_progress_time_and_action_with_every_action_done_is_not_open(self):
		name = self.create(self.lot, UNITS[0])
		work_order = make_packing_work_order(self.lot, UNITS[0])
		make_finishing_plan(self.lot, work_order.name, "Dispatched")
		save_actuals(name, {action: "2026-11-20" for action, _days in STEPS})
		row = next(row for row in web.get_allocation(UNITS[0])["rows"] if row["lot"] == self.lot)
		self.assertEqual(row["status"], "Completed")
		self.assertFalse(row["is_open"])

	def row_of(self, unit, lot):
		return next(row for row in web.get_allocation(unit)["rows"] if row["lot"] == lot)

	def test_lot_pending_on_the_sheet_is_shown_with_its_pending_qty(self):
		name = self.create(self.lot, UNITS[0])
		frappe.db.set_value("SD YRP Time and Action", name, "qty", 6000)
		work_order = make_packing_work_order(self.lot, UNITS[0])
		make_finishing_plan(self.lot, work_order.name, "Partially Dispatched")
		with patch.object(LotProgress, "dispatched_pieces", {self.lot: 3500}):
			row = self.row_of(UNITS[0], self.lot)
		self.assertEqual((row["is_pending"], row["pending_qty"]), (True, 2500))

	def test_fully_dispatched_lot_and_lot_without_time_and_action_are_not_pending(self):
		name = self.create(self.lot, UNITS[0])
		frappe.db.set_value("SD YRP Time and Action", name, "qty", 6000)
		with patch.object(LotProgress, "dispatched_pieces", {self.lot: 6000}):
			row = self.row_of(UNITS[0], self.lot)
			manual = self.row_of(UNITS[0], self.manual)
		self.assertEqual((row["is_pending"], row["pending_qty"]), (False, 0))
		self.assertEqual((manual["is_pending"], manual["pending_qty"]), (False, 1200))

	def test_page_counts_and_unassigned_follow_the_sheet_tabs(self):
		order = submitted_production_order()
		ppo_name = create_time_and_action("YRP Production Order", order, self.master, "2026-11-02")
		self.create(self.lot)
		payload = web.get_allocations()
		self.assertEqual(payload["pending_counts"], get_pending_counts(get_sheet_tab_rows()))
		self.assertEqual(web.get_pending_tab_counts(), payload["pending_counts"])
		unassigned = {row["time_and_action"]: row for row in payload["unassigned"]}
		self.assertEqual((unassigned[ppo_name]["lot"], unassigned[ppo_name]["ppo"]), (None, order))
		self.assertTrue(unassigned[ppo_name]["is_pending"])
		lot_row = next(row for row in payload["unassigned"] if row["lot"] == self.lot)
		self.assertTrue(lot_row["is_pending"])
		self.assertEqual(
			lot_row["pending_qty"],
			frappe.db.get_value("SD YRP Time and Action", {"against_id": self.lot}, "qty"),
		)
