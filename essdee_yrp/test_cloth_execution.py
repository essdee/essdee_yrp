import unittest
from unittest.mock import patch

import frappe

from essdee_yrp.cloth_execution import (
	get_row_execution_parameters,
	get_supported_execution_route,
	has_fabric_execution_key,
	stamp_cloth_execution_version,
)


def _settings():
	return frappe._dict(
		default_knitting_process="KNIT-PROCESS",
		default_dyeing_process="DYE-PROCESS",
	)


def _step(process_name, shape, attribute=None, position=0):
	return {
		"process_name": process_name,
		"shape": shape,
		"attribute": attribute,
		"position": position,
	}


class TestClothExecutionRoute(unittest.TestCase):
	@patch("essdee_yrp.cloth_execution.frappe.get_cached_doc", return_value=_settings())
	@patch(
		"essdee_yrp.cloth_execution.get_fabric_steps",
		return_value=[
			_step("KNIT-PROCESS", "conversion", position=0),
			_step("DYE-PROCESS", "swap", "Colour", 1),
			_step("WASH-PROCESS", "identity", position=2),
			_step("LATER-COMPACTING", "swap", "Dia", 3),
		],
	)
	def test_supported_route_is_exact_knitting_dyeing_identity_washing(self, _steps, _settings_doc):
		route = get_supported_execution_route(frappe._dict(name="IPD-CLOTH"))

		self.assertEqual(
			{
				"knitting": ("KNIT-PROCESS", 0),
				"dyeing": ("DYE-PROCESS", 1),
				"washing": ("WASH-PROCESS", 2),
			},
			{key: (value["process_name"], value["position"]) for key, value in route.items()},
		)

	@patch("essdee_yrp.cloth_execution.frappe.get_cached_doc", return_value=_settings())
	@patch(
		"essdee_yrp.cloth_execution.get_fabric_steps",
		return_value=[
			_step("KNIT-PROCESS", "conversion", position=0),
			_step("COMPACTING-PROCESS", "swap", "Dia", 1),
			_step("DYE-PROCESS", "swap", "Colour", 2),
			_step("WASH-PROCESS", "identity", position=3),
		],
	)
	def test_compacting_or_intervening_step_is_not_versioned(self, _steps, _settings_doc):
		self.assertIsNone(get_supported_execution_route(frappe._dict(name="IPD-CLOTH")))

	@patch("essdee_yrp.cloth_execution.get_supported_execution_route")
	@patch("essdee_yrp.cloth_execution.frappe.get_cached_doc")
	def test_only_new_knitting_work_order_is_stamped_version_one(self, get_cached_doc, supported_route):
		get_cached_doc.return_value = frappe._dict(name="IPD-CLOTH")
		supported_route.return_value = {
			"knitting": _step("KNIT-PROCESS", "conversion", position=0),
			"dyeing": _step("DYE-PROCESS", "swap", "Colour", 1),
			"washing": _step("WASH-PROCESS", "identity", position=2),
		}
		stamped = {}
		for process_name in ("KNIT-PROCESS", "DYE-PROCESS", "WASH-PROCESS"):
			work_order = frappe._dict(
				production_detail="IPD-CLOTH",
				process_name=process_name,
				cloth_execution_version=0,
			)
			stamp_cloth_execution_version(work_order)
			stamped[process_name] = work_order.cloth_execution_version

		self.assertEqual(stamped, {"KNIT-PROCESS": 1, "DYE-PROCESS": 0, "WASH-PROCESS": 0})

	@patch("essdee_yrp.cloth_execution.get_supported_execution_route")
	@patch("essdee_yrp.cloth_execution.frappe.get_cached_doc")
	def test_rework_work_order_is_never_stamped_version_one(self, get_cached_doc, supported_route):
		get_cached_doc.return_value = frappe._dict(name="IPD-CLOTH")
		supported_route.return_value = {
			"knitting": _step("KNIT-PROCESS", "conversion", position=0),
			"dyeing": _step("DYE-PROCESS", "swap", "Colour", 1),
			"washing": _step("WASH-PROCESS", "identity", position=2),
		}
		work_order = frappe._dict(
			production_detail="IPD-CLOTH",
			process_name="KNIT-PROCESS",
			is_rework=1,
			cloth_execution_version=0,
		)

		stamp_cloth_execution_version(work_order)

		self.assertEqual(work_order.cloth_execution_version, 0)


class TestClothExecutionParameters(unittest.TestCase):
	def test_execution_key_parser_rejects_invalid_or_blank_values(self):
		self.assertEqual(
			get_row_execution_parameters(
				frappe._dict(additional_parameters='{"fabric_execution_key":"fabric-123"}')
			),
			{"fabric_execution_key": "fabric-123"},
		)
		self.assertTrue(
			has_fabric_execution_key(
				frappe._dict(additional_parameters='{"fabric_execution_key":"fabric-123"}')
			)
		)
		self.assertEqual(get_row_execution_parameters(frappe._dict(additional_parameters="broken")), {})
		self.assertFalse(
			has_fabric_execution_key(frappe._dict(additional_parameters='{"fabric_execution_key":""}'))
		)

	def test_execution_parameter_reader_expands_compact_persisted_keys(self):
		self.assertEqual(
			get_row_execution_parameters(
				frappe._dict(
					additional_parameters='{"f":"fabric-123","m":"matrix-123","s":"source-123"}'
				)
			),
			{
				"fabric_execution_key": "fabric-123",
				"matrix_key": "matrix-123",
				"source_bucket_key": "source-123",
			},
		)
