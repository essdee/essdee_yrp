import html

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import flt, nowdate
from yrp.stock.dimensions import get_dimension_fieldnames
from yrp.stock.stock_ledger import NegativeStockError

from essdee_yrp import bulk_work_order
from essdee_yrp.api.work_order import (
	calculate_fabric_deliverables,
	get_fabric_deliverable_context,
)
from essdee_yrp.garment_work_order import calculate_garment_work_order, get_garment_work_order_context

GARMENT_PROCESS = "Cutting"
GARMENT_SUPPLIER = "S-0164"
GARMENT_LOTS = ("F0926-51/3", "F1026-57")
SOURCE_LOCATION = "S-0005"
FABRIC_PROCESS = "Knitting"
FABRIC_SUPPLIER = "SPRINT TEXTILE MILLS PVT LTD.,"
FABRIC_ITEM = "30's OE Cloth"
FABRIC_LOTS = ("GY0926-26", "GY0926-25")
FABRIC_QTY = 10


class TestSDYRPBulkWorkOrder(IntegrationTestCase):
	"""Bulk Work Orders reuse the normal Work Order Calculate and Delivery Challan paths."""

	def setUp(self):
		missing = [lot for lot in (*GARMENT_LOTS, *FABRIC_LOTS) if not frappe.db.exists("SD YRP Lot", lot)]
		if missing or not frappe.db.exists("Supplier", SOURCE_LOCATION):
			self.skipTest(f"Local migration data is unavailable: {missing}")
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.db.rollback()

	def test_unsaved_garment_context_matches_the_saved_work_order_context(self):
		lot = GARMENT_LOTS[0]
		row = selection_row(lot, GARMENT_PROCESS)
		work_order = bulk_work_order.new_work_order(garment_header(), row)
		work_order.insert()

		bulk_context = bulk_work_order.get_calculate_context(
			lot, GARMENT_PROCESS, row.item, row.production_detail, GARMENT_SUPPLIER
		)

		self.assertEqual(bulk_context["kind"], bulk_work_order.GARMENT)
		self.assertEqual(bulk_context["context"], get_garment_work_order_context(work_order.name))

	def test_garment_bulk_submit_creates_work_orders_and_challans_like_the_normal_path(self):
		oracle = {lot: normal_garment_result(lot) for lot in GARMENT_LOTS}
		for result in oracle.values():
			receive_stock(result["deliverables"], result["stock_rows"])

		dispatch = {
			"vehicle_no": "TN01AB1234",
			"supplier_document_no": "SUP-DOC-1",
			"comments": "Pack by size",
		}
		bulk = make_bulk(
			{**garment_header(), **dispatch}, [(lot, oracle[lot]["calc_input"]) for lot in GARMENT_LOTS]
		)

		for row in bulk.lots:
			self.assertEqual(row.calc_kind, bulk_work_order.GARMENT)
			self.assertEqual(row.process_cost_status, "Approved")
			self.assertEqual(row.planned_quantity, oracle[row.lot]["planned_quantity"])
			self.assertTrue(row.calc_summary)
		bulk.submit()
		bulk.reload()

		for row in bulk.lots:
			work_order = frappe.get_doc("YRP Work Order", row.work_order)
			self.assertEqual(work_order.docstatus, 1)
			self.assertEqual(work_order.supplier, GARMENT_SUPPLIER)
			self.assertEqual(work_order.delivery_location, SOURCE_LOCATION)
			self.assertEqual(stock_rows(work_order.deliverables), oracle[row.lot]["deliverables"])
			self.assertEqual(stock_rows(work_order.receivables), oracle[row.lot]["receivables"])
			challan = frappe.get_doc("YRP Delivery Challan", row.delivery_challan)
			self.assertEqual((challan.docstatus, challan.work_order), (1, work_order.name))
			self.assertEqual(
				(challan.from_location, challan.from_warehouse), (SOURCE_LOCATION, bulk.source_warehouse)
			)
			self.assertEqual(stock_rows(challan.items), oracle[row.lot]["deliverables"])
			self.assertEqual({field: challan.get(field) for field in dispatch}, dispatch)
			self.assertEqual(row.row_status, bulk_work_order.DC_SUBMITTED)

		bulk.cancel()
		for row in bulk.lots:
			self.assertEqual(
				frappe.db.get_value("YRP Delivery Challan", row.delivery_challan, "docstatus"), 2
			)
			self.assertEqual(frappe.db.get_value("YRP Work Order", row.work_order, "docstatus"), 2)

	def test_stock_short_challan_names_its_lot_and_rolls_the_whole_submit_back(self):
		oracle = {lot: normal_garment_result(lot) for lot in GARMENT_LOTS}
		bulk = make_bulk(garment_header(), [(lot, oracle[lot]["calc_input"]) for lot in GARMENT_LOTS])
		existing = {
			doctype: frappe.db.count(doctype) for doctype in ("YRP Work Order", "YRP Delivery Challan")
		}
		frappe.db.savepoint("bulk_shortage")

		with self.assertRaises(NegativeStockError) as raised:
			bulk.submit()
		frappe.db.rollback(save_point="bulk_shortage")

		message = html.unescape(str(raised.exception))
		self.assertTrue(message.startswith(f"Lot {GARMENT_LOTS[0]}: "), message[:200])
		self.assertIn(next(iter(oracle[GARMENT_LOTS[0]]["deliverables"]))[0], message)
		self.assertEqual({doctype: frappe.db.count(doctype) for doctype in existing}, existing)

	def test_submit_lists_every_uncalculated_row_and_missing_process_cost(self):
		header = {**garment_header(), "supplier": SOURCE_LOCATION}
		bulk = make_bulk(header, [(lot, None) for lot in GARMENT_LOTS])

		with self.assertRaises(frappe.ValidationError) as raised:
			bulk.submit()

		message = str(raised.exception)
		for row in bulk.lots:
			self.assertEqual(row.process_cost_status, "Missing")
			self.assertIn(f"Row {row.idx} (Lot {row.lot}): click Calculate first.", message)
			self.assertIn(f"Row {row.idx} (Lot {row.lot}): no approved Process Cost (Missing).", message)

	def test_process_cost_status_is_approved_pending_or_missing(self):
		lot = GARMENT_LOTS[0]
		bulk = make_bulk({**garment_header(), "supplier": SOURCE_LOCATION}, [(lot, None)])
		self.assertEqual(bulk.lots[0].process_cost_status, "Missing")

		process_cost = draft_process_cost(bulk.lots[0], GARMENT_PROCESS, SOURCE_LOCATION)
		bulk.save()
		self.assertEqual(
			(bulk.lots[0].process_cost, bulk.lots[0].process_cost_status), (process_cost, "Pending")
		)

		bulk.supplier = GARMENT_SUPPLIER
		bulk.save()
		self.assertEqual(bulk.lots[0].process_cost_status, "Approved")

	def test_changing_supplier_clears_the_stored_calculation(self):
		lot = GARMENT_LOTS[0]
		calc_input = normal_garment_result(lot)["calc_input"]
		bulk = make_bulk(garment_header(), [(lot, calc_input)])
		self.assertTrue(bulk.lots[0].calc_input)

		bulk.supplier = SOURCE_LOCATION
		bulk.save()

		self.assertFalse(bulk.lots[0].calc_input)
		self.assertEqual(bulk.lots[0].planned_quantity, 0)

	def test_duplicate_lot_rows_are_rejected(self):
		lot = GARMENT_LOTS[0]
		with self.assertRaises(frappe.ValidationError):
			make_bulk(garment_header(), [(lot, None), (lot, None)])

	def test_fabric_bulk_submit_runs_the_stored_fabric_calculation(self):
		header = {**garment_header(), "process_name": FABRIC_PROCESS, "supplier": FABRIC_SUPPLIER}
		oracle = {lot: normal_fabric_result(lot, header) for lot in FABRIC_LOTS}
		bulk = make_bulk(
			{**header, "submit_delivery_challans": 0},
			[(lot, oracle[lot]["calc_input"]) for lot in FABRIC_LOTS],
			FABRIC_ITEM,
		)
		for row in bulk.lots:
			approve_process_cost(row, FABRIC_PROCESS, FABRIC_SUPPLIER)
		bulk.save()

		self.assertEqual({row.calc_kind for row in bulk.lots}, {bulk_work_order.FABRIC})
		self.assertEqual({row.process_cost_status for row in bulk.lots}, {"Approved"})
		bulk.submit()
		bulk.reload()

		for row in bulk.lots:
			work_order = frappe.get_doc("YRP Work Order", row.work_order)
			self.assertEqual(work_order.docstatus, 1)
			self.assertEqual(stock_rows(work_order.deliverables), oracle[row.lot]["deliverables"])
			self.assertEqual(stock_rows(work_order.receivables), oracle[row.lot]["receivables"])
			self.assertEqual(
				frappe.db.get_value("YRP Delivery Challan", row.delivery_challan, "docstatus"), 0
			)
			self.assertEqual(row.row_status, bulk_work_order.DC_DRAFT)

		challans = [row.delivery_challan for row in bulk.lots]
		bulk.cancel()
		self.assertFalse(frappe.db.exists("YRP Delivery Challan", {"name": ("in", challans)}))
		for row in bulk.lots:
			self.assertEqual(frappe.db.get_value("YRP Work Order", row.work_order, "docstatus"), 2)


def garment_header():
	return {
		"wo_date": nowdate(),
		"supplier": GARMENT_SUPPLIER,
		"process_name": GARMENT_PROCESS,
		"source_location": SOURCE_LOCATION,
		"planned_start_date": nowdate(),
		"planned_end_date": nowdate(),
		"expected_delivery_date": nowdate(),
		"submit_delivery_challans": 1,
	}


def selection_row(lot, process_name, item=None):
	options = bulk_work_order._get_work_order_selection_context(lot, process_name)["options"]
	option = next(option for option in options if not item or option["item"] == item)
	return frappe._dict(lot=lot, item=option["item"], production_detail=option["production_detail"])


def make_bulk(header, rows, item=None):
	bulk = frappe.new_doc("SD YRP Bulk Work Order")
	bulk.update(header)
	for lot, calc_input in rows:
		row = selection_row(lot, header["process_name"], item) if item else {"lot": lot}
		bulk.append("lots", {**row, "calc_input": frappe.as_json(calc_input) if calc_input else None})
	bulk.insert()
	return bulk


def normal_work_order(lot, header, item=None):
	values = frappe._dict(header)
	work_order = bulk_work_order.new_work_order(values, selection_row(lot, values.process_name, item))
	work_order.insert()
	return work_order


def normal_garment_result(lot):
	work_order = normal_work_order(lot, garment_header())
	context = get_garment_work_order_context(work_order.name)
	rows = [{"source_row": row["source_row"], "qty": row["qty"]} for row in context["rows"] if row["qty"] > 0]
	calculate_garment_work_order(work_order.name, rows)
	return oracle_result(work_order.name, {"rows": rows})


def normal_fabric_result(lot, header):
	work_order = normal_work_order(lot, header, FABRIC_ITEM)
	context = get_fabric_deliverable_context(work_order.name)
	rows = [knitting_payload_row(row) for row in context["rows"]]
	calculate_fabric_deliverables(work_order.name, rows)
	return oracle_result(work_order.name, {"rows": rows, "source_process": None})


def knitting_payload_row(row):
	return {
		"fabric_row": row["fabric_row"],
		"colour": None,
		"yarn_qty": None,
		"entries": [
			{
				"key": qty_row["key"],
				"matrix_key": qty_row.get("matrix_key") or qty_row["key"],
				"out_attrs": qty_row["out_attrs"],
				"qty": FABRIC_QTY,
				"colour": qty_row["knit_colour"],
				"inputs": [
					{"key": item["key"], "qty": FABRIC_QTY * flt(item["qty_per_output"])}
					for item in qty_row["knitting_inputs"]
				],
			}
			for qty_row in row["qty_rows"][:2]
		],
	}


def oracle_result(work_order_name, calc_input):
	"""Snapshot a normal calculated Work Order, then delete it so the bulk path starts clean."""
	work_order = frappe.get_doc("YRP Work Order", work_order_name)
	result = {
		"calc_input": calc_input,
		"planned_quantity": bulk_work_order.get_calculation_totals(
			bulk_work_order.FABRIC if "source_process" in calc_input else bulk_work_order.GARMENT, calc_input
		)[1],
		"deliverables": stock_rows(work_order.deliverables),
		"receivables": stock_rows(work_order.receivables),
		"stock_rows": [row.as_dict() for row in work_order.deliverables],
	}
	frappe.delete_doc("YRP Work Order", work_order_name, force=True)
	return result


def stock_rows(rows):
	"""{(item variant, uom): qty} of a deliverable, receivable or challan table."""
	quantities = {}
	for row in rows:
		key = (row.item_variant, row.uom)
		quantities[key] = flt(quantities.get(key, 0) + flt(row.get("qty")), 3)
	return quantities


def receive_stock(deliverables, rows):
	dimension_fields = get_dimension_fieldnames()
	entry = frappe.get_doc(
		{
			"doctype": "YRP Stock Entry",
			"purpose": "Material Receipt",
			"posting_date": nowdate(),
			"to_warehouse": SOURCE_LOCATION,
			"items": [
				{
					"item": row.item_variant,
					"qty": row.qty,
					"rate": 10,
					"uom": row.uom,
					"row_index": index,
					"table_index": 0,
					**{fieldname: row.get(fieldname) for fieldname in dimension_fields if row.get(fieldname)},
				}
				for index, row in enumerate(rows)
			],
		}
	)
	entry.insert(ignore_permissions=True)
	entry.submit()
	return deliverables


def draft_process_cost(row, process_name, supplier):
	process_cost = frappe.get_doc(
		{
			"doctype": "YRP Process Cost",
			"lot": row.lot,
			"process_name": process_name,
			"item": row.item,
			"supplier": supplier,
			"from_date": nowdate(),
			"tax_slab": frappe.db.get_value("YRP Tax Slab", {"enabled": 1}, "name"),
			"process_cost_values": [{"min_order_qty": 0, "price": 1}],
		}
	)
	process_cost.insert()
	return process_cost.name


def approve_process_cost(row, process_name, supplier):
	from frappe.model.workflow import apply_workflow

	name = draft_process_cost(row, process_name, supplier)
	apply_workflow(frappe.get_doc("YRP Process Cost", name), "Submit")
	apply_workflow(frappe.get_doc("YRP Process Cost", name), "Approve")
