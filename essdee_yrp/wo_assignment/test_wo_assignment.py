from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, flt, nowdate

from essdee_yrp.api.work_order import get_fabric_calculate_context
from essdee_yrp.bulk_work_order import new_work_order
from essdee_yrp.essdee_yrp.doctype.sd_yrp_bulk_work_order.test_sd_yrp_bulk_work_order import (
	SOURCE_LOCATION,
)
from essdee_yrp.wo_assignment import grid, work_orders

DOCTYPE = "SD YRP Work Order Assignment"
PROCESS = "Knitting"
SUPPLIER = "Pugal Fabrics"
CLOTH = "30's OE Cloth"
LOT = "GY1026-34"
OTHER_LOT = "GY1026-33"
PART_KNITTED = "36's GL Dyed Cloth"
GARMENT_LOT = "F0826-37"
GARMENT_PROCESS = "Stitching"
CLERK = "wo-assignment-clerk@example.com"


def fabric(lot, item=CLOTH, process=PROCESS, assignment=None):
	return next(row for row in grid.get_lot_grid(lot, process, assignment)["fabrics"] if row["item"] == item)


def open_cells(lot, item=CLOTH, count=2):
	return [cell for cell in fabric(lot, item)["cells"] if cell["remaining"] > 0 and not cell["taken"]][
		:count
	]


def make_assignment(lots, supplier=SUPPLIER, submit=True, rates=None):
	"""`lots` = {lot: {item: [cells]}}; a cell's "quantity" defaults to its remaining; `rates` = {lot: rate}, default 1."""
	doc = frappe.new_doc(DOCTYPE)
	doc.update({"process_name": PROCESS, "supplier": supplier})
	for lot, items in lots.items():
		for item, cells in items.items():
			production_detail = fabric(lot, item)["production_detail"]
			doc.append(
				"lots",
				{
					"lot": lot,
					"item": item,
					"production_detail": production_detail,
					"rate": (rates or {}).get(lot, 1),
				},
			)
			for cell in cells:
				doc.append(
					"items",
					{
						"lot": lot,
						"item": item,
						"production_detail": production_detail,
						**grid.cell_fields(cell),
						"quantity": cell.get("quantity", cell["remaining"]),
					},
				)
	doc.insert()
	if submit:
		doc.submit()
	return doc


def work_order_values():
	return {
		"wo_date": nowdate(),
		"source_location": SOURCE_LOCATION,
		"planned_start_date": nowdate(),
		"planned_end_date": add_days(nowdate(), 7),
		"expected_delivery_date": add_days(nowdate(), 7),
	}


class TestWorkOrderAssignment(IntegrationTestCase):
	"""Assign lot colour × dia cells to a supplier and follow them to Work Orders."""

	def setUp(self):
		if any(not frappe.db.exists("SD YRP Lot", lot) for lot in (LOT, OTHER_LOT)):
			self.skipTest("Local migration data is unavailable")
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_knitting_cells_are_the_calculate_popup_balance(self):
		cloth = fabric(LOT)
		option = {"lot": LOT, "item": CLOTH, "production_detail": cloth["production_detail"]}
		context = get_fabric_calculate_context(
			new_work_order(frappe._dict(process_name=PROCESS), frappe._dict(option))
		)
		balances = {row["reference_item_variant"]: row["balance"] for row in context["rows"][0]["qty_rows"]}
		cells = {cell["reference_item_variant"]: cell for cell in cloth["cells"]}
		self.assertEqual({key: cell["remaining"] for key, cell in cells.items()}, balances)
		self.assertEqual((cloth["row_label"], cloth["col_label"], cloth["uom"]), ("Colour", "Dia", "Kg"))
		self.assertEqual(cloth["cols"], sorted(cloth["cols"], key=lambda dia: flt(dia.split()[0])))

	def test_fully_ordered_cells_show_as_taken_by_work_order(self):
		cells = fabric(LOT, PART_KNITTED)["cells"]
		done = [cell for cell in cells if cell["program"] and not cell["remaining"]]
		self.assertTrue(done)
		self.assertEqual({cell["taken_kind"] for cell in done}, {"WO"})
		self.assertTrue(
			any(0 < cell["remaining"] < cell["program"] for cell in cells),
			"part-knitted cell keeps its balance",
		)

	def test_submit_stores_each_cells_remaining_quantity(self):
		cells = open_cells(LOT)
		doc = make_assignment({LOT: {CLOTH: cells}})
		self.assertEqual([row.quantity for row in doc.items], [cell["remaining"] for cell in cells])
		self.assertEqual(doc.lots[0].quantity, sum(cell["remaining"] for cell in cells))
		self.assertEqual((doc.total_quantity, doc.uom, doc.calc_kind), (doc.lots[0].quantity, "Kg", "Fabric"))
		self.assertEqual((doc.status, doc.lots[0].line_status), ("Open", "Open"))
		self.assertEqual(doc.items[0].lot_row, doc.lots[0].name)

	def test_a_cell_held_by_another_assignment_cannot_be_assigned_until_closed_by_hand(self):
		cells = open_cells(LOT, count=1)
		first = make_assignment({LOT: {CLOTH: cells}})
		taken = next(cell for cell in fabric(LOT)["cells"] if cell["key"] == cells[0]["key"])
		self.assertEqual((taken["taken_kind"], taken["taken_by"]), ("Assigned", first.name))
		with self.assertRaises(frappe.ValidationError):
			make_assignment({LOT: {CLOTH: cells}}, supplier="SPRINT TEXTILE MILLS PVT LTD.,")
		work_orders.close_lines(first.name, [first.lots[0].name], "Knit with next lot")
		self.assertFalse(
			next(cell for cell in fabric(LOT)["cells"] if cell["key"] == cells[0]["key"])["taken"]
		)
		self.assertEqual(frappe.db.get_value(DOCTYPE, first.name, "status"), "Closed")

	def test_own_draft_cells_are_not_taken_and_zero_balance_cells_are_rejected(self):
		cells = open_cells(LOT, count=1)
		doc = make_assignment({LOT: {CLOTH: cells}}, submit=False)
		own = fabric(LOT, assignment=doc.name)["cells"]
		self.assertFalse(next(cell for cell in own if cell["key"] == cells[0]["key"])["taken"])
		done = next(
			cell for cell in fabric(LOT, PART_KNITTED)["cells"] if cell["program"] and not cell["remaining"]
		)
		with self.assertRaises(frappe.ValidationError):
			make_assignment({LOT: {PART_KNITTED: [done]}})

	def test_a_lot_line_without_a_rate_is_rejected(self):
		with self.assertRaisesRegex(frappe.ValidationError, f"Lot {LOT} \\({CLOTH}\\): enter a Rate"):
			make_assignment({LOT: {CLOTH: open_cells(LOT, count=1)}}, rates={LOT: 0})

	def test_a_lot_row_without_cells_is_rejected(self):
		doc = frappe.new_doc(DOCTYPE)
		doc.update({"process_name": PROCESS, "supplier": SUPPLIER})
		doc.append("lots", {"lot": LOT, "item": CLOTH, "production_detail": fabric(LOT)["production_detail"]})
		with self.assertRaises(frappe.ValidationError):
			doc.insert()

	def test_create_work_order_prefills_a_calculated_draft(self):
		cells = open_cells(LOT)
		doc = make_assignment({LOT: {CLOTH: cells}})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		work_order = frappe.get_doc("YRP Work Order", name)
		self.assertEqual(
			(work_order.docstatus, work_order.supplier, work_order.lot, work_order.item),
			(0, SUPPLIER, LOT, CLOTH),
		)
		self.assertEqual(
			(work_order.sd_yrp_wo_assignment, work_order.sd_yrp_wo_assignment_lot),
			(doc.name, doc.lots[0].name),
		)
		received = sum(flt(row.qty) for row in work_order.receivables)
		self.assertAlmostEqual(received, sum(cell["remaining"] for cell in cells), places=2)
		self.assertTrue(work_order.deliverables, "yarn deliverables from the IPD")
		doc.reload()
		self.assertEqual(
			(doc.lots[0].line_status, doc.lots[0].work_order, doc.status), ("WO Created", name, "WO Created")
		)

	def test_work_order_submit_closes_and_cancel_reopens_the_line(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		work_order = frappe.get_doc("YRP Work Order", name)
		work_order.submit()
		doc.reload()
		self.assertEqual((doc.lots[0].line_status, doc.status), ("Closed", "Closed"))
		work_order.reload()
		work_order.cancel()
		doc.reload()
		self.assertEqual(
			(doc.lots[0].line_status, doc.lots[0].work_order, doc.status), ("Open", None, "Open")
		)

	def test_deleting_a_draft_work_order_reopens_the_line(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		frappe.delete_doc("YRP Work Order", name)
		doc.reload()
		self.assertEqual((doc.lots[0].line_status, doc.lots[0].work_order), ("Open", None))

	def test_bulk_work_order_covers_every_open_line_and_its_submit_closes_them(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}, OTHER_LOT: {CLOTH: open_cells(OTHER_LOT)}})
		name = work_orders.create_bulk_work_order(
			doc.name, {**work_order_values(), "submit_delivery_challans": 0}
		)
		bulk = frappe.get_doc("SD YRP Bulk Work Order", name)
		self.assertEqual([(row.lot, row.item) for row in bulk.lots], [(LOT, CLOTH), (OTHER_LOT, CLOTH)])
		self.assertTrue(all(row.calc_input for row in bulk.lots))
		doc.reload()
		self.assertEqual({row.line_status for row in doc.lots}, {"WO Created"})
		bulk.save()
		bulk.submit()
		doc.reload()
		self.assertEqual({row.line_status for row in doc.lots}, {"Closed"})
		bulk.reload()
		self.assertEqual({row.work_order for row in doc.lots}, {row.work_order for row in bulk.lots})
		bulk.cancel()
		doc.reload()
		self.assertEqual({row.line_status for row in doc.lots}, {"Open"})

	def test_removing_a_lot_from_a_draft_bulk_or_deleting_it_reopens_lines(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}, OTHER_LOT: {CLOTH: open_cells(OTHER_LOT)}})
		bulk = frappe.get_doc(
			"SD YRP Bulk Work Order", work_orders.create_bulk_work_order(doc.name, work_order_values())
		)
		bulk.lots = bulk.lots[:1]
		bulk.save()
		doc.reload()
		self.assertEqual([row.line_status for row in doc.lots], ["WO Created", "Open"])
		frappe.delete_doc("SD YRP Bulk Work Order", bulk.name)
		doc.reload()
		self.assertEqual([row.line_status for row in doc.lots], ["Open", "Open"])

	def test_cancel_is_allowed_only_while_every_line_is_open(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}})
		work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		doc.reload()
		with self.assertRaises(frappe.ValidationError):
			doc.cancel()

	def test_manual_close_needs_the_merchandising_manager_role_and_a_reason(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}})
		with self.assertRaises(frappe.ValidationError):
			work_orders.close_lines(doc.name, [doc.lots[0].name], " ")
		make_user(CLERK, ["Merchandiser"])
		frappe.set_user(CLERK)
		with self.assertRaises(frappe.PermissionError):
			work_orders.close_lines(doc.name, [doc.lots[0].name], "Done")
		frappe.set_user("Administrator")
		work_orders.close_lines(doc.name, [doc.lots[0].name], "Done")
		doc.reload()
		line = doc.lots[0]
		self.assertEqual(
			(line.line_status, line.close_reason, line.closed_by), ("Closed", "Done", "Administrator")
		)

	def test_garment_process_cells_are_lot_order_pieces_by_colour_and_size(self):
		if not frappe.db.exists("SD YRP Lot", GARMENT_LOT):
			self.skipTest("Garment lot unavailable")
		lot_grid = grid.get_lot_grid(GARMENT_LOT, GARMENT_PROCESS)
		garment = lot_grid["fabrics"][0]
		self.assertEqual((garment["col_label"], garment["uom"]), ("Size", "Pcs"))
		lot = frappe.get_doc("SD YRP Lot", GARMENT_LOT)
		variants = {row.item_variant for row in lot.lot_order_details}
		self.assertEqual({cell["item_variant"] for cell in garment["cells"]}, variants)

	def test_a_work_order_for_another_supplier_reopens_instead_of_closing(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		work_order = frappe.get_doc("YRP Work Order", name)
		work_order.supplier = "SPRINT TEXTILE MILLS PVT LTD.,"
		work_orders.on_work_order_submit(work_order)
		doc.reload()
		self.assertEqual((doc.lots[0].line_status, doc.lots[0].work_order), ("Open", None))

	def test_an_unlinked_amendment_does_not_close_an_open_line(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}})
		amended = frappe._dict(
			name="YRP-WO-AMENDED",
			lot=LOT,
			process_name=PROCESS,
			supplier=SUPPLIER,
			sd_yrp_wo_assignment_lot=doc.lots[0].name,
		)
		work_orders.on_work_order_submit(amended)
		doc.reload()
		self.assertEqual(doc.lots[0].line_status, "Open")

	def test_a_manager_can_release_a_line_closed_by_its_work_order(self):
		cells = open_cells(LOT, count=1)
		doc = make_assignment({LOT: {CLOTH: cells}})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		frappe.get_doc("YRP Work Order", name).submit()
		work_orders.close_lines(doc.name, [doc.lots[0].name], "Knit the rest elsewhere")
		doc.reload()
		self.assertEqual(
			(doc.lots[0].close_reason, doc.lots[0].work_order), ("Knit the rest elsewhere", name)
		)
		self.assertNotEqual(
			next(c for c in fabric(LOT)["cells"] if c["key"] == cells[0]["key"])["taken_by"], doc.name
		)

	def test_read_only_users_cannot_create_work_orders(self):
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT)}})
		make_user("wo-assignment-reader@example.com", ["Purchase User"])
		frappe.set_user("wo-assignment-reader@example.com")
		with patch.object(work_orders.frappe, "has_permission", return_value=True):
			with self.assertRaises(frappe.PermissionError):
				work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())


def make_user(email, roles):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": "WO Assignment", "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	user = frappe.get_doc("User", email)
	user.add_roles(*roles)
