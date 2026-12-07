import frappe

from essdee_yrp.planning.dashboard.lot_metrics import get_sewing_processes
from essdee_yrp.time_and_action import sheet
from essdee_yrp.time_and_action.create import create_time_and_action
from essdee_yrp.time_and_action.lot_progress import (
	WAITING_FOR_CUTTING,
	WAITING_FOR_IRONING,
	LotProgress,
	is_pending_from,
)
from essdee_yrp.time_and_action.test_rules import DEPENDENCIES, STEPS, set_window
from essdee_yrp.time_and_action.testing import (
	TimeAndActionTestCase,
	add_cut_rows,
	add_cutting_plan,
	make_lot,
	make_master,
	use_company_holidays,
)

FLOW = ("Fabric receiving", "CUTTING", "SEWING", "IRONNING AND PACKING", "DISPATCH")


def steps(done=()):
	return {action: {"actual": "2026-11-09" if action in done else None} for action in FLOW}


def insert(doctype, **values):
	doc = frappe.get_doc({"doctype": doctype, **values})
	doc.name = f"TA-TEST-{frappe.generate_hash(length=10)}"
	doc.db_insert()
	return doc.name


class TestLotProgress(TimeAndActionTestCase):
	"""Waiting for Ironing, Waiting for Cutting and the Finishing Plan GRN / dispatched pieces of a Lot."""

	def setUp(self):
		self.lot = make_lot()
		add_cut_rows(self.lot, 100)

	def progress(self):
		return LotProgress([self.lot])

	def add_work_order(self, process_name, received=0, includes_packing=0):
		name = insert(
			"YRP Work Order",
			lot=self.lot,
			process_name=process_name,
			includes_packing=includes_packing,
			is_rework=0,
			docstatus=1,
		)
		insert(
			"YRP Work Order Calculated Item",
			parent=name,
			parenttype="YRP Work Order",
			parentfield="work_order_calculated_items",
			received_qty=received,
		)
		return name

	def add_sewing(self, received):
		processes = get_sewing_processes()
		if not processes:
			self.skipTest("No sewing process on this site")
		return self.add_work_order(processes[0], received=received)

	def test_waiting_for_ironing_needs_ninety_percent_of_cut_pieces_received_in_sewing(self):
		self.add_sewing(89)
		self.assertFalse(self.progress().is_waiting_for_ironing(self.lot))
		self.add_sewing(1)
		self.assertTrue(self.progress().is_waiting_for_ironing(self.lot))

	def test_a_delivery_challan_against_the_packing_work_order_ends_waiting_for_ironing(self):
		self.add_sewing(95)
		packing = self.add_work_order("Ironing and Packing", includes_packing=1)
		self.assertTrue(self.progress().is_waiting_for_ironing(self.lot))
		insert("YRP Delivery Challan", work_order=packing, docstatus=0)
		self.assertTrue(self.progress().is_waiting_for_ironing(self.lot))
		insert("YRP Delivery Challan", work_order=packing, docstatus=1)
		self.assertFalse(self.progress().is_waiting_for_ironing(self.lot))

	def test_waiting_for_cutting_needs_a_work_order_without_a_cutting_plan(self):
		self.assertFalse(self.progress().is_waiting_for_cutting(self.lot))
		self.add_work_order("Knitting")
		self.assertTrue(self.progress().is_waiting_for_cutting(self.lot))
		add_cutting_plan(self.lot, "Planned")
		self.assertTrue(self.progress().is_waiting_for_cutting(self.lot))

	def test_a_live_marker_ends_waiting_for_cutting(self):
		self.add_work_order("Cutting")
		plan = add_cutting_plan(self.lot, "Planned")
		insert("SD YRP Cutting Marker", cutting_plan=plan, lot=self.lot, docstatus=2)
		self.assertTrue(self.progress().is_waiting_for_cutting(self.lot))
		insert("SD YRP Cutting Marker", cutting_plan=plan, lot=self.lot, docstatus=0)
		self.assertFalse(self.progress().is_waiting_for_cutting(self.lot))

	def test_a_live_laysheet_ends_waiting_for_cutting(self):
		self.add_work_order("Cutting")
		plan = add_cutting_plan(self.lot, "Planned")
		insert("SD YRP Cutting LaySheet", cutting_plan=plan, lot=self.lot, status="Cancelled")
		self.assertTrue(self.progress().is_waiting_for_cutting(self.lot))
		insert("SD YRP Cutting LaySheet", cutting_plan=plan, lot=self.lot, status="Started")
		self.assertFalse(self.progress().is_waiting_for_cutting(self.lot))

	def test_waiting_for_cutting_ignores_a_cutting_plan_without_work_order(self):
		add_cutting_plan(self.lot, "Planned")
		self.assertFalse(self.progress().is_waiting_for_cutting(self.lot))

	def test_status_applies_only_until_its_action_or_a_later_one_is_dated(self):
		progress = self.progress()
		progress.is_waiting_for_ironing = lambda lot: True
		self.assertEqual(progress.get_status(self.lot, steps(FLOW[:3]), "In ironing"), WAITING_FOR_IRONING)
		self.assertEqual(
			progress.get_status(self.lot, steps(FLOW[:4]), "Ready for dispatch"), "Ready for dispatch"
		)
		self.assertEqual(progress.get_status(self.lot, steps(("DISPATCH",)), "Dispatched"), "Dispatched")
		progress.is_waiting_for_ironing = lambda lot: False
		progress.is_waiting_for_cutting = lambda lot: True
		self.assertEqual(progress.get_status(self.lot, steps(), "Fabric not received"), WAITING_FOR_CUTTING)
		self.assertEqual(progress.get_status(self.lot, steps(FLOW[:2]), "In sewing"), "In sewing")
		progress.is_waiting_for_cutting = lambda lot: False
		self.assertEqual(progress.get_status(self.lot, steps(), "Fabric not received"), "Fabric not received")

	def test_pending_from_needs_the_action_on_the_time_and_action(self):
		self.assertTrue(is_pending_from(steps(FLOW[:1]), "cutting"))
		self.assertFalse(is_pending_from({"SEWING": {"actual": None}}, "cutting"))

	def add_finishing_plan(self, packed_boxes, dispatches):
		doc = frappe.new_doc("SD YRP Finishing Plan")
		doc.update({"lot": self.lot, "pieces_per_box": 10})
		doc.append("finishing_plan_grn_details", {"quantity": packed_boxes})
		for posting_date, pieces, cancelled in dispatches:
			doc.append(
				"finishing_plan_dispatch_logs",
				{"posting_date": posting_date, "dispatch_pieces": pieces, "cancelled": cancelled},
			)
		doc.name = f"TA-TEST-FP-{frappe.generate_hash(length=8)}"
		doc.db_insert()
		doc.set_parent_in_children()
		for child in doc.get_all_children():
			child.db_insert()

	def test_finishing_plan_grn_and_dispatched_pieces(self):
		self.add_finishing_plan(12, [("2026-11-01", 30, 0), ("2026-11-02", 20, 0), ("2026-11-03", 50, 1)])
		progress = self.progress()
		self.assertEqual(progress.packed_pieces[self.lot], 120)
		self.assertEqual(progress.dispatched_pieces[self.lot], 50)
		self.assertEqual(LotProgress([make_lot()]).packed_pieces, {})

	def test_sheet_rows_carry_the_quantities_and_lot_status(self):
		use_company_holidays([], "2025-01-01", "2028-12-31")
		set_window(3650, 3650)
		master = make_master(STEPS, DEPENDENCIES)
		name = create_time_and_action("SD YRP Lot", self.lot, master.name, "2026-11-02")
		self.add_finishing_plan(12, [("2026-11-01", 30, 0)])
		rows = {row["name"]: row for row in sheet.get_time_and_action_sheet(masters=[master.name])["rows"]}
		self.assertEqual((rows[name]["finishing_grn_qty"], rows[name]["dispatched_qty"]), (120, 30))
		self.assertEqual(rows[name]["stage"], sheet.get_lot_stages([self.lot])[self.lot])
