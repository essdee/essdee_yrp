from unittest import TestCase
from unittest.mock import patch

import frappe

from essdee_yrp.valuation_tree.budget import (
	build_budget_actuals,
	get_lot_budget,
	map_budget_lines,
)


class _StubReader:
	def __init__(self, templates=None, sles=None):
		self.templates = templates or {}
		self.sles = sles or {}

	def item(self, name):
		return frappe._dict(template=self.templates.get(name, name))

	def sle(self, name):
		return frappe._dict(self.sles.get(name, {}))


class _StubGraph:
	def __init__(self, nodes, accessories=()):
		self.nodes = nodes
		self._accessories = set(accessories)

	def is_accessory(self, item):
		return item in self._accessories


def _node(
	node_id,
	*,
	kind="production",
	stage="Stage",
	item="Vest-Black-L",
	item_group="Products",
	voucher_type="YRP Goods Received Note",
	uom="Pieces",
	qty=10.0,
	value=0.0,
	own=None,
	children=None,
	posting="2026-12-01 10:00:00",
	info=None,
):
	return {
		"id": node_id,
		"kind": kind,
		"stage": stage,
		"item": item,
		"item_group": item_group,
		"voucher_type": voucher_type,
		"uom": uom,
		"qty": qty,
		"value": value,
		"own": dict(own or {}),
		"children": list(children or []),
		"posting": posting,
		"info": dict(info or {}),
	}


def _totals_by_key(actuals):
	return {line["key"]: line["total"] for line in actuals["lines"]}


class TestBudgetActualSplit(TestCase):
	def test_cloth_vs_garment_processes_decided_by_output_item_not_process_name(self):
		# Opaque process names ("Alpha", "Beta", "Gamma") prove classification uses item data only.
		reader = _StubReader(
			{
				"Yarn-25s": "Yarn-25s",
				"Cloth-Black": "Cloth-25s",
				"Vest-Panel-L": "Vest",
				"Vest-Black-L": "Vest",
				"Poly-Bag-1": "Poly Bag",
			}
		)
		nodes = {
			"YARN": _node(
				"YARN",
				kind="purchase",
				stage="Purchase",
				item="Yarn-25s",
				item_group="M_Purchase - Yarn",
				value=210.0,
				own={"material": 200.0, "pi": 10.0},
				posting="2026-11-01 09:00:00",
			),
			"CLOTH_PROC": _node(
				"CLOTH_PROC",
				stage="Alpha",
				item="Cloth-Black",
				item_group="Purchase - Cloth",
				value=275.0,
				own={"process": 50.0, "freight": 5.0, "pi": 10.0},
				children=[{"id": "YARN", "fraction": 1.0, "link": "production"}],
				posting="2026-11-05 09:00:00",
			),
			"ACC": _node(
				"ACC",
				kind="purchase",
				stage="Purchase",
				item="Poly-Bag-1",
				item_group="M_Purchase Accessories",
				value=33.0,
				own={"accessories": 30.0, "pi": 3.0},
				posting="2026-11-08 09:00:00",
			),
			"GARMENT_CUT": _node(
				"GARMENT_CUT",
				stage="Beta",
				item="Vest-Panel-L",
				item_group="Products",
				value=315.0,
				own={"process": 25.0, "pi": 15.0},
				children=[{"id": "CLOTH_PROC", "fraction": 1.0, "link": "production"}],
				posting="2026-11-10 09:00:00",
			),
			"GARMENT_PACK": _node(
				"GARMENT_PACK",
				stage="Gamma",
				item="Vest-Black-L",
				item_group="Products",
				qty=10.0,
				value=428.0,
				own={"process": 70.0, "wo_close": 10.0},
				children=[
					{"id": "GARMENT_CUT", "fraction": 1.0, "link": "production"},
					{"id": "ACC", "fraction": 1.0, "link": "production"},
				],
				posting="2026-11-15 09:00:00",
			),
		}
		graph = _StubGraph(nodes, accessories={"Poly-Bag-1"})
		actuals = build_budget_actuals(
			graph, reader, "Vest", ["GARMENT_PACK"], is_packing=True, packing_processes={"Gamma"}
		)
		totals = _totals_by_key(actuals)

		self.assertTrue(actuals["available"])
		self.assertTrue(actuals["is_packing"])
		self.assertEqual(actuals["piece_reason"], "")
		self.assertEqual(
			[(line["key"], line["label"]) for line in actuals["lines"]],
			[
				("cloth", "Cloth"),
				("cmt", "CMT"),
				("trims", "Trims"),
				("packing_materials", "Packing materials"),
				("not_assigned", "Not assigned"),
			],
		)
		self.assertAlmostEqual(actuals["qty"], 10.0)
		self.assertAlmostEqual(totals["cloth"], 275.0)
		self.assertAlmostEqual(totals["cmt"], 120.0)
		self.assertAlmostEqual(totals["trims"], 0.0)
		self.assertAlmostEqual(totals["packing_materials"], 33.0)
		self.assertAlmostEqual(totals["not_assigned"], 0.0)
		self.assertAlmostEqual(sum(totals.values()), 428.0)

	def test_wo_close_splits_cloth_accessory_pre_cutting_and_mixed_panel(self):
		reader = _StubReader(
			{
				"Cloth-26": "Cloth-25s",
				"Yarn-Excess": "Yarn-25s",
				"Box-1": "Top Box",
				"Vest-Panel": "Vest",
				"Vest-L": "Vest",
			}
		)
		nodes = {
			"RECO_CLOTH": _node(
				"RECO_CLOTH",
				kind="reconciliation",
				stage="Stock Reconciliation",
				item="Cloth-26",
				item_group="Purchase - Cloth",
				voucher_type="YRP Stock Reconciliation",
				value=300.0,
				own={"unattributed_leaf": 300.0},
			),
			"PRE_CUT_WO_LEAF": _node(
				"PRE_CUT_WO_LEAF",
				kind="purchase",
				stage="Purchase",
				item="Yarn-Excess",
				item_group="M_Purchase - Yarn",
				value=12.0,
				own={"material": 12.0},
			),
			"PRE_CUT": _node(
				"PRE_CUT",
				stage="Knitting",
				item="Cloth-26",
				item_group="Purchase - Cloth",
				value=322.0,
				own={"process": 10.0},
				children=[
					{"id": "RECO_CLOTH", "fraction": 1.0, "link": "production"},
					{"id": "PRE_CUT_WO_LEAF", "fraction": 1.0, "link": "wo_close"},
				],
			),
			"WO_CLOTH": _node(
				"WO_CLOTH",
				kind="reconciliation",
				stage="Stock Reconciliation",
				item="Cloth-26",
				item_group="Purchase - Cloth",
				voucher_type="YRP Stock Reconciliation",
				value=40.0,
				own={"unattributed_leaf": 40.0},
			),
			"WO_ACC": _node(
				"WO_ACC",
				kind="purchase",
				stage="Purchase",
				item="Box-1",
				item_group="M_Purchase Accessories",
				value=25.0,
				own={"accessories": 25.0},
			),
			"WO_PANEL": _node(
				"WO_PANEL",
				stage="Printing",
				item="Vest-Panel",
				item_group="Products",
				value=18.0,
				own={"process": 18.0},
			),
			"ROOT": _node(
				"ROOT",
				stage="Ironing and Packing",
				item="Vest-L",
				item_group="Products",
				qty=10.0,
				value=455.0,
				own={"process": 50.0},
				children=[
					{"id": "PRE_CUT", "fraction": 1.0, "link": "production"},
					{"id": "WO_CLOTH", "fraction": 1.0, "link": "wo_close"},
					{"id": "WO_ACC", "fraction": 1.0, "link": "wo_close"},
					{"id": "WO_PANEL", "fraction": 1.0, "link": "wo_close"},
				],
			),
		}
		graph = _StubGraph(nodes, accessories={"Box-1"})
		actuals = build_budget_actuals(
			graph, reader, "Vest", ["ROOT"], is_packing=True, packing_processes={"Ironing and Packing"}
		)
		totals = _totals_by_key(actuals)

		self.assertAlmostEqual(totals["cloth"], 362.0)
		self.assertAlmostEqual(totals["cmt"], 50.0)
		self.assertAlmostEqual(totals["trims"], 0.0)
		self.assertAlmostEqual(totals["packing_materials"], 25.0)
		self.assertAlmostEqual(totals["not_assigned"], 18.0)
		self.assertAlmostEqual(sum(totals.values()), 455.0)
		cloth_line = next(line for line in actuals["lines"] if line["key"] == "cloth")
		self.assertIn("Stock Reconciliation", cloth_line["subnote"])

	def test_non_cloth_reconciliation_garment_receipt_and_residuals_go_to_not_assigned(self):
		reader = _StubReader({"Vest-L": "Vest", "Sticker-1": "Sticker"})
		nodes = {
			"GARMENT_MR": _node(
				"GARMENT_MR",
				kind="stock_entry",
				stage="Stock Entry receipt",
				item="Vest-L",
				item_group="Products",
				voucher_type="YRP Stock Entry",
				value=100.0,
				own={"material": 100.0},
			),
			"ACC_RECO": _node(
				"ACC_RECO",
				kind="reconciliation",
				stage="Stock Reconciliation",
				item="Sticker-1",
				item_group="M_Sticker",
				voucher_type="YRP Stock Reconciliation",
				value=20.0,
				own={"unattributed_leaf": 20.0},
			),
			"MISSING": _node(
				"MISSING",
				kind="missing",
				stage="Lineage missing",
				item="Vest-L",
				item_group="Products",
				value=30.0,
				own={"unattributed_leaf": 30.0},
			),
			"ROOT": _node(
				"ROOT",
				stage="Packing",
				item="Vest-L",
				item_group="Products",
				qty=5.0,
				value=170.0,
				own={"process": 15.0, "pending": 3.0, "unexplained": 2.0},
				children=[
					{"id": "GARMENT_MR", "fraction": 1.0, "link": "production"},
					{"id": "ACC_RECO", "fraction": 1.0, "link": "production"},
					{"id": "MISSING", "fraction": 1.0, "link": "production"},
				],
			),
		}
		graph = _StubGraph(nodes, accessories={"Sticker-1"})
		actuals = build_budget_actuals(
			graph, reader, "Vest", ["ROOT"], is_packing=True, packing_processes={"Packing"}
		)
		totals = _totals_by_key(actuals)

		self.assertAlmostEqual(totals["cloth"], 0.0)
		self.assertAlmostEqual(totals["cmt"], 15.0)
		self.assertAlmostEqual(totals["trims"], 0.0)
		self.assertAlmostEqual(totals["packing_materials"], 0.0)
		self.assertAlmostEqual(totals["not_assigned"], 155.0)
		self.assertAlmostEqual(sum(totals.values()), 170.0)

	def test_fails_loudly_when_lines_do_not_match_ledger_value(self):
		graph = _StubGraph({"ROOT": _node("ROOT", value=500.0, own={"process": 100.0})})
		with self.assertRaises(frappe.ValidationError):
			build_budget_actuals(graph, _StubReader(), "Vest", ["ROOT"], is_packing=True, packing_processes=set())

	def test_dag_weight_accumulation_handles_shared_diamond_and_multi_consumer_accessories(self):
		# 24-level diamond has 2^24 (>16M) paths; topological weight accumulation processes each node once.
		reader = _StubReader({"Cloth-1": "Cloth", "Label-1": "Label", "Vest-L": "Vest"})
		nodes = {
			"LEAF_CLOTH": _node(
				"LEAF_CLOTH",
				kind="purchase",
				stage="Purchase",
				item="Cloth-1",
				item_group="Purchase - Cloth",
				value=1000.0,
				own={"material": 1000.0},
			),
			"SHARED_ACC": _node(
				"SHARED_ACC",
				kind="purchase",
				stage="Purchase",
				item="Label-1",
				item_group="M_Purchase Accessories",
				value=100.0,
				own={"accessories": 100.0},
			),
		}
		prev_left, prev_right = "LEAF_CLOTH", "LEAF_CLOTH"
		for level in range(24):
			left = f"L{level}"
			right = f"R{level}"
			children = (
				[{"id": "LEAF_CLOTH", "fraction": 0.5, "link": "production"}]
				if level == 0
				else [
					{"id": prev_left, "fraction": 0.5, "link": "production"},
					{"id": prev_right, "fraction": 0.5, "link": "production"},
				]
			)
			nodes[left] = _node(left, stage=f"Step{level}", item="Vest-L", value=500.0, children=children)
			nodes[right] = _node(right, stage=f"Step{level}", item="Vest-L", value=500.0, children=children)
			prev_left, prev_right = left, right

		nodes["STITCH"] = _node(
			"STITCH",
			stage="Stitching",
			item="Vest-L",
			value=1080.0,
			own={"process": 40.0},
			children=[
				{"id": prev_left, "fraction": 1.0, "link": "production"},
				{"id": prev_right, "fraction": 1.0, "link": "production"},
				{"id": "SHARED_ACC", "fraction": 0.4, "link": "production"},
			],
		)
		nodes["PACK"] = _node(
			"PACK",
			stage="Packing",
			item="Vest-L",
			qty=10.0,
			value=1160.0,
			own={"process": 20.0},
			children=[
				{"id": "STITCH", "fraction": 1.0, "link": "production"},
				{"id": "SHARED_ACC", "fraction": 0.6, "link": "production"},
			],
		)
		graph = _StubGraph(nodes, accessories={"Label-1"})
		actuals = build_budget_actuals(
			graph, reader, "Vest", ["PACK"], is_packing=True, packing_processes={"Packing"}
		)
		totals = _totals_by_key(actuals)

		self.assertAlmostEqual(totals["cloth"], 1000.0)
		self.assertAlmostEqual(totals["cmt"], 60.0)
		self.assertAlmostEqual(totals["trims"], 40.0)
		self.assertAlmostEqual(totals["packing_materials"], 60.0)
		self.assertAlmostEqual(totals["not_assigned"], 0.0)

		trims_items = {
			item["note"]: item["total"]
			for item in next(line for line in actuals["lines"] if line["key"] == "trims")["items"]
		}
		pack_items = {
			item["note"]: item["total"]
			for item in next(line for line in actuals["lines"] if line["key"] == "packing_materials")["items"]
		}
		self.assertAlmostEqual(trims_items["via Stitching"], 40.0)
		self.assertAlmostEqual(pack_items["via Packing"], 60.0)

	def test_includes_packing_flag_decides_not_process_name_with_single_batched_query(self):
		# "Box Dispatch" has includes_packing=1 (not named Packing); "Packing Prep" has includes_packing=0.
		reader = _StubReader({"Poly-1": "Poly Bag", "Vest-L": "Vest"})
		nodes = {
			"ACC": _node(
				"ACC",
				kind="purchase",
				stage="Purchase",
				item="Poly-1",
				item_group="M_Purchase Accessories",
				value=100.0,
				own={"accessories": 100.0},
			),
			"PREP": _node(
				"PREP",
				stage="Packing Prep",
				item="Vest-L",
				value=55.0,
				own={"process": 25.0},
				children=[{"id": "ACC", "fraction": 0.3, "link": "production"}],
			),
			"FINISH": _node(
				"FINISH",
				stage="Box Dispatch",
				item="Vest-L",
				qty=10.0,
				value=145.0,
				own={"process": 20.0},
				children=[
					{"id": "PREP", "fraction": 1.0, "link": "production"},
					{"id": "ACC", "fraction": 0.7, "link": "production"},
				],
			),
		}
		graph = _StubGraph(nodes, accessories={"Poly-1"})
		with patch("essdee_yrp.valuation_tree.budget.frappe.get_all", return_value=["Box Dispatch"]) as mock_all:
			actuals = build_budget_actuals(graph, reader, "Vest", ["FINISH"], is_packing=True)

		mock_all.assert_called_once_with(
			"YRP Process",
			filters={"name": ["in", ["Box Dispatch", "Packing Prep"]], "includes_packing": 1},
			pluck="name",
		)
		totals = _totals_by_key(actuals)
		self.assertAlmostEqual(totals["trims"], 30.0)
		self.assertAlmostEqual(totals["packing_materials"], 70.0)
		self.assertAlmostEqual(totals["cmt"], 45.0)
		self.assertAlmostEqual(sum(totals.values()), 145.0)

	def test_processed_accessory_pi_rounding_and_transfer_split_by_consuming_work_order(self):
		# Same purchased accessory with PI + rounding passes through transfer and accessory processing,
		# then splits 40% to Stitching (Trims) and 60% to Box Finish (Packing materials).
		reader = _StubReader(
			{
				"Blank-Label": "Woven Label",
				"Printed-Label": "Woven Label",
				"Poly-Bag": "Poly Bag",
				"Vest-L": "Vest",
			}
		)
		nodes = {
			"BLANK_LBL": _node(
				"BLANK_LBL",
				kind="purchase",
				stage="Purchase",
				item="Blank-Label",
				item_group="M_Purchase Accessories",
				value=120.1,
				own={"accessories": 100.0, "pi": 20.0, "rounding": 0.1},
				info={"rounding_category": "accessories"},
			),
			"PROC_LBL": _node(
				"PROC_LBL",
				stage="Label Printing",
				item="Printed-Label",
				item_group="M_Purchase Accessories",
				value=180.1,
				own={"process": 50.0, "pi": 10.0},
				children=[{"id": "BLANK_LBL", "fraction": 1.0, "link": "production"}],
			),
			"POLY_RAW": _node(
				"POLY_RAW",
				kind="purchase",
				stage="Purchase",
				item="Poly-Bag",
				item_group="M_Purchase Accessories",
				value=55.0,
				own={"accessories": 50.0, "pi": 5.0},
			),
			"POLY_XFER": _node(
				"POLY_XFER",
				kind="transfer",
				stage="YRP Stock Entry",
				voucher_type="YRP Stock Entry",
				item="Poly-Bag",
				item_group="M_Purchase Accessories",
				value=55.0,
				children=[{"id": "POLY_RAW", "fraction": 1.0, "link": "transfer"}],
			),
			"STITCH": _node(
				"STITCH",
				stage="Stitching",
				item="Vest-L",
				value=102.04,
				own={"process": 30.0},
				children=[{"id": "PROC_LBL", "fraction": 0.4, "link": "production"}],
			),
			"PACK": _node(
				"PACK",
				stage="Box Finish",
				item="Vest-L",
				qty=10.0,
				value=285.1,
				own={"process": 20.0},
				children=[
					{"id": "STITCH", "fraction": 1.0, "link": "production"},
					{"id": "PROC_LBL", "fraction": 0.6, "link": "production"},
					{"id": "POLY_XFER", "fraction": 1.0, "link": "production"},
				],
			),
		}
		graph = _StubGraph(nodes, accessories={"Blank-Label", "Printed-Label", "Poly-Bag"})
		actuals = build_budget_actuals(
			graph, reader, "Vest", ["PACK"], is_packing=True, packing_processes={"Box Finish"}
		)
		totals = _totals_by_key(actuals)

		# 40% of (100 + 20 + 0.1 + 50 + 10) = 72.04 -> Trims
		self.assertAlmostEqual(totals["trims"], 72.04, places=4)
		# 60% of 180.1 (108.06) + 100% of Poly via transfer (55.0) = 163.06 -> Packing materials
		self.assertAlmostEqual(totals["packing_materials"], 163.06, places=4)
		self.assertAlmostEqual(totals["cmt"], 50.0, places=4)
		self.assertAlmostEqual(totals["not_assigned"], 0.0, places=4)
		self.assertAlmostEqual(sum(totals.values()), 285.1, places=4)

	def test_wo_close_excess_and_material_issue_split_between_trims_and_packing_materials(self):
		# Same accessory issued via Material Issue Stock Entry AND written off as WO close excess
		# on both Stitching (Trims) and Packing (Packing materials).
		reader = _StubReader(
			{"Thread-1": "Thread", "Box-1": "Box", "Tape-1": "Tape", "Vest-L": "Vest"},
			sles={
				"SLE-WO-STITCH": {"voucher_type": "YRP Work Order"},
				"SLE-MI-STITCH": {"voucher_type": "YRP Stock Entry"},
				"SLE-WO-PACK": {"voucher_type": "YRP Work Order"},
				"SLE-MI-PACK": {"voucher_type": "YRP Stock Entry"},
			},
		)
		nodes = {
			"THREAD": _node("THREAD", kind="purchase", stage="Purchase", item="Thread-1", value=12.0, own={"accessories": 12.0}),
			"TAPE_MI_S": _node("TAPE_MI_S", kind="purchase", stage="Purchase", item="Tape-1", value=8.0, own={"accessories": 8.0}),
			"BOX": _node("BOX", kind="purchase", stage="Purchase", item="Box-1", value=25.0, own={"accessories": 25.0}),
			"TAPE_MI_P": _node("TAPE_MI_P", kind="purchase", stage="Purchase", item="Tape-1", value=15.0, own={"accessories": 15.0}),
			"STITCH": _node(
				"STITCH",
				stage="Stitching",
				item="Vest-L",
				value=60.0,
				own={"process": 40.0},
				children=[
					{"id": "THREAD", "fraction": 1.0, "link": "wo_close", "issue": "SLE-WO-STITCH"},
					{"id": "TAPE_MI_S", "fraction": 1.0, "link": "wo_close", "issue": "SLE-MI-STITCH"},
				],
			),
			"PACK": _node(
				"PACK",
				stage="Packing",
				item="Vest-L",
				qty=10.0,
				value=120.0,
				own={"process": 20.0},
				children=[
					{"id": "STITCH", "fraction": 1.0, "link": "production"},
					{"id": "BOX", "fraction": 1.0, "link": "wo_close", "issue": "SLE-WO-PACK"},
					{"id": "TAPE_MI_P", "fraction": 1.0, "link": "wo_close", "issue": "SLE-MI-PACK"},
				],
			),
		}
		graph = _StubGraph(nodes, accessories={"Thread-1", "Box-1", "Tape-1"})
		actuals = build_budget_actuals(
			graph, reader, "Vest", ["PACK"], is_packing=True, packing_processes={"Packing"}
		)
		totals = _totals_by_key(actuals)

		self.assertAlmostEqual(totals["trims"], 20.0)
		self.assertAlmostEqual(totals["packing_materials"], 40.0)
		self.assertAlmostEqual(totals["cmt"], 60.0)
		self.assertAlmostEqual(totals["not_assigned"], 0.0)
		self.assertAlmostEqual(sum(totals.values()), 120.0)

		trims_notes = {
			item["name"]: item["note"]
			for item in next(line for line in actuals["lines"] if line["key"] == "trims")["items"]
		}
		pack_notes = {
			item["name"]: item["note"]
			for item in next(line for line in actuals["lines"] if line["key"] == "packing_materials")["items"]
		}
		self.assertEqual(trims_notes["Stitching WO close — Tape"], "Material issue on WO close")
		self.assertEqual(trims_notes["Stitching WO close — Thread"], "Excess accessory consumed on WO close")
		self.assertEqual(pack_notes["Packing WO close — Tape"], "Material issue on WO close")
		self.assertEqual(pack_notes["Packing WO close — Box"], "Excess accessory consumed on WO close")


class TestPrePackingPieceResolution(TestCase):
	def test_cutting_panel_root_converts_panels_to_finished_pieces(self):
		reader = _StubReader(
			{
				"Cloth-M": "Cloth",
				"Vest-Front-Blue-M": "Vest",
				"Vest-Back-Blue-M": "Vest",
				"Vest-Pouch-Blue-M": "Vest",
			}
		)
		nodes = {
			"CLOTH": _node("CLOTH", kind="purchase", stage="Purchase", item="Cloth-M", item_group="Purchase - Cloth", value=600.0, own={"material": 600.0}),
			"P1": _node("P1", stage="Cutting", item="Vest-Front-Blue-M", qty=100.0, value=250.0, own={"process": 50.0}, children=[{"id": "CLOTH", "fraction": 1 / 3, "link": "production"}]),
			"P2": _node("P2", stage="Cutting", item="Vest-Back-Blue-M", qty=100.0, value=250.0, own={"process": 50.0}, children=[{"id": "CLOTH", "fraction": 1 / 3, "link": "production"}]),
			"P3": _node("P3", stage="Cutting", item="Vest-Pouch-Blue-M", qty=100.0, value=250.0, own={"process": 50.0}, children=[{"id": "CLOTH", "fraction": 1 / 3, "link": "production"}]),
		}
		attrs = {
			"Vest-Front-Blue-M": {"Panel": "Front", "Colour": "Blue", "Size": "M", "Stage": "Cut"},
			"Vest-Back-Blue-M": {"Panel": "Back", "Colour": "Blue", "Size": "M", "Stage": "Cut"},
			"Vest-Pouch-Blue-M": {"Panel": "Pouch", "Colour": "Blue", "Size": "M", "Stage": "Cut"},
		}
		spec = {"is_set_item": False, "panel_attr": "Panel", "set_attr": "", "panels": {"Front": 1, "Back": 1, "Pouch": 1}, "panel_parts": {}, "set_parts": []}
		actuals = build_budget_actuals(
			_StubGraph(nodes),
			reader,
			"Vest",
			["P1", "P2", "P3"],
			is_packing=False,
			root_stage="Cutting",
			ipd_spec=spec,
			variant_attrs=attrs,
			packing_processes=set(),
		)
		self.assertTrue(actuals["available"])
		self.assertFalse(actuals["is_packing"])
		self.assertEqual(actuals["stage"], "Cutting")
		self.assertEqual(actuals["piece_reason"], "")
		self.assertAlmostEqual(actuals["qty"], 100.0)
		self.assertAlmostEqual(actuals["raw_qty"], 300.0)
		self.assertIn("300 panels", actuals["piece_basis"])
		totals = _totals_by_key(actuals)
		self.assertAlmostEqual(totals["cloth"], 600.0)
		self.assertAlmostEqual(totals["cmt"], 150.0)

	def test_partial_or_unbalanced_panel_stage_returns_totals_only_without_guessing(self):
		reader = _StubReader({"Vest-Front-Blue-M": "Vest", "Vest-Back-Blue-M": "Vest"})
		nodes = {
			"P1": _node("P1", stage="Cutting", item="Vest-Front-Blue-M", qty=100.0, value=200.0, own={"process": 200.0}),
			"P2": _node("P2", stage="Cutting", item="Vest-Back-Blue-M", qty=40.0, value=80.0, own={"process": 80.0}),
		}
		attrs = {
			"Vest-Front-Blue-M": {"Panel": "Front", "Colour": "Blue", "Size": "M"},
			"Vest-Back-Blue-M": {"Panel": "Back", "Colour": "Blue", "Size": "M"},
		}
		spec = {"is_set_item": False, "panel_attr": "Panel", "set_attr": "", "panels": {"Front": 1, "Back": 1}, "panel_parts": {}, "set_parts": []}
		actuals = build_budget_actuals(
			_StubGraph(nodes),
			reader,
			"Vest",
			["P1", "P2"],
			is_packing=False,
			root_stage="Cutting",
			ipd_spec=spec,
			variant_attrs=attrs,
			packing_processes=set(),
		)
		self.assertIsNone(actuals["qty"])
		self.assertIn("unevenly received", actuals["piece_reason"])
		self.assertAlmostEqual(_totals_by_key(actuals)["cmt"], 280.0)

		# Missing panel altogether (e.g. Fusing only ran on Back)
		only_one = build_budget_actuals(
			_StubGraph({"P1": nodes["P1"]}),
			reader,
			"Vest",
			["P1"],
			is_packing=False,
			root_stage="Bottom Fusing",
			ipd_spec=spec,
			variant_attrs=attrs,
			packing_processes=set(),
		)
		self.assertIsNone(only_one["qty"])
		self.assertIn("1 of 2 IPD panels", only_one["piece_reason"])

	def test_stitching_garment_and_set_item_roots(self):
		# Non-set Stitching: garment pieces directly
		reader = _StubReader({"Vest-Blue-M": "Vest"})
		nodes = {"S1": _node("S1", stage="Stitching", item="Vest-Blue-M", qty=50.0, value=500.0, own={"process": 500.0})}
		non_set = build_budget_actuals(
			_StubGraph(nodes),
			reader,
			"Vest",
			["S1"],
			is_packing=False,
			root_stage="Stitching",
			ipd_spec={"is_set_item": False, "panel_attr": "Panel", "set_attr": "", "panels": {"Front": 1}, "panel_parts": {}, "set_parts": []},
			variant_attrs={"Vest-Blue-M": {"Colour": "Blue", "Size": "M", "Stage": "Piece"}},
			packing_processes=set(),
		)
		self.assertEqual(non_set["piece_reason"], "")
		self.assertAlmostEqual(non_set["qty"], 50.0)

		# Set item Stitching with Top (White) + Bottom (Olive), balanced per size -> 50 sets
		set_reader = _StubReader({"Set-Top-White-M": "Set", "Set-Bottom-Olive-M": "Set"})
		set_nodes = {
			"T": _node("T", stage="Stitching", item="Set-Top-White-M", qty=50.0, value=300.0, own={"process": 300.0}),
			"B": _node("B", stage="Stitching", item="Set-Bottom-Olive-M", qty=50.0, value=250.0, own={"process": 250.0}),
		}
		set_attrs = {
			"Set-Top-White-M": {"Part": "Top", "Colour": "White", "Size": "M", "Stage": "Piece"},
			"Set-Bottom-Olive-M": {"Part": "Bottom", "Colour": "Olive", "Size": "M", "Stage": "Piece"},
		}
		set_spec = {
			"is_set_item": True,
			"panel_attr": "Panel",
			"set_attr": "Part",
			"panels": {"Top Front": 1, "Bottom Front": 1},
			"panel_parts": {"Top Front": "Top", "Bottom Front": "Bottom"},
			"set_parts": ["Bottom", "Top"],
		}
		set_res = build_budget_actuals(
			_StubGraph(set_nodes),
			set_reader,
			"Set",
			["T", "B"],
			is_packing=False,
			root_stage="Stitching",
			ipd_spec=set_spec,
			variant_attrs=set_attrs,
			packing_processes=set(),
		)
		self.assertEqual(set_res["piece_reason"], "")
		self.assertAlmostEqual(set_res["qty"], 50.0)
		self.assertIn("2 parts/set", set_res["piece_basis"])

	def test_pre_cutting_cloth_stage_in_kg_returns_lot_totals_only(self):
		reader = _StubReader({"Cloth-Dyed": "Cloth"})
		nodes = {
			"DYE": _node(
				"DYE",
				stage="Dyeing",
				item="Cloth-Dyed",
				item_group="Purchase - Cloth",
				uom="Kg",
				qty=120.5,
				value=48200.0,
				own={"process": 48200.0},
			)
		}
		actuals = build_budget_actuals(
			_StubGraph(nodes),
			reader,
			"Vest",
			["DYE"],
			is_packing=False,
			root_stage="Dyeing",
			variant_attrs={},
			packing_processes=set(),
		)
		self.assertTrue(actuals["available"])
		self.assertIsNone(actuals["qty"])
		self.assertIn("Kg", actuals["piece_reason"])
		self.assertAlmostEqual(_totals_by_key(actuals)["cloth"], 48200.0)


class TestBudgetSheetSelection(TestCase):
	def test_map_budget_lines_moves_print_trims_to_cmt_and_keeps_total_unchanged(self):
		# F0826-34 production sheet: Print Front (6.0) + Print Back (3.5) move to CMT.
		mapped = map_budget_lines(
			{
				"total_qty": 12492,
				"total_cloth_value": 449845.0,
				"total_cmt": 12.5,
				"trims_total": 9.5,
				"packing_materials_total": 7.64,
			},
			trims_rows=[
				{"costing_name": "Print Front", "cost": 6.0},
				{"costing_name": "Print Back", "cost": 3.5},
			],
		)
		self.assertAlmostEqual(mapped["cloth"], 449845.0 / 12492)
		self.assertAlmostEqual(mapped["cmt"], 22.0)
		self.assertAlmostEqual(mapped["trims"], 0.0)
		self.assertAlmostEqual(mapped["packing_materials"], 7.64)
		self.assertNotIn("accessories", mapped)
		self.assertAlmostEqual(mapped["total"], 449845.0 / 12492 + 29.64)
		self.assertEqual([r["name"] for r in mapped["print_rows"]], ["Print Front", "Print Back"])
		self.assertAlmostEqual(mapped["print_in_trims"], 9.5)
		self.assertAlmostEqual(mapped["trims_total"], 9.5)

		# When trims rows do not add up to trims_total, the discrepancy stays in Trims so total never changes.
		mismatch = map_budget_lines(
			{
				"total_qty": 1000,
				"total_cloth_value": 30000.0,
				"total_cmt": 10.0,
				"trims_total": 10.0,
				"packing_materials_total": 5.0,
			},
			trims_rows=[
				{"costing_name": "Screen PRINTING", "cost": 4.0},
				{"costing_name": "Woven Label", "cost": 3.0},
			],
		)
		self.assertAlmostEqual(mismatch["cmt"], 14.0)
		self.assertAlmostEqual(mismatch["trims"], 6.0)  # 10 - 4; 3.0 discrepancy kept in Trims
		self.assertAlmostEqual(mismatch["packing_materials"], 5.0)
		self.assertAlmostEqual(mismatch["total"], 55.0)  # 30 + 10 + 10 + 5 unchanged

	def test_map_budget_lines_zero_qty(self):
		zero = map_budget_lines(
			{
				"total_qty": 0,
				"total_cloth_value": 1000.0,
				"total_cmt": 12.0,
				"trims_total": 4.0,
				"packing_materials_total": 5.0,
			}
		)
		self.assertIsNone(zero["cloth"])
		self.assertAlmostEqual(zero["cmt"], 12.0)
		self.assertAlmostEqual(zero["trims"], 4.0)
		self.assertAlmostEqual(zero["packing_materials"], 5.0)
		self.assertIsNone(zero["total"])

	def test_get_lot_budget_filters_type_disabled_picks_latest_and_reads_only_trims_child_rows(self):
		latest_row = frappe._dict(
			name="LIP-NEW",
			lot="F0826-34",
			lot_costing_type="Cutting Qty",
			creation="2026-11-30 12:54:29",
			total_qty=12492,
			total_cloth_value=449845.0,
			total_cmt=12.5,
			trims_total=9.5,
			packing_materials_total=7.64,
		)
		trims_rows = [
			frappe._dict(costing_name="Print Front", cost=6.0),
			frappe._dict(costing_name="Print Back", cost=3.5),
		]
		with patch("essdee_yrp.valuation_tree.budget.frappe.get_all", side_effect=[[latest_row], trims_rows]) as mock_all:
			budget = get_lot_budget("F0826-34")
		self.assertEqual(mock_all.call_count, 2)
		sheet_call, trims_call = mock_all.call_args_list
		self.assertEqual(
			sheet_call.kwargs["filters"], {"lot": "F0826-34", "lot_costing_type": "Cutting Qty", "disabled": 0}
		)
		self.assertEqual(sheet_call.kwargs["order_by"], "creation desc, name desc")
		self.assertEqual(sheet_call.kwargs["limit"], 1)
		# Only trims rows are queried; packing_materials print rows are never touched.
		self.assertEqual(
			trims_call.kwargs["filters"],
			{"parent": "LIP-NEW", "parenttype": "SD YRP Lotwise Item Profit", "parentfield": "trims"},
		)
		self.assertEqual(budget["sheet"]["name"], "LIP-NEW")
		self.assertAlmostEqual(budget["lines"]["cmt"], 22.0)
		self.assertAlmostEqual(budget["lines"]["trims"], 0.0)
		self.assertAlmostEqual(budget["lines"]["packing_materials"], 7.64)

	def test_get_lot_budget_returns_none_when_no_matching_sheet(self):
		with patch("essdee_yrp.valuation_tree.budget.frappe.get_all", return_value=[]):
			self.assertIsNone(get_lot_budget("F0926-52"))
