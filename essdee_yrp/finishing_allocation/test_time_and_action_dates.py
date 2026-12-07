import frappe
from frappe.utils import getdate

from essdee_yrp.finishing_allocation import web
from essdee_yrp.finishing_allocation.test_allocation import UNITS, make_allocation, planned_lot
from essdee_yrp.time_and_action.create import create_time_and_action
from essdee_yrp.time_and_action.test_rules import set_window
from essdee_yrp.time_and_action.testing import TimeAndActionTestCase, make_master, use_company_holidays

PACK = "FA-TEST-PACK"
STEPS = [("FA-TEST-SEW", 2), (PACK, 2), ("DISPATCH", 1)]


def get_dates(time_and_action) -> dict:
	doc = frappe.get_doc("SD YRP Time and Action", time_and_action)
	return {row.action: str(row.rescheduled_date) for row in doc.details}


class TestFinishingAllocationTimeAndActionDates(TimeAndActionTestCase):
	"""The allocation End is the T&A packing date; the T&A Dispatch date is the allocation Rev Dispatch."""

	def setUp(self):
		use_company_holidays([])
		set_window(3650, 3650)
		master = make_master(STEPS, {})
		process = frappe.db.get_value("YRP Process", {"includes_packing": 1}, "name")
		frappe.db.set_value("SD YRP Action", PACK, "process_name", process)
		self.lot, self.other = planned_lot(24000), planned_lot(1200)
		self.time_and_action = create_time_and_action("SD YRP Lot", self.lot, master.name, "2026-11-02")

	def allocation(self):
		return make_allocation(
			UNITS[0], "2026-12-01", [{"lot": self.lot, "target": 12000}, {"lot": self.other, "target": 12000}]
		)

	def test_time_and_action_follows_the_allocation_end(self):
		self.assertEqual(get_dates(self.time_and_action)[PACK], "2026-11-06")
		doc = self.allocation()
		self.assertEqual(
			get_dates(self.time_and_action),
			{"FA-TEST-SEW": "2026-11-04", PACK: "2026-12-03", "DISPATCH": "2026-12-04"},
		)
		view = web.get_allocation(doc.name)["rows"]
		self.assertEqual(
			[(str(row["end_date"]), str(row["revised_dispatch_date"])) for row in view],
			[("2026-12-03", "2026-12-04"), ("2026-12-04", "None")],
		)
		self.assertEqual(
			str(frappe.get_doc(doc.doctype, doc.name).rows[0].revised_dispatch_date), "2026-12-04"
		)

	def test_start_change_moves_the_time_and_action_without_touching_modified(self):
		doc = self.allocation()
		modified = frappe.db.get_value("SD YRP Time and Action", self.time_and_action, "modified")
		result = web.save_allocation(doc.name, str(doc.modified), start_date="2026-12-07")
		self.assertEqual(get_dates(self.time_and_action)[PACK], "2026-12-09")
		self.assertEqual(str(result["rows"][0]["revised_dispatch_date"]), "2026-12-10")
		self.assertEqual(
			frappe.db.get_value("SD YRP Time and Action", self.time_and_action, "modified"), modified
		)

	def test_time_and_action_save_keeps_the_allocation_end(self):
		self.allocation()
		frappe.get_doc("SD YRP Time and Action", self.time_and_action).save()
		self.assertEqual(get_dates(self.time_and_action)[PACK], "2026-12-03")

	def test_freeze_copies_the_time_and_action_dispatch_and_slip_follows(self):
		doc = self.allocation()
		frozen = web.freeze_dispatch_dates(doc.name, str(doc.modified))
		self.assertEqual(
			[row["frozen_dispatch_date"] for row in frozen["rows"]], [getdate("2026-12-04"), None]
		)
		result = web.save_allocation(doc.name, frozen["modified"], start_date="2026-12-03")
		self.assertEqual(result["rows"][0]["slip"], 2)

	def test_deleting_the_allocation_gives_the_time_and_action_its_lead_time_dates(self):
		self.allocation().delete()
		self.assertEqual(get_dates(self.time_and_action)[PACK], "2026-11-06")
