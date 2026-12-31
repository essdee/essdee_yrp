import frappe
from frappe.model.workflow import apply_workflow
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, flt, nowdate

from essdee_yrp.wo_assignment import process_cost, web, work_orders
from essdee_yrp.wo_assignment.test_wo_assignment import (
	CLOTH,
	LOT,
	OTHER_LOT,
	PROCESS,
	SUPPLIER,
	fabric,
	make_assignment,
	open_cells,
	work_order_values,
)

PROCESS_COST = "YRP Process Cost"


def cell_in(lot, key, assignment=None):
	return next(cell for cell in fabric(lot, assignment=assignment)["cells"] if cell["key"] == key)


def lot_process_cost(lot, rate, from_date=None, approve=True):
	"""Flat Knitting cost for SUPPLIER and CLOTH; `lot=None` makes the lot-less (generic) cost."""
	doc = frappe.get_doc(
		{
			"doctype": PROCESS_COST,
			"lot": lot,
			"process_name": PROCESS,
			"item": CLOTH,
			"supplier": SUPPLIER,
			"from_date": from_date or add_days(nowdate(), -1),
			"tax_slab": frappe.db.get_value("YRP Tax Slab", {"enabled": 1}, "name"),
			"process_cost_values": [{"min_order_qty": 0, "price": rate}],
		}
	).insert()
	if approve:
		apply_workflow(frappe.get_doc(PROCESS_COST, doc.name), "Submit")
		apply_workflow(frappe.get_doc(PROCESS_COST, doc.name), "Approve")
	return doc.name


def fetched_cost(lot):
	"""The Process Cost the Work Order's own lookup returns for this lot."""
	header = frappe._dict(process_name=PROCESS, supplier=SUPPLIER, wo_date=nowdate())
	return process_cost.get_line_work_order(header, lot, CLOTH).get_receivable_process_cost()


def price(name):
	return flt(frappe.db.get_value("YRP Process Cost Value", {"parent": name}, "price"))


class TestAssignedQuantityAndRate(IntegrationTestCase):
	"""Typed cell quantities, partial holds, and the line rate that becomes a lot Process Cost."""

	def setUp(self):
		if any(not frappe.db.exists("SD YRP Lot", lot) for lot in (LOT, OTHER_LOT)):
			self.skipTest("Local migration data is unavailable")
		if not frappe.db.get_value("YRP Process", PROCESS, "sd_yrp_lot_not_mandatory_for_process_cost"):
			self.skipTest("Knitting does not allow a lot-less Process Cost here")
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_a_typed_quantity_is_kept_and_the_rest_stays_assignable(self):
		cell = open_cells(LOT, count=1)[0]
		part = flt(cell["remaining"] / 2, 3)
		first = make_assignment({LOT: {CLOTH: [{**cell, "quantity": part}]}})
		self.assertEqual((first.items[0].quantity, first.lots[0].quantity), (part, part))
		left = cell_in(LOT, cell["key"])
		self.assertEqual((left["remaining"], left["taken"]), (flt(cell["remaining"] - part, 3), False))
		make_assignment({LOT: {CLOTH: [left]}}, supplier="SPRINT TEXTILE MILLS PVT LTD.,")
		self.assertTrue(cell_in(LOT, cell["key"])["taken"])

	def test_a_quantity_above_the_remaining_is_not_capped(self):
		cell = open_cells(LOT, count=1)[0]
		doc = make_assignment({LOT: {CLOTH: [{**cell, "quantity": cell["remaining"] + 5}]}})
		self.assertEqual(doc.items[0].quantity, flt(cell["remaining"] + 5, 3))

	def test_the_work_order_is_calculated_from_the_typed_quantity(self):
		cell = open_cells(LOT, count=1)[0]
		doc = make_assignment({LOT: {CLOTH: [{**cell, "quantity": 3}]}})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		received = sum(flt(row.qty) for row in frappe.get_doc("YRP Work Order", name).receivables)
		self.assertAlmostEqual(received, 3, places=2)

	def test_the_lot_grid_prefills_the_rate_the_work_order_would_fetch(self):
		generic = lot_process_cost(None, 4)
		cloth = next(
			row
			for row in web.get_lot_grid(LOT, PROCESS, supplier=SUPPLIER, assignment_date=nowdate())["fabrics"]
			if row["item"] == CLOTH
		)
		self.assertEqual((cloth["rate"], cloth["process_cost"], cloth["priced_by"]), (4, generic, None))

	def test_an_unchanged_rate_creates_no_process_cost(self):
		generic = lot_process_cost(None, 4)
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT, count=1)}}, rates={LOT: 4})
		before = frappe.db.count(PROCESS_COST)
		work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		doc.reload()
		self.assertEqual((frappe.db.count(PROCESS_COST), doc.lots[0].process_cost), (before, generic))

	def test_an_edited_rate_creates_an_approved_lot_cost_the_work_order_fetches(self):
		generic = lot_process_cost(None, 4)
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT, count=1)}}, rates={LOT: 6})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		doc.reload()
		created = frappe.get_doc(PROCESS_COST, doc.lots[0].process_cost)
		self.assertEqual(
			(created.lot, created.supplier, created.item, created.docstatus, created.workflow_state),
			(LOT, SUPPLIER, CLOTH, 1, "Approved"),
		)
		self.assertEqual(price(created.name), 6)
		self.assertEqual((fetched_cost(LOT), fetched_cost(OTHER_LOT)), (created.name, generic))
		work_order = frappe.get_doc("YRP Work Order", name)
		self.assertEqual(work_order.process_cost, created.name)
		self.assertEqual({flt(row.cost) for row in work_order.receivables}, {6})

	def test_bulk_work_order_creates_lot_costs_only_for_edited_rates(self):
		generic = lot_process_cost(None, 4)
		doc = make_assignment(
			{LOT: {CLOTH: open_cells(LOT, count=1)}, OTHER_LOT: {CLOTH: open_cells(OTHER_LOT, count=1)}},
			rates={LOT: 6, OTHER_LOT: 4},
		)
		bulk = frappe.get_doc(
			"SD YRP Bulk Work Order", work_orders.create_bulk_work_order(doc.name, work_order_values())
		)
		doc.reload()
		costs = {line.lot: line.process_cost for line in doc.lots}
		self.assertNotEqual(costs[LOT], generic)
		self.assertEqual((price(costs[LOT]), costs[OTHER_LOT]), (6, generic))
		self.assertEqual(
			{row.lot: (row.process_cost, row.process_cost_status) for row in bulk.lots},
			{LOT: (costs[LOT], "Approved"), OTHER_LOT: (generic, "Approved")},
		)

	def test_an_identical_lot_cost_is_reused(self):
		lot_process_cost(None, 4)
		pending = lot_process_cost(LOT, 6, from_date=nowdate(), approve=False)
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT, count=1)}}, rates={LOT: 6})
		before = frappe.db.count(PROCESS_COST)
		work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		doc.reload()
		self.assertEqual((frappe.db.count(PROCESS_COST), doc.lots[0].process_cost), (before, pending))
		self.assertEqual(frappe.db.get_value(PROCESS_COST, pending, "workflow_state"), "Approved")

	def test_a_reopened_line_drops_its_process_cost(self):
		lot_process_cost(None, 4)
		doc = make_assignment({LOT: {CLOTH: open_cells(LOT, count=1)}}, rates={LOT: 6})
		name = work_orders.create_work_order(doc.name, doc.lots[0].name, work_order_values())
		frappe.delete_doc("YRP Work Order", name)
		doc.reload()
		self.assertEqual((doc.lots[0].line_status, doc.lots[0].process_cost), ("Open", None))

	def test_a_cost_priced_per_attribute_names_it_instead_of_a_rate(self):
		generic = lot_process_cost(None, 4)
		frappe.db.set_value(PROCESS_COST, generic, {"depends_on_attribute": 1, "attribute": "Colour"})
		header = frappe._dict(process_name=PROCESS, supplier=SUPPLIER, wo_date=nowdate())
		self.assertEqual(
			process_cost.get_rate_source(header, LOT, CLOTH),
			{"rate": None, "process_cost": generic, "priced_by": "Colour"},
		)
