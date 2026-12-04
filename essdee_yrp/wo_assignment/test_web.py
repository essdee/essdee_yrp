import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.merch_pd import web_workspace as merch_pd
from essdee_yrp.wo_assignment import web
from essdee_yrp.wo_assignment.grid import cell_fields
from essdee_yrp.wo_assignment.test_wo_assignment import (
	CLOTH,
	LOT,
	OTHER_LOT,
	PROCESS,
	SUPPLIER,
	make_user,
	open_cells,
	work_order_values,
)

OUTSIDER = "wo-assignment-outsider@example.com"


def lot_values(lot, cells):
	grid = web.get_lot_grid(lot, PROCESS)
	fabric = next(row for row in grid["fabrics"] if row["item"] == CLOTH)
	return {
		"lot": lot,
		"item": CLOTH,
		"production_detail": fabric["production_detail"],
		"rate": 1,
		"cells": [
			{**cell_fields(cell), "quantity": cell.get("quantity", cell["remaining"])} for cell in cells
		],
	}


def values(*lots):
	return {
		"process_name": PROCESS,
		"supplier": SUPPLIER,
		"assignment_date": frappe.utils.nowdate(),
		"lots": list(lots),
	}


class TestWorkOrderAssignmentWeb(IntegrationTestCase):
	"""/web workspace API of the Work Order Assignment."""

	def setUp(self):
		if not frappe.db.exists("SD YRP Lot", LOT):
			self.skipTest("Local migration data is unavailable")
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_save_then_edit_a_draft_then_submit(self):
		cells = open_cells(LOT, count=3)
		saved = web.save_assignment(values(lot_values(LOT, cells[:1])))
		record = saved["record"]
		self.assertEqual(
			(record["status"], record["docstatus"], len(saved["lots"][0]["cells"])), ("Draft", 0, 1)
		)
		edited = web.save_assignment(values(lot_values(LOT, cells)), record["name"], record["modified"])
		self.assertEqual(len(edited["lots"][0]["cells"]), 3)
		submitted = web.save_assignment(
			values(lot_values(LOT, cells)), record["name"], edited["record"]["modified"], submit=1
		)
		self.assertEqual(
			(submitted["record"]["status"], submitted["lots"][0]["line_status"]), ("Open", "Open")
		)
		self.assertEqual(submitted["record"]["total_quantity"], sum(cell["remaining"] for cell in cells))

	def test_a_stale_save_is_refused(self):
		saved = web.save_assignment(values(lot_values(LOT, open_cells(LOT, count=1))))
		with self.assertRaises(frappe.ValidationError):
			web.save_assignment(
				values(lot_values(LOT, open_cells(LOT, count=1))),
				saved["record"]["name"],
				"2000-01-01 00:00:00",
			)

	def test_tracker_lists_lines_and_filters_by_supplier_process_and_lot(self):
		saved = web.save_assignment(
			values(
				lot_values(LOT, open_cells(LOT, count=1)),
				lot_values(OTHER_LOT, open_cells(OTHER_LOT, count=1)),
			),
			submit=1,
		)
		name = saved["record"]["name"]
		row = next(row for row in web.get_tracker({"lot": OTHER_LOT})["rows"] if row["name"] == name)
		self.assertEqual(
			[(line["lot"], line["line_status"]) for line in row["lines"]],
			[(LOT, "Open"), (OTHER_LOT, "Open")],
		)
		self.assertNotIn(name, [row["name"] for row in web.get_tracker({"lot": OTHER_LOT[-4:]})["rows"]])
		self.assertNotIn(name, [row["name"] for row in web.get_tracker({"supplier": "MOTHER FABS"})["rows"]])
		self.assertNotIn(name, [row["name"] for row in web.get_tracker({"process_name": "Dyeing"})["rows"]])

	def test_workspace_actions_create_work_order_and_close(self):
		saved = web.save_assignment(
			values(
				lot_values(LOT, open_cells(LOT, count=1)),
				lot_values(OTHER_LOT, open_cells(OTHER_LOT, count=1)),
			),
			submit=1,
		)
		name = saved["record"]["name"]
		result = web.create_work_order(name, saved["lots"][0]["name"], work_order_values())
		self.assertEqual(result["lots"][0]["work_order_status"], "Draft")
		self.assertTrue(result["created"])
		self.assertTrue(result["can_close"])
		closed = web.close_lines(name, [result["lots"][1]["name"]], "Knit with next lot")
		self.assertEqual(closed["lots"][1]["close_reason"], "Knit with next lot")
		self.assertTrue(any("Knit with next lot" in entry["text"] for entry in closed["activity"]))

	def test_grid_needs_assignment_access(self):
		make_user(OUTSIDER, ["Stock User"])
		frappe.set_user(OUTSIDER)
		with self.assertRaises(frappe.PermissionError):
			web.get_lot_grid(LOT, PROCESS)

	def test_merch_pd_card_counts_pending_lines(self):
		before = merch_pd.get_capabilities()["sections"]["work_order_assignments"]["pending"]
		web.save_assignment(values(lot_values(LOT, open_cells(LOT, count=1))), submit=1)
		section = merch_pd.get_capabilities()["sections"]["work_order_assignments"]
		self.assertEqual((section["can_read"], section["pending"]), (True, before + 1))
