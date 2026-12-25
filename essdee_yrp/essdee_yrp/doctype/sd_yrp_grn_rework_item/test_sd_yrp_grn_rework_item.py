from unittest.mock import MagicMock, patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import flt

from essdee_yrp.essdee_yrp.doctype.sd_yrp_grn_rework_item import (
	sd_yrp_grn_rework_item as grn_rework_item,
)
from essdee_yrp.finishing import rebuild


class TestGRNReworkItem(IntegrationTestCase):
	def sync_rework_warehouse(self, **grn_values):
		row = frappe._dict(
			name="ROW-1", quantity=2, received_type="Oil Mark", row_index="0", item_variant="Variant-1"
		)
		grn = frappe._dict(docstatus=1, items=[row], name="GRN-1", to_warehouse="Final", **grn_values)
		rework = MagicMock()
		with (
			patch.object(grn_rework_item, "_received_type_defaults", return_value=("Accepted", "Rejected")),
			patch.object(grn_rework_item.frappe.db, "exists", return_value=None),
			patch.object(grn_rework_item.frappe.db, "get_value", return_value="Transit"),
			patch.object(grn_rework_item.frappe, "new_doc", return_value=rework),
		):
			grn_rework_item.sync_grn_rework(grn)
		return rework.update.call_args.args[0]["warehouse"]

	def test_mistake_types_of_one_colour_share_a_rework_item(self):
		def row(name, row_index, received_type, colour, size):
			return frappe._dict(
				name=name,
				quantity=1,
				received_type=received_type,
				row_index=row_index,
				item_variant=f"{colour}-{size}",
			)

		rows = [
			row("R1", "cutting-0001", "Adas", "Black", "45"),
			row("R2", "cutting-0001", "Adas", "Black", "55"),
			row("R3", "cutting-0002", "Oil Mark", "Black", "45"),
			row("R4", "cutting-0003", "Printing Mistake", "Black", "75"),
			row("R5", "cutting-0004", "Adas", "Blue", "45"),
			row("R6", "cutting-0005", "Adas", "Black", "45"),
		]
		with (
			patch.object(grn_rework_item, "_lot_ipd_fields", return_value=("Colour", "Size", 0, None)),
			patch.object(
				grn_rework_item,
				"get_variant_attr_details",
				side_effect=lambda variant: dict(zip(("Colour", "Size"), variant.split("-"), strict=True)),
			),
		):
			groups = grn_rework_item.group_logical_rows("LOT-1", rows)
		self.assertEqual(
			[[row.name for row in group] for group in groups], [["R1", "R2", "R3", "R4"], ["R6"], ["R5"]]
		)

	def test_rework_item_uses_delivery_location_warehouse(self):
		cases = {
			"company to company": {"is_internal_unit": 1},
			"supplier to company": {"is_internal_unit": 0},
			"return": {"is_internal_unit": 0, "is_return": 1},
		}
		for label, values in cases.items():
			with self.subTest(label):
				self.assertEqual(self.sync_rework_warehouse(**values), "Final")

	def test_clearing_requires_stock_in_the_rework_item_warehouse(self):
		parent = frappe._dict(warehouse="Final", grn_number="GRN-1")
		row = frappe._dict(item_variant="Variant-1")
		balances = {"Transit": 2, "Final": 0}

		def clear():
			return grn_rework_item._source_warehouse(
				parent,
				row,
				{"lot": "LOT-1", "received_type": "Oil Mark"},
				1,
				lambda _item, warehouse, **_dims: balances[warehouse],
			)

		with self.assertRaisesRegex(frappe.ValidationError, "Complete Transfer"):
			clear()
		balances["Final"] = 2
		self.assertEqual(clear(), "Final")

	def test_revert_requires_write_permission(self):
		parent = MagicMock()
		parent.check_permission.side_effect = frappe.PermissionError("Not permitted")
		with (
			patch.object(grn_rework_item.frappe, "get_doc", return_value=parent),
			patch("yrp.stock.stock_ledger.make_sl_entries") as make_entries,
		):
			with self.assertRaises(frappe.PermissionError):
				grn_rework_item.revert_reworked_item("RW-1")
		parent.check_permission.assert_called_once_with("write")
		make_entries.assert_not_called()

	def test_conversion_posts_equal_value_received_type_transfer(self):
		parent = frappe._dict(
			name="RW-TEST",
			lot="LOT-1",
			warehouse="Transit",
			grn_number=None,
		)
		row = frappe._dict(
			name="ROW-1",
			item_variant="Variant-1",
			received_type="Adas",
			uom="Pieces",
			source_grn_item=None,
		)

		def cached_value(doctype, _name, fieldname):
			if doctype == "Item":
				return "Item-1"
			if doctype == "Item" and fieldname == "stock_uom":
				return "Pieces"
			return None

		with (
			patch("yrp.stock.dimensions.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch("yrp.stock.utils.get_last_sle_rate", return_value=(13.5, True)),
			patch("yrp.stock.utils.get_stock_balance", return_value=4),
			patch("yrp.stock.stock_ledger.make_sl_entries") as make_entries,
			patch.object(grn_rework_item.frappe, "get_cached_value", side_effect=cached_value),
		):
			grn_rework_item._post_conversions(parent, [(row, "Accepted", 1)])

		entries = make_entries.call_args.args[0]
		self.assertEqual(len(entries), 2)
		self.assertEqual(entries[0]["qty"], -1)
		self.assertEqual(entries[0]["received_type"], "Adas")
		self.assertEqual(entries[0]["outgoing_rate"], 13.5)
		self.assertEqual(entries[1]["qty"], 1)
		self.assertEqual(entries[1]["received_type"], "Accepted")
		self.assertEqual(entries[1]["rate"], 0)
		self.assertEqual(entries[0]["_transfer_key"], entries[1]["_transfer_key"])
		make_entries.assert_called_once_with(entries, force_inline=True)

	def test_grn_cancel_guard_reads_active_ledger_rows(self):
		rework = frappe._dict(grn_reworked_item_details=[], grn_rejected_item_details=[])
		grn = frappe._dict(name="GRN-1")
		with (
			patch.object(grn_rework_item.frappe, "get_all", return_value=["RW-1"]),
			patch.object(grn_rework_item.frappe, "get_doc", return_value=rework),
			patch.object(grn_rework_item, "get_conversion_entries", return_value=[{"qty": 1}]),
		):
			with self.assertRaisesRegex(frappe.ValidationError, "reverse that rework"):
				grn_rework_item.before_grn_cancel(grn)

	def test_reworked_plus_saved_rejection_over_pending_names_the_fix(self):
		source = frappe._dict(
			name="ROW-1", item_variant="Variant-1", quantity=5, reworked=1, rejection=4, completed=0
		)
		parent = frappe._dict(lot="LOT-1")
		rows = [{"row_name": "ROW-1", "rework": 1}]
		with (
			patch.object(
				grn_rework_item, "_load_action_rows", return_value=(rows, parent, {"ROW-1": source})
			),
			patch.object(grn_rework_item, "_received_type_defaults", return_value=("Accepted", "Rejected")),
			self.assertRaisesRegex(
				frappe.ValidationError,
				r"Reworked \(1\) \+ Rejection \(4\) for Variant-1 cannot exceed pending 4\. "
				"Lower the Rejection and click Update Rejection Qty first",
			),
		):
			grn_rework_item.update_partial_quantity("[]", "LOT-1")

	def test_finishing_ignores_provisional_rejection(self):
		row = frappe._dict(
			item_variant="Variant-1",
			set_combination="{}",
			quantity=3,
			rejection=2,
			completed=0,
		)
		doc = frappe._dict(
			grn_number="GRN-1",
			grn_rework_item_details=[row],
			grn_reworked_item_details=[],
		)
		with (
			patch.object(rebuild.frappe, "get_all", side_effect=[["RW-1"], []]),
			patch.object(rebuild.frappe, "get_doc", return_value=doc),
			patch.object(rebuild.frappe.db, "get_value", return_value=0),
		):
			values = rebuild._collect_rework("LOT-1", {}, "Accepted", "Rejected")
		self.assertEqual(next(iter(values.values()))["rejected_qty"], 0)


class TestRevertReworkedItem(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		savepoint = f"rework_revert_{frappe.generate_hash(length=8)}"
		frappe.db.savepoint(savepoint)
		self.addCleanup(lambda: frappe.db.rollback(save_point=savepoint))
		self.enterContext(patch.object(grn_rework_item, "_rebuild_finishing"))
		source = frappe.db.sql(
			"""
			SELECT detail.item_variant, detail.received_type, detail.uom, rework.lot
			FROM `tabSD YRP GRN Rework Item Detail` detail
			JOIN `tabSD YRP GRN Rework Item` rework ON rework.name = detail.parent
			WHERE IFNULL(rework.lot, '') != ''
			LIMIT 1
			""",
			as_dict=True,
		)
		if not source:
			self.skipTest("No Rework Item source row is available")
		self.source = source[0]
		self.accepted, self.rejected = grn_rework_item._received_type_defaults()
		self.warehouse = (
			frappe.get_doc(
				{
					"doctype": "Warehouse",
					"warehouse_name": f"_Test Rework Revert {frappe.generate_hash(length=8)}",
					"company": frappe.db.get_value("Company", {}, "name"),
				}
			)
			.insert(ignore_permissions=True)
			.name
		)
		self.receive(10)
		self.rework = self.make_rework_item(quantity=10)

	def receive(self, qty, rate=20, warehouse=None, posting_date=None, posting_time=None):
		from yrp.yrp.doctype.yrp_item.yrp_item import get_parent_item

		doc_dict = {
			"doctype": "YRP Stock Entry",
			"purpose": "Material Receipt",
			"to_warehouse": warehouse or self.warehouse,
			"items": [
				{
					"item": self.source.item_variant,
					"qty": qty,
					"rate": rate,
					"uom": frappe.db.get_value(
						"Item", get_parent_item(self.source.item_variant), "stock_uom"
					),
					"row_index": 0,
					"table_index": 0,
					"lot": self.source.lot,
					"received_type": self.source.received_type,
				}
			],
		}
		if posting_date and posting_time:
			doc_dict.update(
				{
					"edit_posting_date_and_time": 1,
					"posting_date": posting_date,
					"posting_time": posting_time,
				}
			)
		frappe.get_doc(doc_dict).insert().submit()

	def make_rework_item(self, quantity, warehouse=None):
		rework = frappe.new_doc("SD YRP GRN Rework Item")
		rework.update(
			{"naming_series": "RW-", "lot": self.source.lot, "warehouse": warehouse or self.warehouse}
		)
		rework.append(
			"grn_rework_item_details",
			{
				"item_variant": self.source.item_variant,
				"received_type": self.source.received_type,
				"quantity": quantity,
				"uom": self.source.uom,
				"set_combination": "{}",
			},
		)
		return rework.insert(ignore_permissions=True)

	def balances(self):
		from yrp.stock.utils import get_stock_balance

		values = {}
		for received_type in (self.source.received_type, self.accepted, self.rejected):
			balance = get_stock_balance(
				self.source.item_variant,
				self.warehouse,
				with_valuation_rate=True,
				lot=self.source.lot,
				received_type=received_type,
			)
			values[received_type] = tuple(flt(value, 4) for value in balance)
		return values

	def active_conversion_entries(self):
		return frappe.db.count(
			"YRP Stock Ledger Entry",
			{"voucher_type": "SD YRP GRN Rework Item", "voucher_no": self.rework.name, "is_cancelled": 0},
		)

	def test_revert_restores_stock_and_reopens_rows(self):
		before = self.balances()
		row_name = self.rework.grn_rework_item_details[0].name
		grn_rework_item.update_partial_quantity(frappe.as_json([{"row_name": row_name, "rework": 4}]))
		grn_rework_item.update_rejected_quantity(
			frappe.as_json([{"row_name": row_name, "rejected": 2}]), completed=1
		)
		self.assertEqual(self.balances()[self.accepted][0], 8)
		self.assertEqual(self.balances()[self.rejected][0], 2)

		grn_rework_item.revert_reworked_item(self.rework.name)

		self.assertEqual(self.balances(), before)
		self.assertEqual(self.active_conversion_entries(), 0)
		self.rework.reload()
		row = self.rework.grn_rework_item_details[0]
		self.assertEqual((row.reworked, row.rejection, row.completed, self.rework.completed), (0, 0, 0, 0))
		self.assertEqual(self.rework.grn_reworked_item_details, [])
		self.assertEqual(self.rework.grn_rejected_item_details, [])

	def test_revert_is_blocked_when_converted_stock_was_used(self):
		row_name = self.rework.grn_rework_item_details[0].name
		grn_rework_item.update_partial_quantity(frappe.as_json([{"row_name": row_name, "rework": 4}]))
		frappe.get_doc(
			{
				"doctype": "YRP Stock Entry",
				"purpose": "Material Issue",
				"from_warehouse": self.warehouse,
				"items": [
					{
						"item": self.source.item_variant,
						"qty": 4,
						"uom": self.source.uom,
						"row_index": 0,
						"table_index": 0,
						"lot": self.source.lot,
						"received_type": self.accepted,
					}
				],
			}
		).insert().submit()

		with self.assertRaisesRegex(frappe.ValidationError, "Insufficient stock"):
			grn_rework_item.revert_reworked_item(self.rework.name)

	def test_revert_without_rework_entries_fails(self):
		with self.assertRaisesRegex(frappe.ValidationError, "no rework entries"):
			grn_rework_item.revert_reworked_item(self.rework.name)

	def _bucket_sles(self, warehouse, received_type):
		return frappe.get_all(
			"YRP Stock Ledger Entry",
			filters={
				"item": self.source.item_variant,
				"warehouse": warehouse,
				"lot": self.source.lot,
				"received_type": received_type,
				"is_cancelled": 0,
			},
			fields=[
				"name",
				"voucher_type",
				"voucher_no",
				"posting_datetime",
				"qty",
				"rate",
				"outgoing_rate",
				"qty_after_transaction",
				"valuation_rate",
				"stock_value",
				"stock_value_difference",
				"stock_queue",
			],
			order_by="posting_datetime asc, creation asc, name asc",
		)

	def _assert_queue_matches_ledger(self, sles):
		import json

		for sle in sles:
			queue = json.loads(sle.stock_queue or "[]")
			q_qty = sum(flt(layer[0]) for layer in queue)
			q_val = sum(flt(layer[0]) * flt(layer[1]) for layer in queue)
			self.assertAlmostEqual(q_qty, flt(sle.qty_after_transaction), places=4)
			self.assertAlmostEqual(q_val, flt(sle.stock_value), places=4)

	def test_partial_then_rejected_single_rate_keeps_consistent_stock_value(self):
		import json

		row_name = self.rework.grn_rework_item_details[0].name
		grn_rework_item.update_partial_quantity(frappe.as_json([{"row_name": row_name, "rework": 4}]))
		grn_rework_item.update_rejected_quantity(
			frappe.as_json([{"row_name": row_name, "rejected": 2}]), completed=1
		)

		source_sles = self._bucket_sles(self.warehouse, self.source.received_type)
		accepted_sles = self._bucket_sles(self.warehouse, self.accepted)
		rejected_sles = self._bucket_sles(self.warehouse, self.rejected)

		self._assert_queue_matches_ledger(source_sles)
		self._assert_queue_matches_ledger(accepted_sles)
		self._assert_queue_matches_ledger(rejected_sles)

		self.assertAlmostEqual(flt(source_sles[-1].qty_after_transaction), 0.0, places=4)
		self.assertAlmostEqual(flt(source_sles[-1].stock_value), 0.0, places=4)
		self.assertEqual(json.loads(source_sles[-1].stock_queue or "[]"), [])

		self.assertAlmostEqual(flt(accepted_sles[-1].qty_after_transaction), 8.0, places=4)
		self.assertAlmostEqual(flt(accepted_sles[-1].stock_value), 160.0, places=4)
		self.assertAlmostEqual(flt(accepted_sles[-1].valuation_rate), 20.0, places=4)

		self.assertAlmostEqual(flt(rejected_sles[-1].qty_after_transaction), 2.0, places=4)
		self.assertAlmostEqual(flt(rejected_sles[-1].stock_value), 40.0, places=4)

	def test_partial_then_rejected_two_fifo_rates_conserves_value(self):
		import json

		fifo_wh = (
			frappe.get_doc(
				{
					"doctype": "Warehouse",
					"warehouse_name": f"_Test Rework FIFO {frappe.generate_hash(length=8)}",
					"company": frappe.db.get_value("Company", {}, "name"),
				}
			)
			.insert(ignore_permissions=True)
			.name
		)
		# Two FIFO layers: 4 @ 10 (= 40) then 6 @ 30 (= 180), total 10 = 220.
		self.receive(4, rate=10, warehouse=fifo_wh)
		self.receive(6, rate=30, warehouse=fifo_wh)
		rework = self.make_rework_item(quantity=10, warehouse=fifo_wh)
		row_name = rework.grn_rework_item_details[0].name

		# Partial rework consumes 4 @ 10 (-40 -> Accepted +4 @ 10).
		grn_rework_item.update_partial_quantity(frappe.as_json([{"row_name": row_name, "rework": 4}]))
		# Completed rejection splits remaining 6 into 4 Accepted (@ 30 = 120) + 2 Rejected (@ 30 = 60).
		grn_rework_item.update_rejected_quantity(
			frappe.as_json([{"row_name": row_name, "rejected": 2}]), completed=1
		)

		source_sles = self._bucket_sles(fifo_wh, self.source.received_type)
		accepted_sles = self._bucket_sles(fifo_wh, self.accepted)
		rejected_sles = self._bucket_sles(fifo_wh, self.rejected)

		self._assert_queue_matches_ledger(source_sles)
		self._assert_queue_matches_ledger(accepted_sles)
		self._assert_queue_matches_ledger(rejected_sles)

		rw_out = [s for s in source_sles if s.voucher_no == rework.name]
		self.assertEqual(len(rw_out), 3)
		self.assertAlmostEqual(flt(rw_out[0].stock_value_difference), -40.0, places=4)
		self.assertAlmostEqual(flt(rw_out[1].stock_value_difference), -120.0, places=4)
		self.assertAlmostEqual(flt(rw_out[2].stock_value_difference), -60.0, places=4)
		self.assertAlmostEqual(flt(rw_out[2].stock_value), 0.0, places=4)
		self.assertAlmostEqual(flt(rw_out[2].qty_after_transaction), 0.0, places=4)
		self.assertEqual(json.loads(rw_out[2].stock_queue or "[]"), [])

		self.assertAlmostEqual(flt(accepted_sles[-1].qty_after_transaction), 8.0, places=4)
		self.assertAlmostEqual(flt(accepted_sles[-1].stock_value), 160.0, places=4)
		self.assertAlmostEqual(flt(accepted_sles[-1].valuation_rate), 20.0, places=4)
		self.assertEqual(json.loads(accepted_sles[-1].stock_queue or "[]"), [[4.0, 10.0], [4.0, 30.0]])

		self.assertAlmostEqual(flt(rejected_sles[-1].qty_after_transaction), 2.0, places=4)
		self.assertAlmostEqual(flt(rejected_sles[-1].stock_value), 60.0, places=4)
		self.assertAlmostEqual(flt(rejected_sles[-1].valuation_rate), 30.0, places=4)
