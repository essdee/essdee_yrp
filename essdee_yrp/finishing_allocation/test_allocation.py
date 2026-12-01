import frappe
from frappe.utils import getdate

from essdee_yrp.finishing_allocation import web
from essdee_yrp.finishing_allocation.sources import DONE_STATUSES, is_done_status
from essdee_yrp.time_and_action.testing import TimeAndActionTestCase, make_lot, use_company_holidays

UNITS = ("FA-TEST-UNIT-A", "FA-TEST-UNIT-B")


def make_unit(name):
	if not frappe.db.exists("Supplier", name):
		doc = frappe.get_doc({"doctype": "Supplier", "supplier_name": name, "is_company_location": 1})
		doc.flags.ignore_mandatory = True
		doc.insert(set_name=name)
	return name


def planned_lot(quantity):
	lot = make_lot()
	frappe.db.set_value("SD YRP Lot", lot, "total_planned_qty", quantity)
	return lot


def make_allocation(unit, start_date, rows):
	doc = frappe.get_doc(
		{
			"doctype": "SD YRP Finishing Allocation",
			"unit": make_unit(unit),
			"start_date": start_date,
			"rows": rows,
		}
	)
	return doc.insert()


def row_dates(doc):
	return [(str(row.start_date), str(row.end_date), str(row.revised_dispatch_date)) for row in doc.rows]


def payload_rows(doc):
	return [row.as_dict() for row in doc.rows]


class TestFinishingAllocation(TimeAndActionTestCase):
	def setUp(self):
		use_company_holidays([])
		self.big, self.small, self.other = planned_lot(24000), planned_lot(1200), planned_lot(6000)

	def allocation(self):
		return make_allocation(
			UNITS[0], "2026-12-01", [{"lot": self.big, "target": 12000}, {"lot": self.small, "target": 12000}]
		)

	def test_save_computes_every_date_from_the_first_start_date(self):
		doc = self.allocation()
		self.assertEqual(doc.rows[0].planned_qty, 24000)
		self.assertEqual(doc.rows[0].duration, 2)
		self.assertEqual(
			row_dates(doc),
			[("2026-12-01", "2026-12-03", "2026-12-04"), ("2026-12-04", "2026-12-04", "2026-12-05")],
		)

	def test_target_change_moves_downstream_rows(self):
		doc = self.allocation()
		rows = payload_rows(doc)
		rows[0]["target"] = 6000
		result = web.save_allocation(doc.name, str(doc.modified), rows=frappe.as_json(rows))
		self.assertEqual(
			[row["start_date"] for row in result["rows"]], [getdate("2026-12-01"), getdate("2026-12-06")]
		)

	def test_first_start_date_shifts_every_row(self):
		doc = self.allocation()
		result = web.save_allocation(
			doc.name, str(doc.modified), start_date="2026-12-07", rows=frappe.as_json(payload_rows(doc))
		)
		self.assertEqual([str(row["start_date"]) for row in result["rows"]], ["2026-12-07", "2026-12-10"])

	def test_reorder_recomputes(self):
		doc = self.allocation()
		result = web.save_allocation(
			doc.name, str(doc.modified), rows=frappe.as_json(list(reversed(payload_rows(doc))))
		)
		self.assertEqual([row["lot"] for row in result["rows"]], [self.small, self.big])
		self.assertEqual([str(row["end_date"]) for row in result["rows"]], ["2026-12-01", "2026-12-03"])

	def test_stale_save_is_refused(self):
		doc = self.allocation()
		with self.assertRaises(frappe.TimestampMismatchError):
			web.save_allocation(doc.name, "2020-01-01 00:00:00", rows=frappe.as_json(payload_rows(doc)))

	def test_move_row_between_units_recomputes_both(self):
		source = self.allocation()
		target = make_allocation(UNITS[1], "2026-12-10", [{"lot": self.other, "target": 6000}])
		result = web.move_row(
			source.name, source.rows[0].name, target.name, 0, str(source.modified), str(target.modified)
		)
		source_rows, target_rows = result["source"]["rows"], result["target"]["rows"]
		self.assertEqual([row["lot"] for row in source_rows], [self.small])
		self.assertEqual(str(source_rows[0]["start_date"]), "2026-12-01")
		self.assertEqual([row["lot"] for row in target_rows], [self.big, self.other])
		self.assertEqual(str(target_rows[1]["start_date"]), "2026-12-13")

	def test_done_status_starts_at_partially_dispatched(self):
		self.assertTrue(is_done_status("Partially Dispatched"))
		self.assertTrue(is_done_status("OCR Completed"))
		self.assertFalse(is_done_status("Ready to Pack"))
		self.assertFalse(is_done_status(None))
		self.assertIn("P&L Submitted", DONE_STATUSES)

	def test_split_rows_need_a_quantity(self):
		with self.assertRaisesRegex(frappe.ValidationError, "Split Quantity"):
			make_allocation(
				UNITS[0],
				"2026-12-01",
				[{"lot": self.big, "target": 12000}, {"lot": self.big, "target": 12000}],
			)

	def test_split_rows_take_their_quantity_and_the_rest(self):
		doc = make_allocation(
			UNITS[0],
			"2026-12-01",
			[{"lot": self.big, "target": 12000}, {"lot": self.big, "quantity": 6000, "target": 12000}],
		)
		self.assertEqual([row.planned_qty for row in doc.rows], [18000, 6000])

	def test_split_over_planned_warns(self):
		doc = make_allocation(
			UNITS[0],
			"2026-12-01",
			[
				{"lot": self.small, "quantity": 1000, "target": 12000},
				{"lot": self.small, "quantity": 1000, "target": 12000},
			],
		)
		result = web.get_allocation(doc.name)
		self.assertTrue(all(row["split_excess"] for row in result["rows"]))

	def test_freeze_copies_revised_dispatch_and_slip_follows(self):
		doc = self.allocation()
		frozen = web.freeze_dispatch_dates(doc.name, str(doc.modified))
		self.assertEqual(
			[row["frozen_dispatch_date"] for row in frozen["rows"]],
			[getdate("2026-12-04"), getdate("2026-12-05")],
		)
		self.assertEqual([row["slip"] for row in frozen["rows"]], [0, 0])
		rows = payload_rows(frappe.get_doc("SD YRP Finishing Allocation", doc.name))
		rows[0]["target"] = 6000
		result = web.save_allocation(doc.name, frozen["modified"], rows=frappe.as_json(rows))
		self.assertEqual([row["slip"] for row in result["rows"]], [2, 2])

	def test_add_lots_appends_at_the_bottom(self):
		doc = self.allocation()
		result = web.add_lots(
			doc.name, str(doc.modified), frappe.as_json([{"lot": self.other, "target": 6000}])
		)
		self.assertEqual(result["rows"][-1]["lot"], self.other)
		self.assertEqual(str(result["rows"][-1]["start_date"]), "2026-12-04")

	def test_done_row_keeps_its_dates_and_frees_the_unit(self):
		allocated = frappe.get_all("SD YRP Finishing Allocation Row", pluck="lot") or [""]
		plan = frappe.get_all(
			"SD YRP Finishing Plan",
			filters={"fp_status": "Ready to Pack", "lot": ["not in", allocated]},
			fields=["name", "lot"],
			limit=1,
		)[0]
		doc = make_allocation(
			UNITS[0],
			"2026-12-01",
			[{"lot": plan.lot, "target": 1000000}, {"lot": self.small, "target": 12000}],
		)
		kept = row_dates(doc)[0]
		frappe.db.set_value("SD YRP Finishing Plan", plan.name, "fp_status", "Partially Dispatched")
		result = web.save_allocation(
			doc.name, str(doc.modified), start_date="2026-12-07", rows=frappe.as_json(payload_rows(doc))
		)
		self.assertTrue(result["rows"][0]["is_done"])
		self.assertEqual(result["rows"][0]["status"], "Done")
		self.assertEqual(
			tuple(
				str(result["rows"][0][field]) for field in ("start_date", "end_date", "revised_dispatch_date")
			),
			kept,
		)
		self.assertEqual(str(result["rows"][1]["start_date"]), "2026-12-07")

	def test_unit_holiday_list_overrides_the_company_list(self):
		holidays = use_company_holidays(["2026-12-02"])
		use_company_holidays([])
		doc = self.allocation()
		doc.holiday_list = holidays
		doc.save()
		self.assertEqual(row_dates(doc)[0], ("2026-12-01", "2026-12-04", "2026-12-05"))

	def test_lot_without_planned_qty_falls_back_to_order_qty(self):
		lot = planned_lot(0)
		frappe.db.set_value("SD YRP Lot", lot, "total_order_quantity", 5000)
		doc = make_allocation(UNITS[0], "2026-12-01", [{"lot": lot, "target": 10000}])
		self.assertEqual(doc.rows[0].planned_qty, 5000)
		self.assertEqual(doc.rows[0].duration, 0.5)

	def test_new_unit_needs_no_start_date_and_rows_stay_blank_until_it_is_typed(self):
		created = web.create_allocation(make_unit(UNITS[1]))
		self.assertIsNone(created["start_date"])
		result = web.add_lots(
			created["name"],
			created["modified"],
			frappe.as_json([{"lot": self.big, "target": 12000}, {"lot": self.small, "target": 12000}]),
		)
		self.assertEqual([row["start_date"] for row in result["rows"]], [None, None])
		self.assertEqual([row["is_completed"] for row in result["rows"]], [False, False])
		result = web.save_allocation(created["name"], result["modified"], start_date="2026-12-01")
		self.assertEqual([str(row["start_date"]) for row in result["rows"]], ["2026-12-01", "2026-12-04"])
