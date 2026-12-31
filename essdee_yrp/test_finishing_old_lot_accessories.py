from unittest.mock import MagicMock, patch

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.finishing import old_lot, old_lot_accessories

MODULE = "essdee_yrp.finishing.old_lot_accessories"


def accessory(**values):
	row = {
		"source_fp": "FP-OLD",
		"lot": "LOT-OLD",
		"warehouse": "WH-1",
		"warehouse_name": "Unit 1",
		"item": "Poly Bag-9 x 12",
		"received_type": "Accepted",
		"uom": "Nos",
		"available_qty": 10.0,
	}
	row.update(values)
	return frappe._dict(row)


class TestFinishingOldLotAccessories(IntegrationTestCase):
	def test_lot_stock_skips_garment_variants_and_uses_transaction_uom(self):
		balances = [
			frappe._dict(item="TSHIRT-Red-S", received_type="Accepted", qty=5),
			frappe._dict(item="Outer Box", received_type="Accepted", qty=40),
		]
		uom = frappe._dict(uom="Box", conversion_factor=4)
		with (
			patch.object(frappe.db, "sql", return_value=balances),
			patch.object(frappe.db, "get_value", return_value="Unit 1"),
			patch(
				f"{MODULE}.get_parent_item", side_effect=lambda item: "TSHIRT" if "TSHIRT" in item else item
			),
			patch(f"{MODULE}.resolve_item_uom", return_value=uom),
		):
			rows = old_lot_accessories.get_lot_accessory_stock(
				"TSHIRT", frappe._dict(name="FP-OLD", lot="LOT-OLD"), "WH-1"
			)
		self.assertEqual(len(rows), 1)
		self.assertEqual(rows[0].item, "Outer Box")
		self.assertEqual((rows[0].uom, rows[0].available_qty), ("Box", 10))
		self.assertEqual((rows[0].source_fp, rows[0].warehouse_name), ("FP-OLD", "Unit 1"))

	def test_accessory_transfer_moves_entered_quantities_into_plan_lot(self):
		transfer = MagicMock(name="transfer")
		transfer.name = "LT-ACC"
		destination = frappe._dict(name="FP-NEW", lot="LOT-NEW")
		with (
			patch(f"{MODULE}.get_old_lot_accessories", return_value=[accessory()]),
			patch(f"{MODULE}.frappe.new_doc", return_value=transfer),
		):
			name = old_lot_accessories.create_accessory_transfer(
				destination,
				[
					{
						"lot": "LOT-OLD",
						"warehouse": "WH-1",
						"item": "Poly Bag-9 x 12",
						"received_type": "Accepted",
						"qty": 4,
					},
					{
						"lot": "LOT-OLD",
						"warehouse": "WH-1",
						"item": "Poly Bag-9 x 12",
						"received_type": "Accepted",
						"qty": 0,
					},
				],
			)
		self.assertEqual(name, "LT-ACC")
		row = transfer.append.call_args.args[1]
		self.assertEqual(
			(row["item"], row["from_lot"], row["to_lot"], row["warehouse"], row["qty"], row["uom"]),
			("Poly Bag-9 x 12", "LOT-OLD", "LOT-NEW", "WH-1", 4, "Nos"),
		)
		transfer.insert.assert_called_once()
		transfer.submit.assert_called_once()

	def test_accessory_transfer_rejects_more_than_available_and_skips_empty(self):
		destination = frappe._dict(name="FP-NEW", lot="LOT-NEW")
		self.assertIsNone(old_lot_accessories.create_accessory_transfer(destination, [{"qty": 0}]))
		request = {
			"lot": "LOT-OLD",
			"warehouse": "WH-1",
			"item": "Poly Bag-9 x 12",
			"received_type": "Accepted",
		}
		with patch(f"{MODULE}.get_old_lot_accessories", return_value=[accessory()]):
			with self.assertRaises(frappe.ValidationError):
				old_lot_accessories.create_accessory_transfer(destination, [{**request, "qty": 11}])
			with self.assertRaises(frappe.ValidationError):
				old_lot_accessories.create_accessory_transfer(
					destination, [{**request, "lot": "LOT-X", "qty": 1}]
				)

	def test_accessories_alone_create_only_the_accessory_transfer(self):
		destination = frappe._dict(name="FP-NEW", item="TSHIRT", lot="LOT-NEW", production_detail="IPD-1")
		destination.check_permission = lambda _ptype: None
		with (
			patch("essdee_yrp.finishing.old_lot.frappe.get_doc", return_value=destination),
			patch("essdee_yrp.finishing.old_lot.frappe.get_cached_doc"),
			patch("essdee_yrp.finishing.old_lot.frappe.db.get_single_value"),
			patch("essdee_yrp.finishing.old_lot.frappe.db.get_value"),
			patch("essdee_yrp.finishing.old_lot.create_accessory_transfer", return_value="LT-ACC") as create,
			patch("essdee_yrp.finishing.old_lot.frappe.new_doc") as new_doc,
		):
			name = old_lot.create_lot_transfer(
				[], "TSHIRT", "IPD-1", "LOT-NEW", "FP-NEW", accessories=[{"qty": 1}]
			)
			create.return_value = None
			with self.assertRaises(frappe.ValidationError):
				old_lot.create_lot_transfer([], "TSHIRT", "IPD-1", "LOT-NEW", "FP-NEW")
		self.assertEqual(name, "LT-ACC")
		new_doc.assert_not_called()
