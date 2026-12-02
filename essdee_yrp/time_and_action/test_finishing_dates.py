import frappe
from frappe.utils import getdate

from essdee_yrp.time_and_action.create import create_time_and_action
from essdee_yrp.time_and_action.finishing_dates import (
	DISPATCH_ACTION,
	apply_finishing_plan,
	get_threshold_date,
)
from essdee_yrp.time_and_action.test_rules import save_actuals, set_window
from essdee_yrp.time_and_action.testing import (
	TimeAndActionTestCase,
	make_lot,
	make_master,
	use_company_holidays,
)

TIME_AND_ACTION = "SD YRP Time and Action"
GROUP = "Ironing and Packing"
SEWING = "TA-TEST-SEW"
PACKING = "TA-TEST-PACK"
STEPS = [(SEWING, 1), (PACKING, 1), (DISPATCH_ACTION, 1)]
DEPENDENCIES = {PACKING: [SEWING], DISPATCH_ACTION: [PACKING]}


class TestFinishingActualDate(TimeAndActionTestCase):
	"""Ironing + Packing from the GRN behind Dispatched; Dispatch at 90 % of the packed pieces dispatched."""

	def setUp(self):
		self.work_order = frappe.db.get_value("YRP Work Order", {"process_name": GROUP}, "name")
		if not self.work_order:
			self.skipTest(f"No {GROUP} Work Order on this site")
		use_company_holidays([], "2025-01-01", "2028-12-31")
		set_window(3650, 3650)
		frappe.db.set_single_value("SD YRP MRP Settings", "ta_actual_date_percentage", 90)
		frappe.db.set_single_value("SD YRP MRP Settings", "partially_dispatched_percentage", 90)
		master = make_master(STEPS, DEPENDENCIES)
		frappe.db.set_value("SD YRP Action", PACKING, "process_name", GROUP)
		self.lot = make_lot()
		self.name = create_time_and_action("SD YRP Lot", self.lot, master.name, "2026-11-02")
		save_actuals(self.name, {SEWING: "2026-11-01"})

	def add_packing_grn(self, posting_date, **values):
		doc = frappe.get_doc(
			{
				"doctype": "YRP Goods Received Note",
				"against": "YRP Work Order",
				"against_id": self.work_order,
				"lot": self.lot,
				"posting_date": posting_date,
				"includes_packing": 1,
				"from_finishing": 1,
				"is_return": 0,
				"docstatus": 1,
				**values,
			}
		)
		doc.name = f"TA-TEST-GRN-{frappe.generate_hash(length=8)}"
		doc.db_insert()

	def plan(self, dispatches, packed_boxes=10):
		"""`dispatches`: [(posting_date, pieces) or (posting_date, pieces, cancelled)]; 10 pieces a box."""
		doc = frappe.new_doc("SD YRP Finishing Plan")
		doc.update({"lot": self.lot, "work_order": self.work_order, "pieces_per_box": 10})
		doc.append("finishing_plan_details", {"item_variant": "TA-TEST-M", "cutting_qty": 100})
		doc.append("finishing_plan_grn_details", {"item_variant": "TA-TEST-M", "quantity": packed_boxes})
		for index, (posting_date, pieces, *cancelled) in enumerate(dispatches, start=1):
			doc.append(
				"finishing_plan_dispatch_logs",
				{
					"idx": index,
					"posting_date": posting_date,
					"dispatch_pieces": pieces,
					"cancelled": cancelled[0] if cancelled else 0,
				},
			)
		return doc

	def apply(self, dispatches, packed_boxes=10):
		apply_finishing_plan(self.plan(dispatches, packed_boxes))
		return self.actual_dates()

	def actual_dates(self):
		doc = frappe.get_doc(TIME_AND_ACTION, self.name)
		return {row.action: row.actual_date and str(getdate(row.actual_date)) for row in doc.details}

	def test_packing_is_the_last_grn_before_the_dispatch_that_made_it_dispatched(self):
		self.add_packing_grn("2026-11-03")
		self.add_packing_grn("2026-11-05")
		self.add_packing_grn("2026-11-10")
		dates = self.apply([("2026-11-06", 50), ("2026-11-08", 45)])
		self.assertEqual(dates[PACKING], "2026-11-05")
		self.assertEqual(dates[DISPATCH_ACTION], "2026-11-08")

	def test_not_dispatched_yet_dates_nothing(self):
		self.add_packing_grn("2026-11-03")
		dates = self.apply([("2026-11-06", 85)])
		self.assertIsNone(dates[PACKING])
		self.assertIsNone(dates[DISPATCH_ACTION])

	def test_dispatch_is_dated_when_ninety_percent_of_packed_pieces_is_dispatched(self):
		self.add_packing_grn("2026-11-03")
		dates = self.apply([("2026-11-06", 80), ("2026-11-07", 9), ("2026-11-09", 1)], packed_boxes=10)
		self.assertEqual(dates[DISPATCH_ACTION], "2026-11-09")
		dates = self.apply([("2026-11-06", 80), ("2026-11-07", 9), ("2026-11-09", 1)], packed_boxes=9)
		self.assertEqual(dates[DISPATCH_ACTION], "2026-11-07")

	def test_cancel_moves_to_the_next_qualifying_dispatch_then_clears(self):
		self.add_packing_grn("2026-11-03")
		self.apply([("2026-11-06", 92), ("2026-11-09", 5)])
		self.assertEqual(self.actual_dates()[DISPATCH_ACTION], "2026-11-06")
		dates = self.apply([("2026-11-06", 92, 1), ("2026-11-07", 88), ("2026-11-09", 5)])
		self.assertEqual(dates[PACKING], "2026-11-03")
		self.assertEqual(dates[DISPATCH_ACTION], "2026-11-09")
		dates = self.apply([("2026-11-06", 92, 1), ("2026-11-07", 88), ("2026-11-09", 5, 1)])
		self.assertIsNone(dates[PACKING])
		self.assertIsNone(dates[DISPATCH_ACTION])

	def test_manual_dispatch_date_is_untouched(self):
		self.add_packing_grn("2026-11-03")
		save_actuals(self.name, {PACKING: "2026-11-04", DISPATCH_ACTION: "2026-11-20"})
		dates = self.apply([("2026-11-06", 95)])
		self.assertEqual(dates[PACKING], "2026-11-04")
		self.assertEqual(dates[DISPATCH_ACTION], "2026-11-20")

	def test_feature_off_dates_nothing(self):
		frappe.db.set_single_value("SD YRP MRP Settings", "ta_actual_date_percentage", None)
		self.add_packing_grn("2026-11-03")
		self.assertIsNone(self.apply([("2026-11-06", 95)])[DISPATCH_ACTION])


class TestThresholdDate(TimeAndActionTestCase):
	def test_first_dispatch_reaching_the_percentage(self):
		dispatches = [(getdate("2026-11-01"), 50), (getdate("2026-11-02"), 40), (getdate("2026-11-03"), 10)]
		self.assertEqual(get_threshold_date(dispatches, 100, 90), getdate("2026-11-02"))
		self.assertEqual(get_threshold_date(dispatches, 100, 91), getdate("2026-11-03"))
		self.assertIsNone(get_threshold_date(dispatches, 200, 90))

	def test_no_base_quantity_is_never_met(self):
		self.assertIsNone(get_threshold_date([(getdate("2026-11-01"), 10)], 0, 90))
