from unittest import TestCase
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp import fabric_source
from essdee_yrp.api.test_cloth_program import _ensure_item
from essdee_yrp.api.work_order import _resolve_variant
from essdee_yrp.fabric_source import (
	fill_from_source_grns,
	get_source_availability,
	get_source_process_options,
	validate_execution_keys,
)


def _row(colour, target):
	return {
		"key": target,
		"input_specs": [
			{
				"item": "Test Cloth",
				"attrs": {"Dia": "32 Dia", "Colour": colour},
				"qty": 1,
			}
		],
		"output_qty": 1,
		"out_attrs": {"Dia": "32 Dia", "Colour": target},
	}


class TestFabricSourceProcesses(TestCase):
	@patch("essdee_yrp.fabric_source.get_fabric_steps")
	def test_only_earlier_steps_are_offered_immediate_first(self, get_steps):
		get_steps.return_value = [
			{"position": 0, "process_name": "Knitting"},
			{"position": 1, "process_name": "White Wash"},
			{"position": 2, "process_name": "Dyeing"},
			{"position": 3, "process_name": "Washing"},
		]
		options = get_source_process_options(frappe._dict(name="Test IPD"), "Washing")
		self.assertEqual(
			[option["process_name"] for option in options],
			["Dyeing", "White Wash", "Knitting"],
		)


class TestExactFabricSourceBuckets(TestCase):
	def test_legacy_tolerance_remains_unchanged(self):
		self.assertEqual(fabric_source.QTY_TOLERANCE, 0.001)

	@patch.object(
		frappe.db,
		"sql",
		side_effect=[
			[frappe._dict(item_variant="CLOTH-32", quantity=10, stock_qty=10)],
			[frappe._dict(item_variant="CLOTH-32", qty=3, stock_qty=3)],
			[frappe._dict(item_variant="CLOTH-32", qty=2, stock_qty=2)],
		],
	)
	@patch.object(frappe.db, "has_column", return_value=True)
	def test_legacy_pool_reserves_submitted_correction_deliverables(self, _has_column, sql):
		availability = get_source_availability(
			lot="LOT-1",
			ipd="IPD-1",
			cloth_item="CLOTH",
			source_process="Knitting",
			source_step="0::Knitting",
			current_process="Dyeing",
			current_work_order="NEW-WO",
		)

		self.assertIn("YRP Work Order Correction", sql.call_args_list[2].args[0])
		self.assertEqual(availability["net"], {"CLOTH-32": 5})

	@patch.object(frappe.db, "add_index")
	def test_exact_source_consumption_query_has_targeted_index(self, add_index):
		from essdee_yrp.patches import add_cloth_source_row_index

		add_cloth_source_row_index.execute()

		add_index.assert_called_once_with(
			"YRP Work Order Deliverables",
			["source_grn_item", "parent"],
			"cloth_source_grn_item",
		)

	def _receipt(self, name, qty, **values):
		return frappe._dict(
			{
				"source_grn": f"GRN-{name}",
				"source_grn_item": name,
				"source_grn_row": 1,
				"source_work_order": "WO-KNIT",
				"source_process": "Knitting",
				"item_variant": "CLOTH-32-GREY",
				"stock_qty": qty,
				"uom": "Kg",
				"received_type": "Accepted",
				"source_warehouse": "Fabric - E",
				"set_combination": "{}",
				"lot": "LOT-1",
				"cloth_execution_version": 1,
				"additional_parameters": {"fabric_execution_key": f"fabric-{name}"},
			},
			**values,
		)

	def _source_bucket_key(self, name):
		return fabric_source._bucket_key(
			name,
			None,
			item_variant="CLOTH-32-GREY",
			received_type="Accepted",
			warehouse="Fabric - E",
			set_combination="{}",
			dimensions={"lot": "LOT-1", "received_type": "Accepted"},
		)

	def test_exact_bucket_separates_source_grn_item_received_type_and_dimensions(self):
		buckets = fabric_source._build_source_buckets(
			[
				self._receipt("ROW-1", 30, batch_no="BATCH-A"),
				self._receipt("ROW-2", 40, batch_no="BATCH-B"),
				self._receipt("ROW-3", 50, received_type="Rejected", batch_no="BATCH-C"),
			],
			[],
			default_received_type="Accepted",
			dimension_fields=["lot", "received_type", "batch_no"],
			physical_knitting_source=True,
		)

		self.assertEqual(len(buckets), 2)
		self.assertEqual(len({row["key"] for row in buckets}), 2)
		self.assertEqual(
			[row["stock_dimensions"]["batch_no"] for row in buckets],
			["BATCH-A", "BATCH-B"],
		)
		self.assertTrue(all(row["received_type"] == "Accepted" for row in buckets))

	@patch.object(frappe.db, "get_single_value", return_value="Accepted")
	@patch.object(frappe.db, "sql")
	def test_inspection_adjustments_group_active_accepted_sles_by_exact_source(
		self, sql, _get_single
	):
		sql.return_value = [
			frappe._dict(source_grn_item="ROW-1", accepted_delta=-7),
			frappe._dict(source_grn_item="ROW-2", accepted_delta=3),
		]

		result = fabric_source._accepted_inspection_adjustments(
			[self._receipt("ROW-1", 10), self._receipt("ROW-2", 10)],
			for_update=True,
		)

		self.assertEqual(result, {"ROW-1": -7, "ROW-2": 3})
		query = sql.call_args.args[0]
		self.assertIn("tabYRP Stock Ledger Entry", query)
		self.assertIn("tabYRP Inspection Entry Item", query)
		self.assertIn("tabYRP Inspection Entry", query)
		self.assertIn("IFNULL(ie.is_converted, 0) = 1", query)
		self.assertIn("IFNULL(sle.is_cancelled, 0) = 0", query)
		self.assertIn("FOR UPDATE", query)
		self.assertEqual(
			sql.call_args.args[1]["source_items"],
			("ROW-1", "ROW-2"),
		)

	@patch.object(frappe.db, "get_single_value", return_value="Accepted")
	@patch.object(frappe.db, "sql", return_value=[])
	def test_inspection_adjustment_preview_is_not_a_locking_read(self, sql, _get_single):
		fabric_source._accepted_inspection_adjustments(
			[self._receipt("ROW-1", 10)],
			for_update=False,
		)

		self.assertNotIn("FOR UPDATE", sql.call_args.args[0])

	def test_effective_accepted_receipts_apply_exact_inspection_deltas(self):
		rows = fabric_source._normalise_accepted_receipts(
			[
				self._receipt("ACCEPTED", 100),
				self._receipt("REJECTED", 40, received_type="Rejected"),
				self._receipt("OTHER", 25, received_type="Oil Mark"),
			],
			{
				"ACCEPTED": -25,
				"REJECTED": 15,
				"OTHER": 0,
			},
			default_received_type="Accepted",
		)

		self.assertEqual(
			[(row.source_grn_item, row.stock_qty, row.received_type) for row in rows],
			[
				("ACCEPTED", 75, "Accepted"),
				("REJECTED", 15, "Accepted"),
			],
		)
		self.assertEqual(
			rows[1].additional_parameters,
			{"fabric_execution_key": "fabric-REJECTED"},
		)

	def test_effective_accepted_receipts_do_not_cross_same_item_source_rows(self):
		rows = fabric_source._normalise_accepted_receipts(
			[self._receipt("ROW-1", 30), self._receipt("ROW-2", 30)],
			{"ROW-1": -30},
			default_received_type="Accepted",
		)

		self.assertEqual(
			[(row.source_grn_item, row.stock_qty) for row in rows],
			[("ROW-2", 30)],
		)

	@patch("essdee_yrp.fabric_source._build_source_buckets", return_value=[])
	@patch("yrp.stock.dimensions.assert_safe_fieldname")
	@patch(
		"yrp.stock.dimensions.get_dimension_fieldnames",
		return_value=["lot", "received_type"],
	)
	@patch.object(frappe.db, "get_single_value")
	@patch.object(frappe.db, "sql")
	def test_prepare_source_pool_uses_ordered_current_reads_after_lot_lock(
		self, sql, get_single, _dimensions, _safe_fieldname, build_buckets
	):
		get_single.side_effect = lambda doctype, fieldname: {
			("YRP Stock Settings", "default_received_type"): "Accepted",
			("SD YRP IPD Settings", "default_knitting_process"): "Knitting",
		}.get((doctype, fieldname))
		receipt = self._receipt("ROW-1", 100)

		def current_reads(query, _values=None, **kwargs):
			if kwargs.get("pluck"):
				return ["GRN-ROW-1"]
			if "tabYRP Goods Received Note Item" in query:
				return [receipt]
			if "tabYRP Work Order Deliverables" in query:
				return []
			return []

		sql.side_effect = current_reads
		with patch.object(frappe, "flags", frappe._dict()):
			fabric_source.prepare_source_pool(
				"LOT-1", "IPD-1", "Knitting", for_update=True
			)
			fabric_source.prepare_source_pool(
				"LOT-1", "IPD-1", "Knitting", for_update=True
			)

		queries = [entry.args[0] for entry in sql.call_args_list]
		self.assertIn("tabSD YRP Lot", queries[0])
		self.assertTrue(all("FOR UPDATE" in query for query in queries))
		grn_query = next(query for query in queries if "SELECT grn.name" in query)
		receipt_query = next(
			query for query in queries if "tabYRP Goods Received Note Item" in query
		)
		inspection_query = next(
			query for query in queries if "tabYRP Inspection Entry Item" in query
		)
		consumption_query = next(
			query for query in queries if "tabYRP Work Order Deliverables" in query
		)
		self.assertIn("ORDER BY grn.name", grn_query)
		self.assertIn("ORDER BY grn.name, item.idx, item.name", receipt_query)
		self.assertIn("GROUP BY iei.ref_docname", inspection_query)
		self.assertIn("ORDER BY item.parent, item.idx, item.name", consumption_query)
		self.assertNotIn("JOIN `tabYRP Work Order` target_wo", consumption_query)
		self.assertIn("item.docstatus", consumption_query)
		self.assertEqual(sum("tabSD YRP Lot" in query for query in queries), 2)
		self.assertEqual(build_buckets.call_count, 2)

	@patch("essdee_yrp.fabric_source._build_source_buckets", return_value=[])
	@patch("yrp.stock.dimensions.assert_safe_fieldname")
	@patch(
		"yrp.stock.dimensions.get_dimension_fieldnames",
		return_value=["received_type"],
	)
	@patch.object(frappe.db, "get_single_value")
	@patch.object(frappe.db, "sql")
	def test_only_keyed_default_received_rows_enter_consumption_lookup(
		self, sql, get_single, _dimensions, _safe_fieldname, _build
	):
		get_single.side_effect = lambda doctype, fieldname: {
			("YRP Stock Settings", "default_received_type"): "Accepted",
			("SD YRP IPD Settings", "default_knitting_process"): "Knitting",
		}.get((doctype, fieldname))
		accepted = self._receipt("ACCEPTED", 10)
		rejected = self._receipt("REJECTED", 10, received_type="Rejected")

		def reads(query, values=None, **kwargs):
			if kwargs.get("pluck"):
				return ["GRN-ACCEPTED", "GRN-REJECTED"]
			if "tabYRP Goods Received Note Item" in query:
				return [accepted, rejected]
			if "tabYRP Work Order Deliverables" in query:
				self.assertEqual(values["source_items"], ("ACCEPTED",))
				return []
			return []

		sql.side_effect = reads
		pool = fabric_source.prepare_source_pool("LOT-1", "IPD-1", "Knitting")

		self.assertEqual([row.source_grn_item for row in pool["rows"]], ["ACCEPTED"])

	@patch("essdee_yrp.fabric_source._conversion_factor", return_value=1)
	def test_submitted_exact_usage_requires_persisted_source_bucket_key(self, _factor):
		with self.assertRaisesRegex(frappe.ValidationError, "source bucket identity"):
			fabric_source._build_source_buckets(
				[self._receipt("ROW-1", 100)],
				[
					frappe._dict(
						source_grn_item="ROW-1",
						item_variant="CLOTH-32-GREY",
						qty=10,
						pending_quantity=0,
						stock_update=10,
						uom="Kg",
						docstatus=1,
					)
				],
				default_received_type="Accepted",
				dimension_fields=["lot", "received_type"],
				physical_knitting_source=True,
			)

	@patch("essdee_yrp.fabric_source._conversion_factor", return_value=1)
	def test_fully_exhausted_historical_rows_are_hidden(self, _factor):
		buckets = fabric_source._build_source_buckets(
			[self._receipt("ROW-1", 100)],
			[
				frappe._dict(
					source_grn_item="ROW-1",
					item_variant="CLOTH-32-GREY",
					qty=100,
					pending_quantity=0,
					stock_update=100,
					uom="Kg",
					docstatus=1,
					additional_parameters={
						"source_bucket_key": self._source_bucket_key("ROW-1")
					},
				)
			],
			default_received_type="Accepted",
			dimension_fields=["lot", "received_type"],
			physical_knitting_source=True,
		)

		self.assertEqual(buckets, [])

	@patch("essdee_yrp.fabric_source._conversion_factor", return_value=1)
	def test_draft_work_orders_do_not_reserve_but_submitted_dispatch_is_deducted(self, _factor):
		buckets = fabric_source._build_source_buckets(
			[self._receipt("ROW-1", 100)],
			[
				frappe._dict(
					source_grn_item="ROW-1",
					item_variant="CLOTH-32-GREY",
					qty=80,
					pending_quantity=80,
					stock_update=0,
					uom="Kg",
					docstatus=0,
				),
				frappe._dict(
					source_grn_item="ROW-1",
					item_variant="CLOTH-32-GREY",
					qty=40,
					pending_quantity=25,
					stock_update=15,
					uom="Kg",
					docstatus=1,
					additional_parameters={
						"source_bucket_key": self._source_bucket_key("ROW-1")
					},
				),
			],
			default_received_type="Accepted",
			dimension_fields=["lot", "received_type"],
			physical_knitting_source=True,
		)

		self.assertEqual(buckets[0]["reserved_stock_qty"], 15)
		self.assertEqual(buckets[0]["available_stock_qty"], 85)

	def test_default_received_type_is_the_only_normal_source(self):
		buckets = fabric_source._build_source_buckets(
			[
				self._receipt("ROW-1", 70, received_type="Accepted"),
				self._receipt("ROW-2", 30, received_type="Oil Mark"),
			],
			[],
			default_received_type="Accepted",
			dimension_fields=["received_type"],
			physical_knitting_source=True,
		)

		self.assertEqual(sum(row["received_stock_qty"] for row in buckets), 70)

	def test_actual_dia_carries_through_dyeing_and_identity_washing(self):
		dyeing = fabric_source.project_output_attributes(
			{"Dia": "32", "Colour": "Grey", "GSM": "180"},
			{"Dia": "36", "Colour": "Grey", "GSM": "180"},
			{"Dia": "36", "Colour": "Red", "GSM": "180"},
		)
		washing = fabric_source.project_output_attributes(
			dyeing,
			{"Dia": "36", "Colour": "Red", "GSM": "180"},
			{"Dia": "36", "Colour": "Red", "GSM": "180"},
		)

		self.assertEqual(dyeing, {"Dia": "32", "Colour": "Red", "GSM": "180"})
		self.assertEqual(washing, dyeing)

	def test_source_pool_rejects_changed_item_or_dimension(self):
		bucket = {
			"source_grn": "GRN-1",
			"source_grn_item": "ROW-1",
			"item_variant": "CLOTH-32-GREY",
			"received_type": "Accepted",
			"source_warehouse": "Fabric - E",
			"set_combination": "{}",
			"stock_dimensions": {"lot": "LOT-1", "received_type": "Accepted"},
		}
		for row, message in (
			(
				frappe._dict(
					source_grn="GRN-1",
					source_grn_item="ROW-1",
					item_variant="CLOTH-30-GREY",
					received_type="Accepted",
					lot="LOT-1",
				),
				"Item changed",
			),
			(
				frappe._dict(
					source_grn="GRN-1",
					source_grn_item="ROW-1",
					item_variant="CLOTH-32-GREY",
					received_type="Accepted",
					lot="LOT-2",
				),
				"stock dimension",
			),
		):
			with self.subTest(message=message), self.assertRaisesRegex(
				frappe.ValidationError, message
			):
				fabric_source._validate_source_bucket_identity(
					row, bucket, ["lot", "received_type"]
				)

	@patch("essdee_yrp.fabric_source._conversion_factor", return_value=1)
	def test_submitted_rework_usage_does_not_poison_exact_bucket(self, _factor):
		buckets = fabric_source._build_source_buckets(
			[self._receipt("ROW-1", 100)],
			[frappe._dict(
				parent="REWORK-WO",
				source_grn_item="ROW-1",
				item_variant="CLOTH-32-GREY",
				qty=10,
				pending_quantity=0,
				stock_update=10,
				uom="Kg",
				docstatus=1,
				is_rework=True,
			)],
			default_received_type="Accepted",
			dimension_fields=["lot", "received_type"],
			physical_knitting_source=True,
		)

		self.assertEqual(buckets[0]["available_stock_qty"], 100)

	@patch.object(frappe.db, "sql", return_value=[frappe._dict(name="REWORK-WO", is_rework=1)])
	def test_locked_rework_parent_lookup_is_an_ordered_current_read(self, sql):
		rows = [frappe._dict(
			parent="REWORK-WO",
			docstatus=1,
			qty=10,
			pending_quantity=0,
			stock_update=10,
			additional_parameters={},
		)]

		fabric_source._mark_rework_consumption_rows(rows, for_update=True)

		query = sql.call_args.args[0]
		self.assertIn("ORDER BY name", query)
		self.assertIn("FOR UPDATE", query)
		self.assertTrue(rows[0].is_rework)

class TestFabricSourceFill(TestCase):
	def _fill(self, rows, availability, variants):
		with (
			patch(
				"essdee_yrp.fabric_source.resolve_source_process",
				return_value={
					"value": "0::Knitting",
					"process_name": "Knitting",
					"label": "Knitting",
				},
			),
			patch(
				"essdee_yrp.fabric_source.get_source_availability",
				return_value=availability,
			),
			patch(
				"essdee_yrp.fabric_source._variant_info",
				return_value=variants,
			),
		):
			return fill_from_source_grns(
				rows,
				lot="LOT-1",
				ipd=frappe._dict(name="IPD-1", item="Test Cloth"),
				current_process="Dyeing",
				current_work_order="WO-2",
				source_process="0::Knitting",
			)

	def test_shared_greige_is_not_split_between_final_colours(self):
		rows = [_row("Greige", "Red"), _row("Greige", "Navy")]
		availability = {
			"received": {"Greige-32": 150},
			"reserved": {},
			"net": {"Greige-32": 150},
		}
		variants = {
			"Greige-32": {
				"item": "Test Cloth",
				"attrs": {"Dia": "32 Dia", "Colour": "Greige"},
			},
		}

		self._fill(rows, availability, variants)

		self.assertEqual([row["prefill"] for row in rows], [0, 0])
		self.assertTrue(all(row["source_shared"] for row in rows))
		self.assertEqual([row["source_available"] for row in rows], [150, 150])

	def test_dyed_yarn_knitting_outputs_fill_matching_colours(self):
		rows = [_row("Red", "Red"), _row("Navy", "Navy")]
		availability = {
			"received": {"Red-32": 90, "Navy-32": 60},
			"reserved": {},
			"net": {"Red-32": 90, "Navy-32": 60},
		}
		variants = {
			"Red-32": {
				"item": "Test Cloth",
				"attrs": {"Dia": "32 Dia", "Colour": "Red"},
			},
			"Navy-32": {
				"item": "Test Cloth",
				"attrs": {"Dia": "32 Dia", "Colour": "Navy"},
			},
		}

		self._fill(rows, availability, variants)

		self.assertEqual([row["prefill"] for row in rows], [90, 60])
		self.assertFalse(any(row["source_shared"] for row in rows))

	def test_no_compatible_popup_input_raises(self):
		rows = [_row("Red", "Red")]
		availability = {
			"received": {"Greige-32": 50},
			"reserved": {},
			"net": {"Greige-32": 50},
		}
		variants = {
			"Greige-32": {
				"item": "Test Cloth",
				"attrs": {"Dia": "32 Dia", "Colour": "Greige"},
			},
		}

		with self.assertRaisesRegex(frappe.ValidationError, "no compatible input row"):
			self._fill(rows, availability, variants)

	@patch("essdee_yrp.fabric_source.get_dia_attribute", return_value="Dia")
	def test_legacy_actual_dia_receipt_feeds_its_planned_dia_rows(self, _dia):
		def row(dia, target):
			result = _row("Greige", target)
			result["input_specs"][0]["attrs"]["Dia"] = dia
			result["out_attrs"]["Dia"] = dia
			result["key"] = f"{dia}:{target}"
			result["label"] = f"{dia}: Greige → {target}"
			return result

		rows = [row("24 Dia", "Red"), row("24 Dia", "Navy"), row("32 Dia", "Red")]
		availability = {
			"received": {"Greige-26": 367.5, "Greige-32": 10},
			"reserved": {},
			"net": {"Greige-26": 367.5, "Greige-32": 10},
			"planned_dias": {"Greige-26": ["24 Dia"]},
		}
		variants = {
			"Greige-26": {"item": "Test Cloth", "attrs": {"Dia": "26 Dia", "Colour": "Greige"}},
			"Greige-32": {"item": "Test Cloth", "attrs": {"Dia": "32 Dia", "Colour": "Greige"}},
		}

		result = self._fill(rows, availability, variants)

		self.assertEqual(result["unmatched"], [])
		actual = [qty_row for qty_row in rows if qty_row.get("source_item_variant") == "Greige-26"]
		self.assertEqual(
			[qty_row["label"] for qty_row in actual],
			[
				"26 Dia (actual, for 24 Dia): Greige → Red",
				"26 Dia (actual, for 24 Dia): Greige → Navy",
			],
		)
		self.assertEqual(
			[qty_row["out_attrs"] for qty_row in actual],
			[{"Dia": "26 Dia", "Colour": "Red"}, {"Dia": "26 Dia", "Colour": "Navy"}],
		)
		self.assertEqual([qty_row["in_attrs"] for qty_row in actual], [{"Dia": "26 Dia", "Colour": "Greige"}] * 2)
		self.assertEqual([qty_row["source_available"] for qty_row in actual], [367.5, 367.5])
		self.assertEqual([qty_row["prefill"] for qty_row in actual], [0, 0])
		self.assertEqual([qty_row["matrix_key"] for qty_row in actual], ["24 Dia:Red", "24 Dia:Navy"])
		self.assertEqual(len({qty_row["key"] for qty_row in rows}), len(rows))

class TestExecutionKeyOwnership(TestCase):
	def _work_order(self, version, *, is_rework=0, **keys):
		row = frappe._dict(additional_parameters=frappe.as_json(keys) if keys else None)
		return frappe._dict(
			cloth_execution_version=version, is_rework=is_rework, deliverables=[row], receivables=[]
		)

	def test_item_and_lot_work_order_keeps_its_execution_contract(self):
		validate_execution_keys(self._work_order(0))
		validate_execution_keys(self._work_order(0, f="fabric-1"))

	def test_source_bucket_keys_stay_on_versioned_work_orders(self):
		validate_execution_keys(self._work_order(1, f="fabric-1", s="fabric-source-1"))
		with self.assertRaisesRegex(frappe.ValidationError, "legacy Work Order"):
			validate_execution_keys(self._work_order(0, f="fabric-1", s="fabric-source-1"))

	def test_keyed_rows_cannot_become_rework(self):
		with self.assertRaisesRegex(frappe.ValidationError, "Rework"):
			validate_execution_keys(self._work_order(0, is_rework=1, f="fabric-1"))


class TestFabricSourceTransactions(IntegrationTestCase):
	"""Real parent/child transaction rows exercise the production SQL contract."""

	def _work_order(self, name, process, item, docstatus, source=None):
		doc = frappe.new_doc("YRP Work Order")
		doc.name = name
		doc.docstatus = docstatus
		doc.process_name = process
		doc.item = item
		doc.lot = self.lot
		doc.production_detail = self.ipd
		if source:
			doc.fabric_source_process = source
			doc.fabric_source_process_step = f"0::{source}"
		doc.db_insert()
		return doc

	def _source_receipt(self, suffix, qty, *, is_rework=0, is_return=0):
		wo = self._work_order(f"_Test Source WO {suffix}", "Knitting", self.item, 1)
		receivable = frappe.new_doc("YRP Work Order Receivables")
		receivable.name = f"_Test Source WOR {suffix}"
		receivable.parent = wo.name
		receivable.parenttype = "YRP Work Order"
		receivable.parentfield = "receivables"
		receivable.item_variant = self.variant
		receivable.qty = qty
		receivable.uom = "Kg"
		receivable.db_insert()

		grn = frappe.new_doc("YRP Goods Received Note")
		grn.name = f"_Test Source GRN {suffix}"
		grn.docstatus = 1
		grn.against = "YRP Work Order"
		grn.against_id = wo.name
		grn.is_rework = is_rework
		grn.is_return = is_return
		grn.db_insert()

		item = frappe.new_doc("YRP Goods Received Note Item")
		item.name = f"_Test Source GRNI {suffix}"
		item.parent = grn.name
		item.parenttype = "YRP Goods Received Note"
		item.parentfield = "items"
		item.item_variant = self.variant
		item.quantity = qty
		item.stock_qty = qty
		item.uom = "Kg"
		item.ref_doctype = "YRP Work Order Receivables"
		item.ref_docname = receivable.name
		item.db_insert()
		return grn

	def setUp(self):
		suffix = frappe.generate_hash(length=8)
		self.item = _ensure_item(f"_Test Source Cloth {suffix}")
		self.variant = _resolve_variant(self.item, {})
		self.lot = f"_Test Source Lot {suffix}"
		self.ipd = f"_Test Source IPD {suffix}"
		self.current = f"_Test Current WO {suffix}"
		self.suffix = suffix

	def test_submitted_grns_minus_same_source_work_order_reservations(self):
		self._source_receipt(self.suffix, 100)
		# Rework output is still physical input for a later process and therefore
		# remains selectable; only Lot-level cumulative counting was removed.
		self._source_receipt(f"{self.suffix}-RW", 20, is_rework=1)
		# Return GRNs are not positive source availability.
		self._source_receipt(f"{self.suffix}-RET", 10, is_return=1)

		target = self._work_order(
			f"_Test Reserved WO {self.suffix}",
			"Dyeing",
			self.item,
			0,
			source="Knitting",
		)
		reserved = frappe.new_doc("YRP Work Order Deliverables")
		reserved.name = f"_Test Reserved WOD {self.suffix}"
		reserved.parent = target.name
		reserved.parenttype = "YRP Work Order"
		reserved.parentfield = "deliverables"
		reserved.item_variant = self.variant
		reserved.qty = 35
		reserved.uom = "Kg"
		reserved.is_calculated = 1
		reserved.db_insert()

		# A different downstream process selecting the same Knitting pool must
		# reserve it too; otherwise Dyeing could reuse cloth already allocated to
		# White Wash.
		other_target = self._work_order(
			f"_Test Other Reserved WO {self.suffix}",
			"White Wash",
			self.item,
			0,
			source="Knitting",
		)
		other_reserved = frappe.new_doc("YRP Work Order Deliverables")
		other_reserved.name = f"_Test Other Reserved WOD {self.suffix}"
		other_reserved.parent = other_target.name
		other_reserved.parenttype = "YRP Work Order"
		other_reserved.parentfield = "deliverables"
		other_reserved.item_variant = self.variant
		other_reserved.qty = 25
		other_reserved.uom = "Kg"
		other_reserved.is_calculated = 1
		other_reserved.db_insert()

		# A Work Order consuming the same physical variant from another source
		# process belongs to a different pool and must not reduce Knitting.
		unrelated_target = self._work_order(
			f"_Test Unrelated Reserved WO {self.suffix}",
			"Washing",
			self.item,
			0,
			source="Dyeing",
		)
		unrelated_reserved = frappe.new_doc("YRP Work Order Deliverables")
		unrelated_reserved.name = f"_Test Unrelated Reserved WOD {self.suffix}"
		unrelated_reserved.parent = unrelated_target.name
		unrelated_reserved.parenttype = "YRP Work Order"
		unrelated_reserved.parentfield = "deliverables"
		unrelated_reserved.item_variant = self.variant
		unrelated_reserved.qty = 40
		unrelated_reserved.uom = "Kg"
		unrelated_reserved.is_calculated = 1
		unrelated_reserved.db_insert()

		available = get_source_availability(
			lot=self.lot,
			ipd=self.ipd,
			cloth_item=self.item,
			source_process="Knitting",
			source_step="0::Knitting",
			current_process="Dyeing",
			current_work_order=self.current,
		)
		self.assertEqual(available["received"], {self.variant: 120})
		self.assertEqual(available["reserved"], {self.variant: 60})
		self.assertEqual(available["net"], {self.variant: 60})

		# Cancelling the reserving WO releases the quantity without touching Lot.
		frappe.db.set_value("YRP Work Order", target.name, "docstatus", 2)
		available = get_source_availability(
			lot=self.lot,
			ipd=self.ipd,
			cloth_item=self.item,
			source_process="Knitting",
			source_step="0::Knitting",
			current_process="Dyeing",
			current_work_order=self.current,
		)
		self.assertEqual(available["reserved"], {self.variant: 25})
		self.assertEqual(available["net"], {self.variant: 95})

		frappe.db.set_value("YRP Work Order", other_target.name, "docstatus", 2)
		available = get_source_availability(
			lot=self.lot,
			ipd=self.ipd,
			cloth_item=self.item,
			source_process="Knitting",
			source_step="0::Knitting",
			current_process="Dyeing",
			current_work_order=self.current,
		)
		self.assertEqual(available["net"], {self.variant: 120})

	def test_item_and_lot_pool_counts_versioned_receipts_and_reservations(self):
		source_grn = self._source_receipt(self.suffix, 50)
		frappe.db.set_value("YRP Work Order", source_grn.against_id, "cloth_execution_version", 1)
		target = self._work_order(
			f"_Test Keyed Reserved WO {self.suffix}", "Dyeing", self.item, 1, source="Knitting"
		)
		frappe.db.set_value("YRP Work Order", target.name, "cloth_execution_version", 1)
		reserved = frappe.new_doc("YRP Work Order Deliverables")
		reserved.name = f"_Test Keyed Reserved WOD {self.suffix}"
		reserved.parent = target.name
		reserved.parenttype = "YRP Work Order"
		reserved.parentfield = "deliverables"
		reserved.item_variant = self.variant
		reserved.qty = 20
		reserved.uom = "Kg"
		reserved.is_calculated = 1
		reserved.db_insert()

		available = get_source_availability(
			lot=self.lot,
			ipd=self.ipd,
			cloth_item=self.item,
			source_process="Knitting",
			source_step="0::Knitting",
			current_process="Dyeing",
			current_work_order=self.current,
		)

		self.assertEqual(available["received"], {self.variant: 50})
		self.assertEqual(available["reserved"], {self.variant: 20})
		self.assertEqual(available["net"], {self.variant: 30})


class TestMergedFabricSources(TestCase):
	def test_compatible_multi_fabric_source_summaries_are_combined(self):
		from essdee_yrp.api.work_order import _merge_source_context

		merged = _merge_source_context(
			{
				"value": "0::Knitting",
				"process_name": "Knitting",
				"received": 10,
				"reserved": 2,
				"available": 8,
				"unmatched": ["Variant A"],
			},
			{
				"value": "0::Knitting",
				"process_name": "Knitting",
				"received": 20,
				"reserved": 5,
				"available": 15,
				"unmatched": ["Variant A", "Variant B"],
			},
		)

		self.assertEqual(merged["received"], 30)
		self.assertEqual(merged["reserved"], 7)
		self.assertEqual(merged["available"], 23)
		self.assertEqual(merged["unmatched"], ["Variant A", "Variant B"])

	def test_incompatible_multi_fabric_source_steps_are_rejected(self):
		from essdee_yrp.api.work_order import _merge_source_context

		with self.assertRaisesRegex(
			frappe.ValidationError, "different source-process steps"
		):
			_merge_source_context(
				{"value": "0::Knitting"},
				{"value": "1::Knitting"},
			)

	def test_multi_fabric_merge_is_unavailable_when_either_fabric_has_no_stock(self):
		from essdee_yrp.api.work_order import _merge_source_context

		available = {
			"value": "0::Knitting",
			"received": 10,
			"reserved": 2,
			"available": 8,
		}
		unavailable = {
			"value": "0::Knitting",
			"received": 0,
			"reserved": 0,
			"available": 0,
			"unavailable": True,
		}

		for first, second in (
			(available, unavailable),
			(unavailable, available),
		):
			with self.subTest(first_unavailable=bool(first.get("unavailable"))):
				merged = _merge_source_context(first, second)
				self.assertTrue(merged["unavailable"])
				self.assertEqual(merged["available"], 8)
