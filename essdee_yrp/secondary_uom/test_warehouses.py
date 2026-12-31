import json
from unittest.mock import patch

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import flt, nowdate, nowtime

from essdee_yrp.delivery_challan_hooks import create_return_grn
from essdee_yrp.secondary_uom import test_end_to_end, test_ledger, warehouses
from essdee_yrp.secondary_uom.ledger import DOCTYPE
from essdee_yrp.secondary_uom.rule import SecondaryUOMs
from essdee_yrp.secondary_uom.test_rule import _ensure_uom, _item


class TestSecondaryStockWarehouses(FrappeTestCase):
	"""Secondary stock is kept and required only in the warehouses listed in MRP Settings."""

	_submit = test_ledger.TestSecondaryStockLedger._submit
	_entries = test_ledger.TestSecondaryStockLedger._entries
	_balance = test_end_to_end.TestSecondaryTransfer._balance

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		_ensure_uom("Roll")
		cls.warehouse = test_end_to_end._warehouse("_Test Listed")
		cls.target = test_end_to_end._warehouse("_Test Not Listed")
		cls.dimensions = test_ledger._dimension_values()

	def setUp(self):
		self.item = _item([{"uom": "Roll", "is_mandatory": 1}]).insert(ignore_permissions=True).name
		self.list_warehouses(self.warehouse)

	def list_warehouses(self, *names):
		settings = frappe.new_doc("SD YRP MRP Settings")
		settings.set("secondary_stock_warehouses", [{"warehouse": name} for name in names])
		patcher = patch.object(warehouses.frappe, "get_cached_doc", wraps=frappe.get_cached_doc)
		get_cached_doc = patcher.start()
		get_cached_doc.side_effect = lambda *args, **kwargs: (
			settings if args == ("SD YRP MRP Settings",) else frappe.get_doc(*args)
		)
		self.addCleanup(patcher.stop)

	def transfer(self, source, target, qty, secondary_qty=0):
		entry = frappe.get_doc(
			{
				"doctype": "YRP Stock Entry",
				"purpose": "Send to Warehouse",
				"skip_transit": 1,
				"from_warehouse": source,
				"to_warehouse": target,
				"posting_date": nowdate(),
				"posting_time": nowtime(),
				"items": [
					{
						"item": self.item,
						"qty": qty,
						"rate": 5,
						"uom": "Kg",
						"secondary_quantities": json.dumps([{"uom": "Roll", "qty": secondary_qty}]),
						"row_index": 0,
						"table_index": 0,
						**self.dimensions,
					}
				],
			}
		).insert(ignore_permissions=True)
		entry.submit()
		return entry

	def test_only_the_listed_side_of_a_transfer_moves_rolls(self):
		self._submit("Material Receipt", 100, 20, "to_warehouse")
		sent = self.transfer(self.warehouse, self.target, 50, 8)
		self.assertEqual((self._balance(self.warehouse), self._balance(self.target)), (12, 0))
		self.assertEqual([entry.warehouse for entry in self.entries(sent)], [self.warehouse])
		sent.cancel()
		self.assertEqual((self._balance(self.warehouse), self._balance(self.target)), (20, 0))

	def test_rolls_coming_back_from_an_unlisted_warehouse_are_added(self):
		self._submit("Material Receipt", 100, 20, "to_warehouse")
		self.transfer(self.warehouse, self.target, 50, 8)
		self.transfer(self.target, self.warehouse, 25, 4)
		self.assertEqual((self._balance(self.warehouse), self._balance(self.target)), (16, 0))

	def test_rolls_are_required_only_when_a_listed_warehouse_is_involved(self):
		self._submit("Material Receipt", 100, 20, "to_warehouse")
		with self.assertRaisesRegex(frappe.ValidationError, "enter Secondary Qty in Roll"):
			self.transfer(self.warehouse, self.target, 10)
		self.transfer(self.warehouse, self.target, 50, 8)
		other = test_end_to_end._warehouse("_Test Not Listed Either")
		moved = self.transfer(self.target, other, 50)
		self.assertEqual(self.entries(moved), [])
		with self.assertRaisesRegex(frappe.ValidationError, "enter Secondary Qty in Roll"):
			self.transfer(other, self.warehouse, 10)

	def test_more_rolls_than_in_stock_are_refused_only_in_a_listed_warehouse(self):
		self._submit("Material Receipt", 100, 2, "to_warehouse")
		frappe.db.savepoint("before_refused")
		with self.assertRaisesRegex(frappe.ValidationError, "is in Secondary Stock"):
			self.transfer(self.warehouse, self.target, 10, 3)
		frappe.db.rollback(save_point="before_refused")
		self.transfer(self.warehouse, self.target, 50, 2)
		other = test_end_to_end._warehouse("_Test Not Listed Either")
		self.assertEqual(self.entries(self.transfer(self.target, other, 10, 9)), [])

	def test_delivery_challan_and_return_move_rolls_only_at_the_listed_store(self):
		test_end_to_end._default_received_type()
		store = test_end_to_end._non_company_supplier("_T_Secondary_Listed_Store")
		unit = test_end_to_end._non_company_supplier("_T_Secondary_Unlisted_Unit")
		work_order, from_warehouse, to_warehouse, item, uom = test_end_to_end._make_wo(store, unit, qty=10)
		test_end_to_end._manage_rolls(item)
		self.list_warehouses(from_warehouse)
		test_end_to_end.TestDeliveryChallanReturnBringsRollsBack._seed(self, item, from_warehouse, 20, rolls=8)
		rolls = test_end_to_end._warehouse_rolls

		challan = test_end_to_end._make_dc(work_order, from_warehouse, to_warehouse, item, uom, qty=10)
		challan.items[0].secondary_quantities = json.dumps([{"uom": "Roll", "qty": 5}])
		challan.save()
		challan.submit()
		self.assertEqual((rolls(from_warehouse), rolls(to_warehouse)), (3, 0))

		row = {"delivery_challan_item": challan.items[0].name, "return_quantity": 4}
		with self.assertRaisesRegex(frappe.ValidationError, "only 5.0 Roll can be returned"):
			create_return_grn(challan.name, [{**row, "secondary_quantities": [{"uom": "Roll", "qty": 6}]}])
		name = create_return_grn(challan.name, [{**row, "secondary_quantities": [{"uom": "Roll", "qty": 2}]}])
		return_grn = frappe.get_doc("YRP Goods Received Note", name)
		return_grn.submit()
		self.assertEqual((rolls(from_warehouse), rolls(to_warehouse)), (5, 0))
		return_grn.cancel()
		self.assertEqual((rolls(from_warehouse), rolls(to_warehouse)), (3, 0))

	def test_unlisted_locations_send_and_return_without_rolls(self):
		test_end_to_end._default_received_type()
		sender = test_end_to_end._non_company_supplier("_T_Secondary_Unlisted_Sender")
		unit = test_end_to_end._non_company_supplier("_T_Secondary_Unlisted_Unit")
		work_order, from_warehouse, to_warehouse, item, uom = test_end_to_end._make_wo(sender, unit, qty=10)
		test_end_to_end._manage_rolls(item)
		test_end_to_end.TestDeliveryChallanReturnBringsRollsBack._seed(self, item, from_warehouse, 20, rolls=0)
		challan = test_end_to_end._make_dc(work_order, from_warehouse, to_warehouse, item, uom, qty=10)
		challan.submit()
		row = {"delivery_challan_item": challan.items[0].name, "return_quantity": 4}
		return_grn = frappe.get_doc("YRP Goods Received Note", create_return_grn(challan.name, [row]))
		return_grn.submit()
		self.assertEqual(self.entries(challan) + self.entries(return_grn), [])

	def test_no_listed_warehouse_means_no_secondary_stock_anywhere(self):
		self.list_warehouses()
		entry = self._submit("Material Receipt", 100, 0, "to_warehouse")
		self.assertEqual(self.entries(entry), [])

	def test_rule_turns_optional_away_from_listed_warehouses(self):
		rule = SecondaryUOMs([{"uom": "Roll", "is_mandatory": 1}, {"uom": "Bags", "is_mandatory": 1}])
		self.assertIs(rule.for_warehouses(self.target, self.warehouse), rule)
		optional = rule.for_warehouses(self.target, None)
		self.assertEqual((optional.mandatory, optional.uoms), ([], ["Roll", "Bags"]))
		self.assertEqual(rule.as_dict()["warehouses"], [self.warehouse])

	def test_counting_an_unlisted_warehouse_is_refused(self):
		doc = frappe.new_doc("YRP Secondary Stock Reconciliation")
		doc.warehouse = self.target
		with self.assertRaisesRegex(frappe.ValidationError, "Secondary Stock Warehouses in MRP Settings"):
			doc.get_stock_items()

	def entries(self, doc):
		name = doc if isinstance(doc, str) else doc.name
		return frappe.get_all(
			DOCTYPE, filters={"voucher_no": name, "is_cancelled": 0}, fields=["warehouse", "qty"]
		)
