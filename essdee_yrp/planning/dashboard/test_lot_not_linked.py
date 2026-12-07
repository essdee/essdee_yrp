from unittest import TestCase
from unittest.mock import MagicMock, patch

from essdee_yrp.planning.dashboard import dashboard, ladder, production_orders

LOT = {"name": "L-1", "production_order": "PPO-1", "item": "ITEM-A", "total_order_quantity": 10}
SUMMARY = {
	"status": "In sewing",
	"status_rank": 600,
	"purchase_split": None,
	"qty": 10,
	"is_set": False,
	**dict.fromkeys(dashboard.ZERO_FIGURES, 0.0),
}
PPOS = {
	"PPO-1": {
		"delivery": "2026-10-01",
		"item": "ITEM-A",
		"item_name": "A",
		"boxes": 1,
		"pieces": 10,
		"lot_shares": {"L-1": 10},
	},
	"PPO-3": {
		"delivery": "2026-10-20",
		"item": "ITEM-C",
		"item_name": "C",
		"boxes": 1,
		"pieces": 5,
		"lot_shares": {},
	},
	"PPO-2": {
		"delivery": "2026-10-15",
		"item": "ITEM-V",
		"item_name": "Casual Designer Vest - 7",
		"boxes": 4000,
		"pieces": None,
		"lot_shares": {},
	},
	"PPO-4": {
		"delivery": "2026-11-20",
		"item": "ITEM-D",
		"item_name": "D",
		"boxes": 1,
		"pieces": 7,
		"lot_shares": {},
	},
}


LINKED = {"PPO-1": {"L-1": "Open"}, "PPO-3": {"L-3/1": "Closed", "L-3/2": "Close"}}
PURCHASE_ORDERS = {"PPO-4": [{"name": "PO-1", "status": "To Receive"}, {"name": "PO-2", "status": "Draft"}]}


class TestLotNotLinked(TestCase):
	def get_rows(self):
		orders = [
			{"name": name, "delivery_date": None, "posting_date": "2026-10-31"}
			for name in ("PPO-1", "PPO-2", "PPO-3", "PPO-4")
		]
		with (
			patch.object(dashboard.frappe, "get_list", return_value=orders),
			patch.object(dashboard, "get_lots", return_value=[LOT]),
			patch.object(dashboard, "get_linked_lots", return_value=LINKED),
			patch.object(dashboard, "get_purchase_orders", return_value=PURCHASE_ORDERS),
			patch.object(dashboard, "get_lots_with_work_orders", return_value={"L-1"}),
			patch.object(dashboard, "get_sewing_processes", return_value=[]),
			patch.object(dashboard, "LotMetrics", return_value=MagicMock(get_summary=lambda name: SUMMARY)),
			patch.object(dashboard, "get_ppo_details", return_value=PPOS),
			patch.object(dashboard, "get_product_categories", return_value={"ITEM-V": "Vest"}),
		):
			return dashboard.get_dashboard_data()["lots"]

	def test_open_ppo_without_any_lot_is_a_lot_not_linked_row(self):
		rows = self.get_rows()
		self.assertEqual([row["lot"] for row in rows], ["L-1", None, None, None])
		row = next(row for row in rows if row["ppo"] == "PPO-2")
		self.assertEqual(row["ppo"], "PPO-2")
		self.assertEqual(row["status"], ladder.LOT_NOT_LINKED)
		self.assertEqual(row["item"], "ITEM-V")
		self.assertIsNone(row["ppo_qty"])
		self.assertEqual(row["delivery"], "2026-10-15")
		self.assertEqual(row["product_category"], "Vest")
		self.assertFalse(row["has_work_order"])
		self.assertEqual(row["purchase_orders"], [])

	def test_open_ppo_without_lot_but_with_purchase_orders_is_its_own_status(self):
		row = next(row for row in self.get_rows() if row["ppo"] == "PPO-4")
		self.assertEqual(row["status"], ladder.LOT_NOT_LINKED_PO_CREATED)
		self.assertIsNone(row["lot"])
		self.assertEqual([order["name"] for order in row["purchase_orders"]], ["PO-1", "PO-2"])
		self.assertEqual(row["posting_date"], "2026-10-31")
		self.assertEqual(row["ppo_qty"], 7)
		rank = ladder.get_status_rank
		self.assertLess(rank(ladder.LOT_NOT_LINKED, 0), row["status_rank"])
		self.assertLess(row["status_rank"], rank(ladder.LOTS_CLOSED, 0))

	def test_lot_not_linked_ranks_before_po_created(self):
		rank = ladder.get_status_rank
		self.assertLess(rank(ladder.LOT_NOT_LINKED, 0), rank(ladder.PO_CREATED, 0))
		self.assertEqual(self.get_rows()[1]["status_rank"], rank(ladder.LOT_NOT_LINKED, 0))

	def test_open_ppo_whose_lots_are_all_closed_is_a_lots_closed_row(self):
		row = next(row for row in self.get_rows() if row["ppo"] == "PPO-3")
		self.assertEqual(row["status"], ladder.LOTS_CLOSED)
		self.assertIsNone(row["lot"])
		self.assertEqual(row["closed_lots"], "L-3/1 (Closed), L-3/2 (Close)")
		self.assertEqual(row["ppo_qty"], 5)
		self.assertEqual(row["delivery"], "2026-10-20")
		self.assertFalse(row["has_work_order"])

	def test_lots_closed_ranks_between_lot_not_linked_and_po_created(self):
		rank = ladder.get_status_rank
		self.assertLess(rank(ladder.LOT_NOT_LINKED, 0), rank(ladder.LOTS_CLOSED, 0))
		self.assertLess(rank(ladder.LOTS_CLOSED, 0), rank(ladder.PO_CREATED, 0))

	def test_ppo_with_an_open_lot_gets_only_its_lot_row(self):
		self.assertEqual([row["lot"] for row in self.get_rows() if row["ppo"] == "PPO-1"], ["L-1"])


class TestPurchaseOrders(TestCase):
	def test_purchase_orders_by_ppo_skip_cancelled_and_unreadable(self):
		rows = [
			{"parent": "PO-1", "production_order": "PPO-4"},
			{"parent": "PO-2", "production_order": "PPO-4"},
			{"parent": "PO-1", "production_order": "PPO-5"},
			{"parent": "PO-9", "production_order": "PPO-4"},
		]
		readable = [
			{"name": "PO-1", "status": "To Receive", "docstatus": 1},
			{"name": "PO-2", "status": "Draft", "docstatus": 0},
		]
		with (
			patch.object(production_orders.frappe, "get_all", return_value=rows) as get_all,
			patch.object(production_orders.frappe, "get_list", return_value=readable) as get_list,
		):
			result = production_orders.get_purchase_orders(["PPO-4", "PPO-5"])
		self.assertEqual(
			result,
			{
				"PPO-4": [{"name": "PO-1", "status": "To Receive"}, {"name": "PO-2", "status": "Draft"}],
				"PPO-5": [{"name": "PO-1", "status": "To Receive"}],
			},
		)
		self.assertEqual(get_all.call_args.args[0], "SD YRP Purchase Order Production Order")
		self.assertEqual(get_list.call_args.kwargs["filters"]["docstatus"], ["!=", 2])

	def test_no_ppos_no_query(self):
		with patch.object(production_orders.frappe, "get_all") as get_all:
			self.assertEqual(production_orders.get_purchase_orders([]), {})
		get_all.assert_not_called()


class TestLinkedLots(TestCase):
	def test_any_lot_status_and_ordered_detail_rows_count_as_linked(self):
		calls = []

		def get_all(doctype, filters, fields, distinct=False, limit_page_length=None):
			calls.append((doctype, filters))
			if doctype == "YRP Production Ordered Detail":
				return [{"parent": "PPO-2", "lot": "L-2"}]
			if "name" in filters:
				return [{"name": "L-2", "status": "Closed", "production_order": "PPO-9"}]
			return [{"name": "L-1", "status": "Closed", "production_order": "PPO-1"}]

		with patch.object(production_orders.frappe, "get_all", side_effect=get_all):
			linked = production_orders.get_linked_lots(["PPO-1", "PPO-2", "PPO-3"])
		self.assertEqual(linked, {"PPO-1": {"L-1": "Closed"}, "PPO-2": {"L-2": "Closed"}})
		self.assertNotIn("status", calls[0][1])
		self.assertEqual(calls[1][1]["parenttype"], production_orders.PPO)
