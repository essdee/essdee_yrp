import frappe
from frappe.model.workflow import apply_workflow
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, getdate, nowdate

from essdee_yrp import bulk_work_order
from essdee_yrp.essdee_yrp.doctype.sd_yrp_bulk_work_order.test_sd_yrp_bulk_work_order import (
	garment_header,
	make_bulk,
)
from essdee_yrp.process_cost import LOT_OPTIONAL_FIELD

LOT = "F0926-51/3"
PROCESS = "Cutting"
SUPPLIER = "S-0005"


class TestProcessCostLotOptional(IntegrationTestCase):
	"""A Process may allow lot-less Process Costs; Work Orders fall back to them after the Lot cost."""

	def setUp(self):
		if not frappe.db.exists("SD YRP Lot", LOT) or not frappe.db.exists("Supplier", SUPPLIER):
			self.skipTest("Local migration data is unavailable")
		frappe.set_user("Administrator")
		self.item = bulk_work_order._get_work_order_selection_context(LOT, PROCESS)["options"][0]["item"]
		set_lot_optional(1)

	def tearDown(self):
		frappe.db.rollback()

	def test_lot_is_required_when_the_process_does_not_allow_it(self):
		set_lot_optional(0)
		with self.assertRaisesRegex(frappe.ValidationError, "Please select the lot."):
			make_cost(self.item, None, nowdate())

	def test_lotless_cost_saves_when_the_process_allows_it(self):
		name = make_cost(self.item, None, nowdate())
		self.assertFalse(frappe.db.get_value("YRP Process Cost", name, "lot"))
		self.assertEqual(
			frappe.db.get_value("YRP Process Cost", name, "uom"),
			frappe.db.get_value("Item", self.item, "stock_uom"),
		)

	def test_lot_cost_wins_over_the_lotless_cost(self):
		approve(make_cost(self.item, None, add_days(nowdate(), -5)))
		lot_cost = approve(make_cost(self.item, LOT, add_days(nowdate(), -10)))
		self.assertEqual(self.work_order(nowdate()).get_receivable_process_cost(), lot_cost)

	def test_lotless_cost_is_used_within_its_dates(self):
		approve(make_cost(self.item, None, add_days(nowdate(), -30), add_days(nowdate(), -11)))
		latest = approve(make_cost(self.item, None, add_days(nowdate(), -10), add_days(nowdate(), 10)))
		self.assertEqual(self.work_order(nowdate()).get_receivable_process_cost(), latest)

	def test_no_lotless_cost_outside_its_dates(self):
		approve(make_cost(self.item, None, add_days(nowdate(), -10), add_days(nowdate(), -1)))
		self.assertIsNone(self.work_order(nowdate()).get_receivable_process_cost())
		self.assertIsNone(self.work_order(add_days(nowdate(), -11)).get_receivable_process_cost())

	def test_lotless_cost_with_an_open_to_date(self):
		name = approve(make_cost(self.item, None, add_days(nowdate(), -10)))
		self.assertEqual(self.work_order(add_days(nowdate(), 365)).get_receivable_process_cost(), name)

	def test_lotless_fallback_needs_the_process_checkbox(self):
		approve(make_cost(self.item, None, add_days(nowdate(), -10)))
		set_lot_optional(0)
		self.assertIsNone(self.work_order(nowdate()).get_receivable_process_cost())

	def test_lotless_approval_does_not_end_lot_costs(self):
		lot_cost = approve(make_cost(self.item, LOT, add_days(nowdate(), -10)))
		older = approve(make_cost(self.item, None, add_days(nowdate(), -20)))
		approve(make_cost(self.item, None, add_days(nowdate(), -5)))
		self.assertIsNone(frappe.db.get_value("YRP Process Cost", lot_cost, "to_date"))
		self.assertEqual(
			getdate(frappe.db.get_value("YRP Process Cost", older, "to_date")),
			getdate(add_days(nowdate(), -6)),
		)

	def test_bulk_row_uses_the_lotless_cost(self):
		pending = make_cost(self.item, None, add_days(nowdate(), -10))
		bulk = make_bulk({**garment_header(), "supplier": SUPPLIER}, [(LOT, None)])
		self.assertEqual((bulk.lots[0].process_cost, bulk.lots[0].process_cost_status), (pending, "Pending"))

		approve(pending)
		bulk.save()
		self.assertEqual((bulk.lots[0].process_cost, bulk.lots[0].process_cost_status), (pending, "Approved"))

	def work_order(self, wo_date):
		header = frappe._dict(process_name=PROCESS, supplier=SUPPLIER, wo_date=wo_date)
		return bulk_work_order.new_work_order(header, frappe._dict(lot=LOT, item=self.item))


def set_lot_optional(value):
	frappe.db.set_value("YRP Process", PROCESS, LOT_OPTIONAL_FIELD, value)


def make_cost(item, lot, from_date, to_date=None):
	process_cost = frappe.get_doc(
		{
			"doctype": "YRP Process Cost",
			"lot": lot,
			"process_name": PROCESS,
			"item": item,
			"supplier": SUPPLIER,
			"from_date": from_date,
			"to_date": to_date,
			"tax_slab": frappe.db.get_value("YRP Tax Slab", {"enabled": 1}, "name"),
			"process_cost_values": [{"min_order_qty": 0, "price": 1}],
		}
	)
	process_cost.insert()
	return process_cost.name


def approve(name):
	apply_workflow(frappe.get_doc("YRP Process Cost", name), "Submit")
	apply_workflow(frappe.get_doc("YRP Process Cost", name), "Approve")
	return name
