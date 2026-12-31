# Copyright (c) 2026, anas@essdee.fit and contributors
# For license information, please see license.txt
"""Unit tests for the ported cloth-demand math (Phase 1 SPLIT). Pure functions
over frappe._dict fakes mirroring the live 437765 (set-item) and AISHWARYA
(Size+Panel) garment-IPD data shapes — no DB writes, no frappe.db.commit()."""

import json

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.fabric_requirement import (
	_aggregate_demand,
	_apply_cloth_allowance,
	_validate_garment_ipd,
	calculate_cloth,
	get_cloth_combination,
	get_fabric_type,
	get_stitching_combination,
	get_unlisted_grid_accessories,
	get_unmapped_accessories,
)
from essdee_yrp.ipd_validations import validate_accessory_fields


def _set_item_garment_ipd():
	"""437765-style set-item garment IPD (Top+Bottom panels, one 60 Dia Main
	Fabric, one Colour). Panel == part so the set-item branch is deterministic."""
	return frappe._dict(
		{
			"stiching_attribute": "Part",
			"packing_attribute": "Colour",
			"set_item_attribute": "Part",
			"is_set_item": 1,
			"is_same_packing_attribute": 0,
			"dependent_attribute": None,
			"cutting_attributes": [frappe._dict(attribute="Part")],
			"cloth_attributes": [frappe._dict(attribute="Part")],
			"accessory_attributes": [],
			"cutting_items_json": json.dumps(
				{
					"attributes": ["Part", "Dia", "Weight"],
					"items": [
						{"Part": "Top", "Dia": "60 Dia", "Weight": 0.263},
						{"Part": "Bottom", "Dia": "60 Dia", "Weight": 0.246},
					],
				}
			),
			"cutting_cloths_json": json.dumps(
				{
					"attributes": ["Part", "Cloth"],
					"items": [
						{"Part": "Top", "Cloth": "Main Fabric"},
						{"Part": "Bottom", "Cloth": "Main Fabric"},
					],
				}
			),
			"cloth_accessory_json": None,
			"accessory_clothtype_json": None,
			"stiching_item_details": [
				frappe._dict(stiching_attribute_value="Top", quantity=1, set_item_attribute_value="Top"),
				frappe._dict(
					stiching_attribute_value="Bottom", quantity=1, set_item_attribute_value="Bottom"
				),
			],
			"stiching_item_combination_details": [
				frappe._dict(
					major_attribute_value="Red", set_item_attribute_value="Top", attribute_value="Red"
				),
				frappe._dict(
					major_attribute_value="Red", set_item_attribute_value="Bottom", attribute_value="Red"
				),
			],
		}
	)


def _set_item_panel_matrix_ipd():
	"""Set item whose Cutting rows were expanded from the panel-wise matrix (Panel x Colour, Part derived)."""
	panels = (("Front", "Top", 1), ("Sleeve", "Top", 2), ("Leg", "Bottom", 1))
	cutting = [
		("Front", "Navy", "Top", "26 Dia", 0.03),
		("Sleeve", "White", "Top", "20 Dia", 0.01),
		("Leg", "Black", "Bottom", "30 Dia", 0.04),
	]
	return frappe._dict(
		{
			"stiching_attribute": "Panel",
			"packing_attribute": "Colour",
			"set_item_attribute": "Part",
			"is_set_item": 1,
			"is_same_packing_attribute": 0,
			"enable_panel_wise_consumption_matrix": 1,
			"panel_wise_consumption_matrix_json": {"schema_version": 4},
			"cutting_attributes": [
				frappe._dict(attribute=name) for name in ("Size", "Panel", "Colour", "Part")
			],
			"cloth_attributes": [frappe._dict(attribute=name) for name in ("Panel", "Part")],
			"accessory_attributes": [],
			"cutting_items_json": {
				"attributes": ["Size", "Panel", "Colour", "Part", "Dia", "Weight"],
				"items": [
					{
						"Size": "S",
						"Panel": panel,
						"Colour": colour,
						"Part": part,
						"Dia": dia,
						"Weight": weight,
					}
					for panel, colour, part, dia, weight in cutting
				],
			},
			"cutting_cloths_json": {
				"attributes": ["Panel", "Part", "Cloth"],
				"items": [
					{"Panel": "Front", "Part": "Top", "Cloth": "MAIN FABRIC"},
					{"Panel": "Sleeve", "Part": "Top", "Cloth": "RIB"},
					{"Panel": "Leg", "Part": "Bottom", "Cloth": "MAIN FABRIC"},
				],
			},
			"cloth_accessory_json": None,
			"accessory_clothtype_json": None,
			"stiching_item_details": [
				frappe._dict(stiching_attribute_value=panel, set_item_attribute_value=part, quantity=quantity)
				for panel, part, quantity in panels
			],
			"stiching_item_combination_details": [
				frappe._dict(
					major_attribute_value="Navy", set_item_attribute_value="Front", attribute_value="Navy"
				),
				frappe._dict(
					major_attribute_value="Navy", set_item_attribute_value="Sleeve", attribute_value="White"
				),
				frappe._dict(
					major_attribute_value="Black", set_item_attribute_value="Leg", attribute_value="Black"
				),
			],
		}
	)


def _aishwarya_garment_ipd():
	"""AISHWARYA-style (Size, Panel)-keyed garment IPD (probe family F4, 33 live
	IPDs): NOT a set item; cutting keyed (Size, Panel) with dia varying BY SIZE
	and BY PANEL within a size; cloths keyed (Panel), every panel -> 'MAIN
	FABRIC'; Pouch is stitched TWICE (stiching_item_details quantity=2)."""
	return frappe._dict(
		{
			"name": "_Test Aishwarya IPD",
			"stiching_attribute": "Panel",
			"packing_attribute": "Colour",
			"set_item_attribute": None,
			"is_set_item": 0,
			"is_same_packing_attribute": 1,
			"dependent_attribute": None,
			"cutting_attributes": [frappe._dict(attribute="Size"), frappe._dict(attribute="Panel")],
			"cloth_attributes": [frappe._dict(attribute="Panel")],
			"accessory_attributes": [],
			"cutting_items_json": json.dumps(
				{
					"attributes": ["Size", "Panel", "Dia", "Weight"],
					"items": [
						{"Size": "75 cm", "Panel": "Front", "Dia": "13 Dia", "Weight": 0.009},
						{"Size": "75 cm", "Panel": "Back", "Dia": "13 Dia", "Weight": 0.008},
						{"Size": "75 cm", "Panel": "Pouch", "Dia": "14 Dia", "Weight": 0.005},
						{"Size": "80 cm", "Panel": "Front", "Dia": "14 Dia", "Weight": 0.010},
						{"Size": "80 cm", "Panel": "Back", "Dia": "14 Dia", "Weight": 0.009},
						{"Size": "80 cm", "Panel": "Pouch", "Dia": "14 Dia", "Weight": 0.005},
					],
				}
			),
			"cutting_cloths_json": json.dumps(
				{
					"attributes": ["Panel", "Cloth"],
					"items": [
						{"Panel": "Front", "Cloth": "MAIN FABRIC"},
						{"Panel": "Back", "Cloth": "MAIN FABRIC"},
						{"Panel": "Pouch", "Cloth": "MAIN FABRIC"},
					],
				}
			),
			"cloth_accessory_json": None,
			"accessory_clothtype_json": None,
			"stiching_item_details": [
				frappe._dict(stiching_attribute_value="Front", quantity=1, set_item_attribute_value=None),
				frappe._dict(stiching_attribute_value="Back", quantity=1, set_item_attribute_value=None),
				frappe._dict(stiching_attribute_value="Pouch", quantity=2, set_item_attribute_value=None),
			],
			"stiching_item_combination_details": [
				frappe._dict(
					major_attribute_value="Navy", set_item_attribute_value="Front", attribute_value="Navy"
				),
				frappe._dict(
					major_attribute_value="Navy", set_item_attribute_value="Back", attribute_value="Navy"
				),
				frappe._dict(
					major_attribute_value="Navy", set_item_attribute_value="Pouch", attribute_value="Navy"
				),
			],
		}
	)


class TestFabricRequirement(IntegrationTestCase):
	def test_cloth_allowance_matches_excel_whole_kg_rounding(self):
		demand = {
			("Thermal Fabric", "22 Dia", "Black"): 12.96,
			("Thermal Fabric", "24 Dia", "Red"): 142.0,
			("Thermal Fabric", "30 Dia", "A Mel"): 46.0,
		}
		self.assertEqual(
			_apply_cloth_allowance(demand, 8.4),
			{
				("Thermal Fabric", "22 Dia", "Black"): 14.0,
				("Thermal Fabric", "24 Dia", "Red"): 154.0,
				("Thermal Fabric", "30 Dia", "A Mel"): 50.0,
			},
		)

	def test_blank_cloth_allowance_preserves_decimal_demand(self):
		demand = {("Thermal Fabric", "24 Dia", "Red"): 141.6}
		self.assertIs(_apply_cloth_allowance(demand, None), demand)

	def test_calculate_cloth_set_item_sums_parts(self):
		ipd = _set_item_garment_ipd()
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		rows = calculate_cloth(ipd, {"Colour": "Red"}, 100, cc, sc)
		self.assertEqual(len(rows), 2)
		self.assertAlmostEqual(sum(r["quantity"] for r in rows), 50.9, places=3)
		self.assertTrue(
			all(
				r["cloth_type"] == "Main Fabric" and r["colour"] == "Red" and r["dia"] == "60 Dia"
				for r in rows
			)
		)

	def test_aggregate_maps_label_to_item_and_reorders_to_dia_colour(self):
		ipd = _set_item_garment_ipd()
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		demand = _aggregate_demand(
			ipd, [({"Colour": "Red"}, 100)], cc, sc, {"Main Fabric": "Polyester Velour Fabric"}
		)
		self.assertEqual(list(demand.keys()), [("Polyester Velour Fabric", "60 Dia", "Red")])
		self.assertAlmostEqual(demand[("Polyester Velour Fabric", "60 Dia", "Red")], 50.9, places=3)

	def test_aggregate_raises_on_unmapped_cloth_label(self):
		# Deliberate deviation from production_api: an unmapped cloth LABEL must
		# RAISE, never silently under-demand (live: UL-34807 SWEAT SHIRT-1's
		# 'Scuba' label with an empty cloth_detail, Lot F0624-48).
		ipd = _set_item_garment_ipd()
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		with self.assertRaises(frappe.ValidationError):
			_aggregate_demand(ipd, [({"Colour": "Red"}, 100)], cc, sc, {})

	def test_calculate_cloth_simple_branch(self):
		ipd = frappe._dict(
			{
				"stiching_attribute": "Part",
				"packing_attribute": "Colour",
				"set_item_attribute": "Part",
				"is_set_item": 0,
				"is_same_packing_attribute": 0,
				"dependent_attribute": None,
				"cutting_attributes": [frappe._dict(attribute="Colour")],
				"cloth_attributes": [frappe._dict(attribute="Colour")],
				"accessory_attributes": [],
				"cutting_items_json": json.dumps(
					{
						"attributes": ["Colour", "Dia", "Weight"],
						"items": [{"Colour": "Red", "Dia": "30 Dia", "Weight": 0.5}],
					}
				),
				"cutting_cloths_json": json.dumps(
					{"attributes": ["Colour", "Cloth"], "items": [{"Colour": "Red", "Cloth": "Main Fabric"}]}
				),
				"cloth_accessory_json": None,
				"accessory_clothtype_json": None,
				"stiching_item_details": [],
				"stiching_item_combination_details": [],
			}
		)
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		rows = calculate_cloth(ipd, {"Colour": "Red"}, 100, cc, sc)
		self.assertEqual(len(rows), 1)
		self.assertEqual(rows[0]["quantity"], 50.0)
		self.assertEqual(
			(rows[0]["cloth_type"], rows[0]["dia"], rows[0]["colour"]), ("Main Fabric", "30 Dia", "Red")
		)

	def test_panel_cutting_never_silently_drops_a_missing_consumption(self):
		ipd = _aishwarya_garment_ipd()
		ipd.cutting_items_json = json.dumps({"attributes": [], "items": []})
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)

		with self.assertRaisesRegex(
			frappe.ValidationError,
			"No Cutting consumption matches combination",
		):
			calculate_cloth(ipd, {"Size": "75 cm", "Colour": "Navy"}, 10, cc, sc)

	def test_aishwarya_size_panel_dia_split_and_pouch_double(self):
		# F4: dia varies by size AND by panel within a size; Pouch counts twice.
		ipd = _aishwarya_garment_ipd()
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		cloth = "40's GL Dyed Fabric New"
		demand = _aggregate_demand(
			ipd,
			[({"Size": "75 cm", "Colour": "Navy"}, 100), ({"Size": "80 cm", "Colour": "Navy"}, 50)],
			cc,
			sc,
			{"MAIN FABRIC": cloth},
		)
		self.assertEqual(set(demand.keys()), {(cloth, "13 Dia", "Navy"), (cloth, "14 Dia", "Navy")})
		# 13 Dia: 75 cm Front+Back = (0.009 + 0.008) * 100
		self.assertAlmostEqual(demand[(cloth, "13 Dia", "Navy")], 1.7, places=3)
		# 14 Dia: 75 cm Pouch x2 + 80 cm Front+Back + 80 cm Pouch x2
		#         = 0.005*2*100 + (0.010 + 0.009)*50 + 0.005*2*50
		self.assertAlmostEqual(demand[(cloth, "14 Dia", "Navy")], 2.45, places=3)

	def test_colour_keyed_cloth_mapping_under_panel_cutting(self):
		# The PRINT O.E-1 exception: cloths keyed by (Colour) while cutting stays
		# keyed (Size, Panel).
		ipd = _aishwarya_garment_ipd()
		ipd.cloth_attributes = [frappe._dict(attribute="Colour")]
		ipd.cutting_cloths_json = json.dumps(
			{"attributes": ["Colour", "Cloth"], "items": [{"Colour": "Navy", "Cloth": "MAIN FABRIC"}]}
		)
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		rows = calculate_cloth(ipd, {"Size": "75 cm", "Colour": "Navy"}, 10, cc, sc)
		self.assertEqual(len(rows), 3)
		self.assertTrue(all(r["cloth_type"] == "MAIN FABRIC" for r in rows))

	def test_schema_two_cutting_uses_each_panels_fabric_colour(self):
		ipd = _aishwarya_garment_ipd()
		ipd.enable_panel_wise_consumption_matrix = 1
		ipd.panel_wise_consumption_matrix_json = {"schema_version": 2}
		ipd.cutting_attributes = [
			frappe._dict(attribute="Size"),
			frappe._dict(attribute="Panel"),
			frappe._dict(attribute="Colour"),
		]
		ipd.cloth_attributes = [
			frappe._dict(attribute="Panel"),
			frappe._dict(attribute="Colour"),
		]
		ipd.cutting_items_json = json.dumps(
			{
				"attributes": ["Size", "Panel", "Colour", "Dia", "Weight"],
				"items": [
					{"Size": "75 cm", "Panel": "Front", "Colour": "Navy", "Dia": "13 Dia", "Weight": 0.009},
					{"Size": "75 cm", "Panel": "Back", "Colour": "Navy", "Dia": "13 Dia", "Weight": 0.008},
					{"Size": "75 cm", "Panel": "Pouch", "Colour": "Red", "Dia": "14 Dia", "Weight": 0.005},
				],
			}
		)
		ipd.cutting_cloths_json = json.dumps(
			{
				"attributes": ["Panel", "Colour", "Cloth"],
				"items": [
					{"Panel": "Front", "Colour": "Navy", "Cloth": "MAIN FABRIC"},
					{"Panel": "Back", "Colour": "Navy", "Cloth": "MAIN FABRIC"},
					{"Panel": "Pouch", "Colour": "Red", "Cloth": "CONTRAST FABRIC"},
				],
			}
		)
		ipd.stiching_item_combination_details[-1].attribute_value = "Red"

		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		rows = calculate_cloth(ipd, {"Size": "75 cm", "Colour": "Navy"}, 100, cc, sc)

		self.assertEqual([row["colour"] for row in rows], ["Navy", "Navy", "Red"])
		self.assertEqual(
			[row["cloth_type"] for row in rows],
			["MAIN FABRIC", "MAIN FABRIC", "CONTRAST FABRIC"],
		)
		for row, expected in zip(rows, [0.9, 0.8, 1.0], strict=False):
			self.assertAlmostEqual(row["quantity"], expected, places=6)

	def test_set_item_panel_matrix_demand_uses_the_part_panels_only(self):
		ipd = _set_item_panel_matrix_ipd()
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)

		top = calculate_cloth(ipd, {"Size": "S", "Colour": "Navy", "Part": "Top"}, 100, cc, sc)
		bottom = calculate_cloth(ipd, {"Size": "S", "Colour": "Black", "Part": "Bottom"}, 100, cc, sc)

		self.assertEqual(
			[(row["colour"], row["cloth_type"], row["dia"]) for row in top],
			[("Navy", "MAIN FABRIC", "26 Dia"), ("White", "RIB", "20 Dia")],
		)
		for row, expected in zip(top, [3.0, 2.0], strict=True):
			self.assertAlmostEqual(row["quantity"], expected, places=6)
		self.assertEqual([(row["colour"], row["quantity"]) for row in bottom], [("Black", 4.0)])

	def test_incomplete_ipd_raises_clear_error(self):
		# 25 live empty-draft garment IPDs (10 with live Lots, e.g. 34178) must get
		# a clear message, not KeyError: 'items'.
		ipd = _aishwarya_garment_ipd()
		ipd.cutting_items_json = None
		ipd.cutting_cloths_json = None
		with self.assertRaises(frappe.ValidationError):
			_validate_garment_ipd(ipd)

	def test_accessory_demand_included(self):
		# Accessory demand (66% of live garment IPDs) is IN scope and lands in the
		# same rows the CPDs are seeded from.
		ipd = _aishwarya_garment_ipd()
		ipd.cloth_accessory_json = json.dumps(
			{"attributes": [], "items": [{"Accessory": "Neck Tape", "Dia": "34 Dia", "Weight": 0.001}]}
		)
		ipd.accessory_clothtype_json = json.dumps({"Neck Tape": "MAIN FABRIC"})
		ipd.stiching_accessory_json = json.dumps(
			{
				"items": [
					{
						"accessory": "Neck Tape",
						"major_colour": "Navy",
						"accessory_colour": "Navy",
						"cloth_type": "MAIN FABRIC",
					}
				]
			}
		)
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		rows = calculate_cloth(ipd, {"Size": "75 cm", "Colour": "Navy"}, 10, cc, sc)
		acc = [r for r in rows if r["type"] == "accessory"]
		self.assertEqual(len(acc), 1)
		self.assertEqual((acc[0]["dia"], acc[0]["colour"]), ("34 Dia", "Navy"))
		self.assertAlmostEqual(acc[0]["quantity"], 0.01, places=4)

	def test_aggregate_keeps_accessory_fabric_type_apart_at_the_same_dia(self):
		# MRP F0826-38: the Folding accessory is its own "Folding Fabric" row,
		# never folded into the Main Fabric row of the same cloth/dia/colour.
		ipd = _aishwarya_garment_ipd()
		ipd.cloth_accessory_json = json.dumps(
			{"attributes": [], "items": [{"Accessory": "Folding", "Dia": "14 Dia", "Weight": 0.002}]}
		)
		ipd.accessory_clothtype_json = json.dumps({"Folding": "MAIN FABRIC"})
		ipd.stiching_accessory_json = json.dumps(
			{
				"items": [
					{
						"accessory": "Folding",
						"major_colour": "Navy",
						"accessory_colour": "Navy",
						"cloth_type": "MAIN FABRIC",
					}
				]
			}
		)
		cc = get_cloth_combination(ipd)
		sc = get_stitching_combination(ipd)
		rows = [({"Size": "80 cm", "Colour": "Navy"}, 100)]
		labels = {"MAIN FABRIC": "Cotton"}

		split = _aggregate_demand(ipd, rows, cc, sc, labels, by_fabric_type=True)
		self.assertEqual(
			set(split),
			{
				("Cotton", "14 Dia", "Navy", "Main Fabric"),
				("Cotton", "14 Dia", "Navy", "Folding Fabric"),
			},
		)
		self.assertAlmostEqual(split[("Cotton", "14 Dia", "Navy", "Main Fabric")], 2.9, places=4)
		self.assertAlmostEqual(split[("Cotton", "14 Dia", "Navy", "Folding Fabric")], 0.2, places=4)

		merged = _aggregate_demand(ipd, rows, cc, sc, labels)
		self.assertEqual(list(merged), [("Cotton", "14 Dia", "Navy")])
		self.assertAlmostEqual(merged[("Cotton", "14 Dia", "Navy")], 3.1, places=4)

	def test_fabric_type_label_matches_mrp(self):
		self.assertEqual(get_fabric_type("cloth"), "Main Fabric")
		self.assertEqual(get_fabric_type("accessory", "folding"), "Folding Fabric")
		self.assertEqual(get_fabric_type("accessory", "Neck  Rib Fabric"), "Neck Rib Fabric")

	def test_renamed_accessory_without_consumption_raises(self):
		# POLO FLAT KNIT T SHIRT_FK72_B-1: the accessory was renamed to NECK SERI FOLDING
		# but its consumption and colour rows still say FOLDING FABRIC, so Generate
		# returned no accessory rows instead of failing.
		ipd = _renamed_accessory_ipd()
		with self.assertRaisesRegex(frappe.ValidationError, "NECK SERI FOLDING"):
			get_cloth_combination(ipd)

	def test_unmapped_accessories_lists_names_missing_from_each_grid(self):
		ipd = _renamed_accessory_ipd()
		self.assertEqual(
			get_unmapped_accessories(ipd, "cloth_accessory_json", "Accessory"), ["NECK SERI FOLDING"]
		)
		self.assertEqual(
			get_unmapped_accessories(ipd, "stiching_accessory_json", "accessory"), ["NECK SERI FOLDING"]
		)
		ipd.accessory_clothtype_json = json.dumps({"FOLDING FABRIC": None})
		self.assertEqual(get_unmapped_accessories(ipd, "cloth_accessory_json", "Accessory"), [])

	def test_ipd_save_rejects_renamed_accessory_without_consumption(self):
		ipd = _renamed_accessory_ipd()
		ipd.accessory_attributes = [frappe._dict(attribute="Colour")]
		with self.assertRaisesRegex(frappe.ValidationError, "NECK SERI FOLDING"):
			validate_accessory_fields(ipd)
		ipd.accessory_clothtype_json = json.dumps({"FOLDING FABRIC": None})
		validate_accessory_fields(ipd)

	def test_unlisted_grid_accessories_lists_names_missing_from_accessory_clothtype(self):
		ipd = _orphaned_accessory_ipd()
		self.assertEqual(
			get_unlisted_grid_accessories(ipd, "cloth_accessory_json", "Accessory"),
			["NECK SERI FOLDING "],
		)
		self.assertEqual(
			get_unlisted_grid_accessories(ipd, "stiching_accessory_json", "accessory"),
			["NECK SERI FOLDING "],
		)
		ipd.accessory_clothtype_json = json.dumps({"NECK SERI FOLDING ": None})
		self.assertEqual(get_unlisted_grid_accessories(ipd, "cloth_accessory_json", "Accessory"), [])
		self.assertEqual(get_unlisted_grid_accessories(ipd, "stiching_accessory_json", "accessory"), [])

	def test_empty_accessory_clothtype_with_consumption_raises(self):
		# BLFM3056 S-1: accessory_clothtype_json became {} while cloth_accessory_json still
		# held rows, so calculate_accessory silently produced 0 rows instead of throwing.
		ipd = _orphaned_accessory_ipd()
		with self.assertRaisesRegex(frappe.ValidationError, "NECK SERI FOLDING "):
			get_cloth_combination(ipd)

	def test_ipd_save_rejects_unlisted_grid_accessories_even_without_attributes(self):
		ipd = _orphaned_accessory_ipd()
		ipd.accessory_attributes = []
		with self.assertRaisesRegex(frappe.ValidationError, "NECK SERI FOLDING "):
			validate_accessory_fields(ipd)
		# Also reject when only stiching_accessory_json has orphaned rows.
		ipd.cloth_accessory_json = "{}"
		with self.assertRaisesRegex(frappe.ValidationError, "NECK SERI FOLDING "):
			validate_accessory_fields(ipd)
		# Clearing both grids allows save.
		ipd.stiching_accessory_json = "{}"
		validate_accessory_fields(ipd)


def _orphaned_accessory_ipd():
	ipd = _aishwarya_garment_ipd()
	ipd.name = "BLFM3056 S-1"
	ipd.accessory_clothtype_json = json.dumps({})
	ipd.cloth_accessory_json = json.dumps(
		{
			"attributes": ["Colour", "Accessory", "Dia", "Weight"],
			"items": [
				{"Colour": "Black", "Accessory": "NECK SERI FOLDING ", "Dia": "28 Dia", "Weight": 0.005}
			],
		}
	)
	ipd.stiching_accessory_json = json.dumps(
		{
			"items": [
				{
					"accessory": "NECK SERI FOLDING ",
					"major_colour": "Black",
					"accessory_colour": "Black",
					"cloth_type": "MAIN FABRIC",
				}
			]
		}
	)
	return ipd


def _renamed_accessory_ipd():
	ipd = _aishwarya_garment_ipd()
	ipd.name = "POLO FLAT KNIT T SHIRT_FK72_B-1"
	ipd.accessory_clothtype_json = json.dumps({"NECK SERI FOLDING": None})
	ipd.cloth_accessory_json = json.dumps(
		{
			"attributes": ["Colour", "Accessory", "Dia", "Weight"],
			"items": [{"Colour": "Navy", "Accessory": "FOLDING FABRIC", "Dia": "58 Dia", "Weight": 0.008}],
		}
	)
	ipd.stiching_accessory_json = json.dumps(
		{
			"items": [
				{
					"accessory": "FOLDING FABRIC",
					"major_colour": "Navy",
					"accessory_colour": "Navy",
					"cloth_type": "MAIN FABRIC",
				}
			]
		}
	)
	return ipd
