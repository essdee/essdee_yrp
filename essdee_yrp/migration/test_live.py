from __future__ import annotations

import base64
import hashlib
import json
import runpy
import unittest
from contextlib import ExitStack
from copy import deepcopy
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, call, patch

import frappe
from frappe.utils.password import get_decrypted_password, update_password

from essdee_yrp.essdee_yrp.doctype.sd_yrp_mrp_data_migration.sd_yrp_mrp_data_migration import (
	MRPDataMigration,
	_migration_action_reservation,
)
from essdee_yrp.migration.config import MigrationSettings, get_migration_settings, is_target_reset_enabled
from essdee_yrp.migration.engine import MigrationError
from essdee_yrp.migration.live import (
	F15SourceBridge,
	FrappeBulkTarget,
	_apply_contextual_defaults,
	_apply_target_owned_configuration_boundary,
	_assert_approved_frappe_child_identities,
	_assert_no_other_active_migration,
	_bind_checkpoint_to_source_snapshot,
	_bind_reset_series_checkpoint,
	_broken_static_link_count,
	_build_target_reset_manifest,
	_classify_target_only_identities,
	_collect_document_identities,
	_collect_expected_value_rows,
	_decode_and_validate_file_payload,
	_delete_reset_file,
	_delete_target_reset_manifest,
	_derive_required_value,
	_derived_item_attribute_value_name,
	_ensure_erpnext_preset_masters,
	_ensure_standard_item_attribute_value_pairs,
	_finalize_target_setup_state,
	_flush_batch,
	_generated_supplier_warehouse_names,
	_include_reset_generated_audit_scope,
	_is_verified_attachment_url,
	_load_supporting_external_masters,
	_mark_reset_started,
	_migration_contract_fingerprint,
	_migration_generated_identity_allowances,
	_migration_physical_target_doctypes,
	_nonzero_reset_counts,
	_prepare_approved_frappe_document,
	_prepare_item_migration_documents,
	_prepare_purchase_invoice_migration_documents,
	_rebuild_item_category_tree,
	_reconcile_approved_default_values,
	_reconcile_approved_user_unique_values,
	_require_previous_snapshot,
	_run_approved_frappe_data,
	_run_files,
	_same_migrated_value,
	_source_broken_link_manifest,
	_source_snapshot,
	_supplier_alias_siblings,
	_target_reset_counts,
	_target_reset_file_names,
	_transform_source_document,
	_transform_supporting_document,
	_validate_configured_default_contract,
	_validate_external_references,
	_validate_required_target_values,
	_validate_target_migration_prerequisites,
	_verified_attachment_url_relocations,
	_verify_approved_frappe_data,
	_verify_files,
	_verify_source_values,
	_verify_target_setup_state,
	_verify_transformed_value_batch,
	enqueue_job,
	enqueue_reset_job,
	run_job_guarded,
	run_reset_job,
	run_reset_job_guarded,
)
from essdee_yrp.migration.locking import MigrationAlreadyRunningError


def configured_settings():
	return MigrationSettings(
		adapter="local_bench",
		source_bench=Path("/configured/source-bench"),
		source_site="source.test",
		source_app="production_api",
		target_site="target.test",
		target_apps=("yrp", "essdee_yrp"),
		required_defaults={},
	)


class MigrationLiveAdapterTest(unittest.TestCase):
	def test_volatile_user_activity_is_not_value_compared(self):
		document = {
			"doctype": "User",
			"name": "Administrator",
			"email": "admin@example.com",
			"last_active": "2026-09-16 10:11:38.555874",
			"last_known_versions": '{"frappe": "14"}',
		}
		plan = SimpleNamespace(
			target_schemas={
				"User": {
					"fields": [
						{"fieldname": "email", "fieldtype": "Data"},
						{"fieldname": "last_active", "fieldtype": "Datetime"},
						{"fieldname": "last_known_versions", "fieldtype": "Text"},
					]
				}
			}
		)
		grouped = {}

		_collect_expected_value_rows(document, plan, grouped)

		self.assertEqual(
			grouped,
			{"User": [{"name": "Administrator", "email": "admin@example.com"}]},
		)

	def test_existing_item_uom_children_are_preserved_not_unexpected(self):
		self.assertEqual(
			_classify_target_only_identities("UOM Conversion Detail", 2530),
			(2530, 0),
		)
		self.assertEqual(
			_classify_target_only_identities("YRP Stock Ledger Entry", 2),
			(0, 2),
		)
		for doctype in (
			"Item",
			"Supplier",
			"YRP Additional Parameter",
			"YRP Item Item Category",
		):
			with self.subTest(doctype=doctype):
				self.assertEqual(
					_classify_target_only_identities(doctype, 2),
					(2, 0),
				)

	def test_self_named_attribute_less_variant_does_not_erase_template_structure(self):
		document = {
			"doctype": "Item",
			"name": "Fabric",
			"has_variants": 0,
			"variant_of": None,
			"variant_based_on": "Item Attribute",
			"attributes": [],
			"item_tuple_attribute": "",
			"sync_with_erp": 1,
		}
		existing = frappe._dict(
			name="Fabric",
			has_variants=1,
			variant_of=None,
			variant_based_on="Item Attribute",
		)
		with (
			patch(
				"essdee_yrp.migration.live.frappe.get_all",
				side_effect=lambda *args, **kwargs: [existing.name] if kwargs.get("pluck") else [existing],
			),
			patch("essdee_yrp.migration.live.frappe.db.exists") as exists,
		):
			result = _prepare_item_migration_documents("Item Variant", [document])

		self.assertEqual(
			result,
			[
				{
					"doctype": "Item",
					"name": "Fabric",
					"item_tuple_attribute": "",
					"sync_with_erp": 1,
				}
			],
		)
		exists.assert_not_called()

	def test_target_owned_stock_settings_are_omitted_from_source_write(self):
		document = {
			"doctype": "YRP Stock Settings",
			"name": "YRP Stock Settings",
			"transit_warehouse": "S-0165",
			"default_received_type": "Accepted",
			"default_rejected_received_type": "Rejected",
			"stock_dimensions": [{"fieldname": "legacy_dimension"}],
			"allow_negative_stock": 1,
		}

		result = _apply_target_owned_configuration_boundary("Stock Settings", document)

		self.assertNotIn("transit_warehouse", result)
		self.assertNotIn("default_received_type", result)
		self.assertNotIn("default_rejected_received_type", result)
		self.assertNotIn("stock_dimensions", result)
		self.assertEqual(result["allow_negative_stock"], 1)

	def test_configuration_boundary_does_not_change_other_doctypes(self):
		document = {"doctype": "Other Settings", "transit_warehouse": "S-0165"}

		result = _apply_target_owned_configuration_boundary("Other Settings", document)

		self.assertEqual(result["transit_warehouse"], "S-0165")

	def test_required_company_uses_the_only_target_company(self):
		with patch(
			"essdee_yrp.migration.live.frappe.get_all",
			return_value=["Essdee YRP Migration Test"],
		):
			self.assertEqual(
				_derive_required_value(
					{"doctype": "Purchase Order", "name": "PO-1"},
					"company",
				),
				"Essdee YRP Migration Test",
			)

	def test_required_currency_uses_the_only_target_company_currency(self):
		with patch(
			"essdee_yrp.migration.live.frappe.get_all",
			return_value=["INR"],
		):
			self.assertEqual(
				_derive_required_value(
					{"doctype": "Purchase Order", "name": "PO-1"},
					"currency",
				),
				"INR",
			)

	def test_required_conversion_rate_is_one_only_for_company_currency(self):
		document = {
			"doctype": "Purchase Order",
			"name": "PO-1",
			"company": "Essdee YRP Migration Test",
			"currency": "INR",
		}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value="INR",
		):
			self.assertEqual(
				_derive_required_value(document, "conversion_rate"),
				1.0,
			)

		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value="USD",
		):
			self.assertIsNone(_derive_required_value(document, "conversion_rate"))

	def test_purchase_order_item_name_uses_the_exact_item_code(self):
		self.assertEqual(
			_derive_required_value(
				{
					"doctype": "Purchase Order Item",
					"name": "POI-1",
					"item_code": "ITEM-VARIANT-001",
				},
				"item_name",
			),
			"ITEM-VARIANT-001",
		)

	def test_approved_frappe_child_cannot_take_over_another_parent(self):
		document = {
			"doctype": "User",
			"name": "user@example.com",
			"roles": [{"doctype": "Has Role", "name": "ROLE-ROW"}],
		}
		meta = SimpleNamespace(
			get_table_fields=lambda: [SimpleNamespace(fieldname="roles", options="Has Role")]
		)
		with (
			patch("essdee_yrp.migration.live.frappe.get_meta", return_value=meta),
			patch(
				"essdee_yrp.migration.live.frappe.get_all",
				return_value=[
					SimpleNamespace(
						name="ROLE-ROW",
						parent="other@example.com",
						parenttype="User",
						parentfield="roles",
					)
				],
			),
		):
			with self.assertRaisesRegex(MigrationError, "child identity collision"):
				_assert_approved_frappe_child_identities(document)

	def test_approved_custom_permission_maps_parent_doctype(self):
		plan = SimpleNamespace(specs={"Item": SimpleNamespace(target="YRP Item")})
		document = {
			"doctype": "Custom DocPerm",
			"name": "PERM-1",
			"parent": "Item",
		}
		with (
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
			patch(
				"essdee_yrp.migration.live._transform_supporting_document",
				side_effect=lambda value, _doctype, _map: dict(value),
			),
			patch(
				"essdee_yrp.migration.live.frappe.get_meta",
				return_value=SimpleNamespace(issingle=False),
			),
		):
			actual = _prepare_approved_frappe_document(document, plan)
		self.assertEqual(actual["parent"], "YRP Item")

	def test_approved_custom_permission_adopts_existing_semantic_identity(self):
		plan = SimpleNamespace(specs={"Lot": SimpleNamespace(target="SD YRP Lot")})
		document = {
			"doctype": "Custom DocPerm",
			"name": "SOURCE-HASH",
			"parent": "Lot",
			"role": "AI Bot",
			"permlevel": 0,
			"read": 1,
			"export": 1,
		}
		with (
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
			patch(
				"essdee_yrp.migration.live.frappe.get_all",
				return_value=["TARGET-HASH"],
			),
			patch(
				"essdee_yrp.migration.live._transform_supporting_document",
				side_effect=lambda value, _doctype, _map: dict(value),
			),
			patch(
				"essdee_yrp.migration.live.frappe.get_meta",
				return_value=SimpleNamespace(issingle=False),
			),
		):
			actual = _prepare_approved_frappe_document(document, plan)
		self.assertEqual(actual["name"], "TARGET-HASH")

	def test_approved_custom_permission_prefers_exact_identity_among_duplicates(self):
		plan = SimpleNamespace(specs={})
		document = {
			"doctype": "Custom DocPerm",
			"name": "SOURCE-HASH",
			"parent": "Address",
			"role": "Maintenance User",
			"read": 1,
		}
		with (
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
			patch(
				"essdee_yrp.migration.live.frappe.get_all",
				return_value=["FIXTURE-HASH", "SOURCE-HASH"],
			),
			patch(
				"essdee_yrp.migration.live._transform_supporting_document",
				side_effect=lambda value, _doctype, _map: dict(value),
			),
			patch(
				"essdee_yrp.migration.live.frappe.get_meta",
				return_value=SimpleNamespace(issingle=False),
			),
		):
			actual = _prepare_approved_frappe_document(document, plan)
		self.assertEqual(actual["name"], "SOURCE-HASH")

	def test_approved_workspace_shortcuts_map_links_but_keep_labels(self):
		plan = SimpleNamespace(specs={"Lot": SimpleNamespace(target="SD YRP Lot")})
		document = {
			"doctype": "Workspace",
			"name": "Private",
			"shortcuts": [{"type": "DocType", "link_to": "Lot", "label": "Lot"}],
		}
		with (
			patch(
				"essdee_yrp.migration.live._transform_supporting_document",
				side_effect=lambda value, _doctype, _map: dict(value),
			),
			patch(
				"essdee_yrp.migration.live.frappe.get_meta",
				return_value=SimpleNamespace(issingle=False),
			),
		):
			actual = _prepare_approved_frappe_document(document, plan)
		self.assertEqual(actual["shortcuts"][0]["link_to"], "SD YRP Lot")
		self.assertEqual(actual["shortcuts"][0]["label"], "Lot")

	def test_approved_system_settings_preserves_target_setup_state(self):
		plan = SimpleNamespace(specs={})
		document = {
			"doctype": "System Settings",
			"name": "System Settings",
			"default_app": None,
			"setup_complete": 0,
			"date_format": "dd-mm-yyyy",
		}
		with (
			patch(
				"essdee_yrp.migration.live._transform_supporting_document",
				side_effect=lambda value, _doctype, _map: dict(value),
			),
			patch(
				"essdee_yrp.migration.live.frappe.get_meta",
				return_value=SimpleNamespace(issingle=True),
			),
		):
			actual = _prepare_approved_frappe_document(document, plan)

		self.assertNotIn("default_app", actual)
		self.assertNotIn("setup_complete", actual)
		self.assertEqual(actual["date_format"], "dd-mm-yyyy")

	def test_approved_frappe_loader_is_deterministic_and_dry_run_writes_nothing(self):
		source = SimpleNamespace(
			iter_approved_frappe_documents=lambda: iter(
				[
					{"doctype": "Role", "name": "Role 1"},
					{"doctype": "User", "name": "user@example.com"},
				]
			)
		)
		target = Mock()
		with patch(
			"essdee_yrp.migration.live._prepare_approved_frappe_document",
			side_effect=lambda document, _plan: dict(document),
		):
			result = _run_approved_frappe_data(SimpleNamespace(), source, target, dry_run=True, batch_size=1)
		self.assertEqual(result["processed"], 2)
		target.upsert_batch.assert_not_called()

	def test_approved_default_values_remove_fresh_site_semantic_collisions(self):
		documents = [
			{
				"doctype": "DefaultValue",
				"name": "source-row",
				"parent": "__default",
				"parenttype": "__default",
				"defkey": "date_format",
				"defvalue": "dd-mm-yyyy",
			}
		]
		with (
			patch(
				"essdee_yrp.migration.live.frappe.get_all",
				return_value=["fresh-site-row", "source-row"],
			),
			patch("essdee_yrp.migration.live.frappe.db.delete") as delete,
		):
			result = _reconcile_approved_default_values(documents, dry_run=False)
		self.assertEqual(result["target_only_collisions"], 1)
		self.assertEqual(result["removed_target_only_collisions"], 1)
		delete.assert_called_once_with("DefaultValue", {"name": ["in", ["fresh-site-row"]]})

	def test_approved_user_unique_alias_collision_preserves_both_identities(self):
		documents = [
			{
				"doctype": "User",
				"name": "mrp-user@example.com",
				"username": "shared-user",
				"mobile_no": "9000000001",
			}
		]

		def get_all(_doctype, *, filters, **_kwargs):
			if filters.get("username") == "shared-user":
				return ["erp-user@example.com"]
			return []

		with patch("essdee_yrp.migration.live.frappe.get_all", side_effect=get_all):
			result = _reconcile_approved_user_unique_values(documents, dry_run=False)

		self.assertIsNone(documents[0]["username"])
		self.assertEqual(documents[0]["mobile_no"], "9000000001")
		self.assertEqual(result["conflicting_optional_values"], 1)
		self.assertEqual(result["preserved_target_users"], 1)
		self.assertEqual(result["by_field"], {"username": 1})

	def test_approved_frappe_verifier_rejects_target_only_default_value(self):
		document = {
			"doctype": "DefaultValue",
			"name": "source-row",
			"parent": "__default",
			"parenttype": "__default",
			"defkey": "date_format",
			"defvalue": "dd-mm-yyyy",
		}
		source = SimpleNamespace(iter_approved_frappe_documents=lambda: iter([document]))
		verification = {
			"documents": 1,
			"values": 6,
			"skipped_password_values": 0,
			"failures": [],
		}
		with (
			patch(
				"essdee_yrp.migration.live._prepare_approved_frappe_document",
				return_value=document,
			),
			patch(
				"essdee_yrp.migration.live._verify_transformed_value_batch",
				return_value=verification,
			),
			patch(
				"essdee_yrp.migration.live.frappe.get_all",
				return_value=["fresh-site-row", "source-row"],
			),
		):
			result = _verify_approved_frappe_data(SimpleNamespace(), source)
		self.assertEqual(result["status"], "Failed")
		self.assertEqual(result["default_value_semantics"]["target_only_collisions"], 1)

	def test_target_setup_finalizer_marks_both_wizard_apps_complete(self):
		rows = [
			SimpleNamespace(name="frappe-row", app_name="frappe"),
			SimpleNamespace(name="erpnext-row", app_name="erpnext"),
		]
		with (
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
			patch(
				"essdee_yrp.migration.live._ensure_erpnext_preset_masters",
				return_value={"status": "Pass", "installed": False},
			),
			patch("essdee_yrp.migration.live.frappe.get_all", return_value=rows),
			patch("essdee_yrp.migration.live.frappe.db.set_value") as set_value,
			patch(
				"frappe.desk.page.setup_wizard.setup_wizard.disable_future_access"
			) as disable_future_access,
			patch("essdee_yrp.migration.live.frappe.db.set_single_value") as set_single,
			patch("essdee_yrp.migration.live.frappe.db.set_default") as set_default,
			patch("essdee_yrp.migration.live.frappe.clear_cache"),
			patch(
				"essdee_yrp.migration.live._verify_target_setup_state",
				return_value={"status": "Pass", "failures": []},
			),
			patch(
				"essdee_yrp.setup.ensure_yrp_production_order_settings",
				return_value=True,
			) as ensure_production_order_settings,
			patch(
				"essdee_yrp.sd_yrp_sync.validate_yrp_settings_for_production_order"
			) as validate_production_order_settings,
			patch(
				"essdee_yrp.migration.live._ensure_standard_item_attribute_value_pairs",
				return_value={
					"status": "Pass",
					"required_pairs": 10,
					"present_pairs": 10,
					"missing_pairs": [],
					"added_pairs": 2,
				},
			) as ensure_item_attribute_value_pairs,
			patch("essdee_yrp.patches.seed_default_dia_attribute.execute") as seed_default_dia_attribute,
		):
			result = _finalize_target_setup_state()
		self.assertEqual(result["status"], "Pass")
		seed_default_dia_attribute.assert_called_once_with()
		self.assertEqual(set_value.call_count, 2)
		disable_future_access.assert_called_once_with()
		set_single.assert_called_once_with("System Settings", "default_app", "erpnext")
		set_default.assert_called_once_with("setup_complete", 1)
		ensure_production_order_settings.assert_called_once_with()
		validate_production_order_settings.assert_called_once_with()
		ensure_item_attribute_value_pairs.assert_called_once_with()
		self.assertEqual(
			result["production_order_settings"],
			{"status": "Configured", "changed": True},
		)
		self.assertEqual(result["item_attribute_value_dependencies"]["added_pairs"], 2)

	def test_data_encoded_item_attribute_pairs_are_materialized(self):
		initial = [("Colour", "Red", None), ("Size", "M", "existing-size-m")]
		verified = [
			("Colour", "Red", _derived_item_attribute_value_name("Colour", "Red")),
			("Size", "M", "existing-size-m"),
		]
		with (
			patch.object(
				frappe.db,
				"sql",
				side_effect=[initial, [("Colour", 4)], verified],
			),
			patch.object(frappe.db, "exists", return_value=True),
			patch.object(frappe.db, "get_value", return_value=None),
			patch.object(frappe.db, "commit") as commit,
			patch.object(FrappeBulkTarget, "_bulk_upsert") as bulk_upsert,
		):
			result = _ensure_standard_item_attribute_value_pairs()

		self.assertEqual(result["status"], "Pass")
		self.assertEqual(result["required_pairs"], 2)
		self.assertEqual(result["added_pairs"], 1)
		row = bulk_upsert.call_args.args[1][0]
		self.assertEqual(row["name"], _derived_item_attribute_value_name("Colour", "Red"))
		self.assertEqual(row["parent"], "Colour")
		self.assertEqual(row["attribute_value"], "Red")
		self.assertEqual(row["idx"], 5)
		commit.assert_called_once_with()

	def test_target_setup_finalizer_installs_country_presets_when_missing(self):
		missing = {
			"status": "Failed",
			"counts": {"Warehouse Type": 0},
			"missing": ["Warehouse Type", "Warehouse Type:Transit"],
		}
		complete = {
			"status": "Pass",
			"counts": {"Warehouse Type": 1},
			"missing": [],
		}
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_single_value",
				return_value="India",
			),
			patch(
				"essdee_yrp.migration.live._erpnext_preset_inventory",
				side_effect=[missing, complete],
			),
			patch("erpnext.setup.setup_wizard.operations.install_fixtures.install") as install,
			patch("essdee_yrp.migration.live.frappe.clear_cache"),
		):
			result = _ensure_erpnext_preset_masters()
		install.assert_called_once_with(country="India")
		self.assertTrue(result["installed"])
		self.assertEqual(result["status"], "Pass")

	def test_target_setup_verifier_rejects_incomplete_erpnext(self):
		rows = [
			SimpleNamespace(app_name="frappe", has_setup_wizard=1, is_setup_complete=1),
			SimpleNamespace(app_name="erpnext", has_setup_wizard=1, is_setup_complete=0),
		]
		with (
			patch("essdee_yrp.migration.live.frappe.get_all", return_value=rows),
			patch(
				"essdee_yrp.migration.live._erpnext_preset_inventory",
				return_value={"status": "Pass", "counts": {}, "missing": []},
			),
			patch(
				"essdee_yrp.migration.live.frappe.db.get_single_value",
				return_value=1,
			),
			patch(
				"essdee_yrp.migration.live.frappe.db.get_default",
				side_effect=lambda key: 1 if key == "setup_complete" else "workspace",
			),
		):
			result = _verify_target_setup_state()
		self.assertEqual(result["status"], "Failed")
		self.assertIn(
			"Incomplete Installed Application setup row for erpnext",
			result["failures"],
		)

	def test_approved_frappe_verifier_checks_password_values(self):
		document = {
			"doctype": "Email Account",
			"name": "Mail",
			"__migration_passwords": {"password": "source-secret"},
		}
		source = SimpleNamespace(iter_approved_frappe_documents=lambda: iter([document]))
		verification = {
			"documents": 1,
			"values": 1,
			"skipped_password_values": 1,
			"failures": [],
		}
		with (
			patch(
				"essdee_yrp.migration.live._prepare_approved_frappe_document",
				return_value=document,
			),
			patch(
				"essdee_yrp.migration.live._verify_transformed_value_batch",
				return_value=verification,
			),
			patch(
				"essdee_yrp.migration.live.get_decrypted_password",
				return_value="source-secret",
			),
		):
			result = _verify_approved_frappe_data(SimpleNamespace(), source)
		self.assertEqual(result["verified_password_values"], 1)
		self.assertEqual(result["status"], "Pass")

		with (
			patch(
				"essdee_yrp.migration.live._prepare_approved_frappe_document",
				return_value=document,
			),
			patch(
				"essdee_yrp.migration.live._verify_transformed_value_batch",
				return_value=verification,
			),
			patch(
				"essdee_yrp.migration.live.get_decrypted_password",
				return_value="different-secret",
			),
		):
			result = _verify_approved_frappe_data(SimpleNamespace(), source)
		self.assertEqual(result["status"], "Failed")
		self.assertNotIn("source-secret", str(result))

	def test_bridge_carries_raw_user_login_hash_except_system_users(self):
		bridge = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts/f15_source_bridge.py"))
		add_hash = bridge["_add_login_password_hash"]
		source = SimpleNamespace(db=SimpleNamespace(sql=Mock(return_value=[("$pbkdf2-sha256$hash",)])))
		row = {}
		add_hash(source, "user@example.test", row)
		self.assertEqual(row["__migration_login_hash"], "$pbkdf2-sha256$hash")
		self.assertIn("encrypted=0", source.db.sql.call_args.args[0])

		for system_user in ("Administrator", "Guest"):
			row = {}
			add_hash(source, system_user, row)
			self.assertNotIn("__migration_login_hash", row)

		source.db.sql.return_value = []
		row = {}
		add_hash(source, "no-hash@example.test", row)
		self.assertNotIn("__migration_login_hash", row)

	def test_supporting_transform_keeps_user_login_hash(self):
		document = {"doctype": "User", "name": "user@example.test", "__migration_login_hash": "hash"}
		output = _transform_supporting_document(document, "User", {})
		self.assertEqual(output["__migration_login_hash"], "hash")

	def test_bulk_target_writes_login_hash_raw_and_encrypts_password_fields(self):
		from frappe.utils.password import check_password, passlibctx

		name = "login-hash-migration@example.test"
		source_hash = passlibctx.hash("mrp-login")
		document = {
			"doctype": "User",
			"name": name,
			"__migration_passwords": {"api_secret": "decrypted-secret"},
			"__migration_login_hash": source_hash,
		}
		frappe.db.savepoint("login_hash_test")
		try:
			frappe.db.sql(
				"INSERT INTO __Auth (doctype,name,fieldname,password,encrypted) "
				"VALUES ('User',%s,'password','erp-hash',0)",
				(name,),
			)
			with (
				patch.object(FrappeBulkTarget, "_bulk_upsert") as bulk_upsert,
				patch.object(FrappeBulkTarget, "_replace_child_tables"),
				patch("essdee_yrp.migration.live.set_encrypted_password") as set_password,
			):
				FrappeBulkTarget().upsert_batch("User", [document])
			stored = frappe.db.sql(
				"SELECT password, encrypted FROM __Auth WHERE doctype='User' AND name=%s AND fieldname='password'",
				(name,),
			)
			self.assertEqual(stored, ((source_hash, 0),))
			self.assertEqual(check_password(name, "mrp-login", delete_tracker_cache=False), name)
			set_password.assert_called_once_with("User", name, "decrypted-secret", fieldname="api_secret")
			self.assertNotIn("__migration_login_hash", bulk_upsert.call_args.args[1][0])
		finally:
			frappe.db.rollback(save_point="login_hash_test")

	def test_approved_frappe_verifier_compares_raw_login_hash(self):
		document = {"doctype": "User", "name": "user@example.test", "__migration_login_hash": "source-hash"}
		source = SimpleNamespace(iter_approved_frappe_documents=lambda: iter([document]))
		verification = {"documents": 1, "values": 1, "skipped_password_values": 0, "failures": []}
		cases = [((("source-hash",),), "Pass"), ((("other-hash",),), "Failed"), ((), "Failed")]
		for stored, status in cases:
			with (
				patch("essdee_yrp.migration.live._prepare_approved_frappe_document", return_value=document),
				patch("essdee_yrp.migration.live._verify_transformed_value_batch", return_value=verification),
				patch("essdee_yrp.migration.live._reconcile_approved_user_unique_values", return_value={}),
				patch("essdee_yrp.migration.live.frappe.db.sql", return_value=stored),
			):
				result = _verify_approved_frappe_data(SimpleNamespace(), source)
			self.assertEqual(result["status"], status)
			self.assertNotIn("source-hash", str(result["failures"]))

	def test_approved_frappe_verifier_accepts_the_kept_login_hash_of_an_existing_user_only(self):
		document = {"doctype": "User", "name": "user@example.test", "__migration_login_hash": "source-hash"}
		source = SimpleNamespace(iter_approved_frappe_documents=lambda: iter([document]))
		verification = {"documents": 1, "values": 1, "skipped_password_values": 0, "failures": []}
		cases = (({document["name"]: document["name"]}, "Pass"), ({"other@example.test": "x"}, "Failed"))
		for preserved_users, status in cases:
			with (
				self.subTest(preserved_users=preserved_users),
				patch("essdee_yrp.migration.live._prepare_approved_frappe_document", return_value=document),
				patch("essdee_yrp.migration.live._verify_transformed_value_batch", return_value=verification),
				patch("essdee_yrp.migration.live._reconcile_approved_user_unique_values", return_value={}),
				patch("essdee_yrp.migration.live.frappe.db.sql", return_value=(("target-hash",),)),
			):
				result = _verify_approved_frappe_data(
					SimpleNamespace(), source, preserved_users=preserved_users
				)
			self.assertEqual(result["status"], status)

	def test_purchase_invoice_flush_projects_rows_before_upsert(self):
		target = Mock()
		target_document = {"doctype": "YRP Purchase Invoice", "name": "MPI-1"}
		prepared_document = {
			**target_document,
			"items": [{"doctype": "YRP Purchase Invoice Item", "item": "ITEM-1"}],
		}
		checkpoint = {"doctypes": {}}
		with (
			patch(
				"essdee_yrp.migration.live._prepare_purchase_invoice_migration_documents",
				return_value=[prepared_document],
			) as prepare,
			patch("essdee_yrp.migration.live.frappe.db.set_value"),
			patch("essdee_yrp.migration.live.frappe.db.commit"),
		):
			processed = _flush_batch(
				"MIG-1",
				"Purchase Invoice",
				"YRP Purchase Invoice",
				[({"name": "MPI-1"}, target_document)],
				target,
				checkpoint,
				False,
			)

		self.assertEqual(processed, 1)
		prepare.assert_called_once_with([target_document])
		target.upsert_batch.assert_called_once_with("YRP Purchase Invoice", [prepared_document])
		self.assertEqual(checkpoint["doctypes"]["Purchase Invoice"]["processed"], 1)

	def test_purchase_invoice_projection_is_built_before_the_migration_write(self):
		document = {
			"doctype": "YRP Purchase Invoice",
			"name": "MPI-1",
			"docstatus": 1,
			"against": "YRP Work Order",
			"essdee_rate_table_source": "migrated_v1",
			"items": [],
		}
		invoice = SimpleNamespace(name="MPI-1", docstatus=1)
		with (
			patch("essdee_yrp.migration.live.frappe.get_doc", return_value=invoice),
			patch(
				"essdee_yrp.purchase_invoice.build_legacy_work_order_invoice_payload",
				return_value={
					"items": [{"item": "PHYSICAL-ITEM", "qty": 10}],
					"unlinked": False,
				},
			),
		):
			prepared = _prepare_purchase_invoice_migration_documents([document])

		self.assertEqual(document["items"], [])
		self.assertEqual(
			prepared[0]["items"],
			[
				{
					"doctype": "YRP Purchase Invoice Item",
					"item": "PHYSICAL-ITEM",
					"docstatus": 1,
					"qty": 10,
					"rate": 0,
					"source_rate": 0,
					"amount": 0,
					"actual_rate": 0,
					"actual_qty": 0,
					"essdee_rate_weight": 0,
				}
			],
		)

	def test_empty_draft_work_order_invoice_migrates_without_projection(self):
		document = {
			"doctype": "YRP Purchase Invoice",
			"name": "_Test Empty Draft Invoice",
			"docstatus": 0,
			"against": "YRP Work Order",
			"essdee_rate_table_source": "migrated_v1",
			"total": 0,
			"items": [],
			"essdee_items": [],
			"grn": [],
		}
		with patch("essdee_yrp.migration.live.frappe.get_doc", return_value=frappe._dict(document)):
			prepared = _prepare_purchase_invoice_migration_documents([document])

		self.assertEqual(prepared, [document])
		self.assertEqual(prepared[0]["items"], [])

	def test_empty_submitted_or_cancelled_work_order_invoice_still_raises(self):
		for docstatus in (1, 2):
			with self.subTest(docstatus=docstatus):
				document = {
					"doctype": "YRP Purchase Invoice",
					"name": "_Test Empty Final Invoice",
					"docstatus": docstatus,
					"against": "YRP Work Order",
					"essdee_rate_table_source": "migrated_v1",
					"total": 0,
					"items": [],
					"essdee_items": [],
					"grn": [],
				}
				with (
					patch("essdee_yrp.migration.live.frappe.get_doc", return_value=frappe._dict(document)),
					self.assertRaisesRegex(frappe.ValidationError, "has no Process Items"),
				):
					_prepare_purchase_invoice_migration_documents([document])

	def test_purchase_order_item_numeric_defaults_survive_mixed_child_batches(self):
		document = {
			"doctype": "YRP Purchase Invoice",
			"name": "MPI-PO-1",
			"against": "YRP Purchase Order",
			"items": [
				{
					"doctype": "YRP Purchase Invoice Item",
					"item": "MATERIAL-ITEM",
					"qty": 20,
					"rate": 0.33,
				}
			],
		}

		prepared = _prepare_purchase_invoice_migration_documents([document])

		self.assertNotIn("source_rate", document["items"][0])
		self.assertEqual(
			{
				fieldname: prepared[0]["items"][0][fieldname]
				for fieldname in (
					"docstatus",
					"source_rate",
					"amount",
					"actual_rate",
					"actual_qty",
					"essdee_rate_weight",
				)
			},
			{
				"docstatus": 0,
				"source_rate": 0,
				"amount": 0,
				"actual_rate": 0,
				"actual_qty": 0,
				"essdee_rate_weight": 0,
			},
		)

	def test_purchase_invoice_prewrite_fills_grouped_item_group(self):
		document = {
			"doctype": "YRP Purchase Invoice",
			"name": "MPI-PO-1",
			"against": "YRP Purchase Order",
			"items": [],
			"essdee_items": [
				{
					"doctype": "SD YRP Essdee Purchase Invoice Item",
					"item": "MATERIAL-ITEM",
					"item_group": None,
				}
			],
		}
		with patch(
			"yrp.yrp.doctype.yrp_purchase_invoice.yrp_purchase_invoice._get_item_group",
			return_value="Purchase Accessories",
		):
			prepared = _prepare_purchase_invoice_migration_documents([document])

		self.assertEqual(
			prepared[0]["essdee_items"][0]["item_group"],
			"Purchase Accessories",
		)

	def test_purchase_invoice_prewrite_uses_direct_item_group_for_grouped_projection(self):
		document = {
			"doctype": "YRP Purchase Invoice",
			"name": "MPI-PO-1",
			"against": "YRP Purchase Order",
			"items": [
				{
					"doctype": "YRP Purchase Invoice Item",
					"item": "MATERIAL-ITEM",
					"item_group": "Purchase Accessories",
					"essdee_group_key": "group-1",
				}
			],
			"essdee_items": [
				{
					"doctype": "SD YRP Essdee Purchase Invoice Item",
					"item": "MATERIAL-ITEM",
					"item_group": "M_Purchase Accessories",
					"group_key": "group-1",
				}
			],
		}

		prepared = _prepare_purchase_invoice_migration_documents([document])

		self.assertEqual(
			prepared[0]["essdee_items"][0]["item_group"],
			"Purchase Accessories",
		)

	def test_work_order_process_row_keeps_its_own_item_group(self):
		document = {
			"doctype": "YRP Purchase Invoice",
			"name": "MPI-WO-1",
			"against": "YRP Work Order",
			"items": [
				{
					"doctype": "YRP Purchase Invoice Item",
					"item": "GARMENT-VARIANT",
					"item_group": "Products",
					"essdee_group_key": "group-1",
				}
			],
			"essdee_items": [
				{
					"doctype": "SD YRP Essdee Purchase Invoice Item",
					"item": "STITCHING EXPENSES",
					"item_group": "Service",
					"group_key": "group-1",
				}
			],
		}

		prepared = _prepare_purchase_invoice_migration_documents([document])

		self.assertEqual(prepared[0]["essdee_items"][0]["item_group"], "Service")

	def test_submitted_unlinked_invoice_blocks_the_migration_batch(self):
		document = {
			"doctype": "YRP Purchase Invoice",
			"name": "MPI-1",
			"docstatus": 1,
			"against": "YRP Work Order",
			"essdee_rate_table_source": "migrated_v1",
		}
		invoice = SimpleNamespace(name="MPI-1", docstatus=1)
		with (
			patch("essdee_yrp.migration.live.frappe.get_doc", return_value=invoice),
			patch(
				"essdee_yrp.purchase_invoice.build_legacy_work_order_invoice_payload",
				return_value={"items": [], "unlinked": True},
			),
			self.assertRaisesRegex(MigrationError, "has no linked GRNs"),
		):
			_prepare_purchase_invoice_migration_documents([document])

	def test_legacy_pi_physical_rows_have_a_separately_verified_identity_allowance(self):
		with (
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
			patch(
				"essdee_yrp.migration.live.frappe.db.sql",
				side_effect=[[[8210]], [[34]]],
			),
		):
			self.assertEqual(
				_migration_generated_identity_allowances(),
				{
					"YRP Purchase Invoice Item": 8210,
					"Item Attribute Value": 34,
				},
			)

	def test_checkpoint_resumes_only_for_the_exact_reviewed_source_snapshot(self):
		snapshot = {
			"snapshot_fingerprint": "source-a",
			"migration_contract_fingerprint": "code-a",
		}
		bound = _bind_checkpoint_to_source_snapshot(
			{"version": 2, "doctypes": {"Supplier": {"last_name": "SUP-9"}}},
			snapshot,
		)
		bound["doctypes"]["Supplier"] = {"last_name": "SUP-9"}
		resumed = _bind_checkpoint_to_source_snapshot(bound, dict(snapshot))
		self.assertEqual(resumed["doctypes"]["Supplier"]["last_name"], "SUP-9")

		changed = _bind_checkpoint_to_source_snapshot(
			bound,
			{**snapshot, "migration_contract_fingerprint": "code-b"},
		)
		self.assertEqual(changed["doctypes"], {})
		self.assertNotEqual(
			changed["source_snapshot_fingerprint"],
			bound["source_snapshot_fingerprint"],
		)

	def test_external_reference_preflight_maps_link_to_doctype_values(self):
		plan = SimpleNamespace(
			specs={
				"Ledger": SimpleNamespace(
					target="SD YRP Ledger",
					ignored_fields={},
					field_map={},
					target_schema={
						"fields": [
							{
								"fieldname": "voucher_type",
								"fieldtype": "Link",
								"options": "DocType",
							}
						]
					},
				),
				"Delivery Challan": SimpleNamespace(target="YRP Delivery Challan"),
			}
		)
		source = SimpleNamespace(
			iter_external_references=lambda: iter(
				[
					{
						"source_doctype": "Ledger",
						"source_name": "LEDGER-1",
						"fieldname": "voucher_type",
						"dynamic": False,
						"value": "Delivery Challan",
					}
				]
			)
		)

		def exists(doctype, name=None):
			if doctype == "DocType":
				return name in {"DocType", "YRP Delivery Challan"}
			return False

		with patch("essdee_yrp.migration.live.frappe.db.exists", side_effect=exists):
			checked, supporting = _validate_external_references(plan, source)

		self.assertEqual(checked, 1)
		self.assertEqual(supporting, {})

	def test_action_reservation_uses_one_named_lock_and_always_releases_it(self):
		queries = []

		def sql(query, values=None):
			queries.append((query, values))
			return [[1]]

		with (
			patch(
				"essdee_yrp.essdee_yrp.doctype.sd_yrp_mrp_data_migration.sd_yrp_mrp_data_migration.frappe.local.conf",
				{"db_name": "target_db"},
			),
			patch(
				"essdee_yrp.essdee_yrp.doctype.sd_yrp_mrp_data_migration.sd_yrp_mrp_data_migration.frappe.db.sql",
				side_effect=sql,
			),
		):
			with _migration_action_reservation():
				pass

		self.assertIn("GET_LOCK", queries[0][0])
		self.assertIn("RELEASE_LOCK", queries[-1][0])
		self.assertEqual(queries[0][1][0], queries[-1][1][0])

	def test_worker_rejects_a_second_active_migration_record(self):
		with patch("essdee_yrp.migration.live.frappe.get_all", return_value=["MIG-OTHER"]):
			with self.assertRaisesRegex(MigrationError, "MIG-OTHER"):
				_assert_no_other_active_migration("MIG-CURRENT")

	def test_controller_reloads_its_status_under_row_lock(self):
		doc = SimpleNamespace(name="MIG-1", reload=Mock())
		with patch(
			"essdee_yrp.essdee_yrp.doctype.sd_yrp_mrp_data_migration.sd_yrp_mrp_data_migration.frappe.db.sql",
			return_value=[["MIG-1"]],
		) as sql:
			MRPDataMigration._lock_and_reload(doc)

		self.assertIn("FOR UPDATE", sql.call_args.args[0])
		doc.reload.assert_called_once_with()

	def test_reset_manifest_deletes_non_single_graph_and_preserves_singles(self):
		plan = SimpleNamespace(
			specs={
				"Parent": SimpleNamespace(target="Parent", is_child=False, source_schema={"issingle": 0}),
				"Supplier": SimpleNamespace(target="Supplier", is_child=False, source_schema={"issingle": 0}),
				"Settings": SimpleNamespace(target="Settings", is_child=False, source_schema={"issingle": 1}),
				"Child": SimpleNamespace(target="Child", is_child=True, source_schema={"issingle": 0}),
			},
			target_schemas={},
		)
		source = SimpleNamespace(
			iter_series=lambda: iter(
				[
					{"name": "PARENT-.#####", "current": 3},
					{"name": "PARENT-.#####", "current": 3},
					{"name": "", "current": 7},
				]
			)
		)
		manifest = _build_target_reset_manifest(plan, source)

		self.assertEqual(manifest["parent_target_doctypes"], ["Parent", "Supplier"])
		self.assertEqual(manifest["single_target_doctypes"], ["Settings"])
		self.assertEqual(manifest["child_target_doctypes"], ["Child"])
		self.assertEqual(manifest["source_series_names"], ["", "PARENT-.#####"])
		self.assertTrue(manifest["delete_generated_supplier_warehouses"])

	def test_reset_manifest_includes_contextual_target_child_tables(self):
		plan = SimpleNamespace(
			specs={
				"Item Production Detail": SimpleNamespace(
					target="YRP Item Production Detail",
					is_child=False,
					source_schema={"issingle": 0},
				),
				"Item Item Attribute": SimpleNamespace(
					target="YRP Item Item Attribute",
					is_child=True,
					source_schema={"issingle": 0},
				),
			},
			target_schemas={
				"YRP Item Production Detail": {
					"fields": [
						{
							"fieldname": "item_attributes",
							"fieldtype": "Table",
							"options": "YRP IPD Item Attribute",
						}
					]
				}
			},
		)
		source = SimpleNamespace(iter_series=lambda: iter([]))

		manifest = _build_target_reset_manifest(plan, source)

		self.assertEqual(
			manifest["child_target_doctypes"],
			["YRP IPD Item Attribute", "YRP Item Item Attribute"],
		)

	def test_physical_target_graph_includes_contextual_and_nested_children(self):
		plan = SimpleNamespace(
			specs={
				"Item Production Detail": SimpleNamespace(
					target="YRP Item Production Detail",
					table_option_map={"item_attributes": "YRP IPD Item Attribute"},
				),
				"Item Item Attribute": SimpleNamespace(
					target="YRP Item Item Attribute",
					table_option_map={},
				),
			},
			target_schemas={
				"YRP Item Production Detail": {
					"fields": [
						{
							"fieldname": "item_attributes",
							"fieldtype": "Table",
							"options": "YRP IPD Item Attribute",
						}
					]
				},
				"YRP IPD Item Attribute": {
					"fields": [
						{
							"fieldname": "values",
							"fieldtype": "Table MultiSelect",
							"options": "Nested Attribute Value",
						}
					]
				},
				"YRP Item Item Attribute": {"fields": []},
				"Nested Attribute Value": {"fields": []},
			},
		)

		self.assertEqual(
			_migration_physical_target_doctypes(plan),
			(
				"Nested Attribute Value",
				"YRP IPD Item Attribute",
				"YRP Item Item Attribute",
				"YRP Item Production Detail",
			),
		)

	def test_broken_link_manifest_uses_contextual_child_target(self):
		child_spec = SimpleNamespace(
			target="YRP Item Item Attribute",
			is_child=True,
			ignored_fields={},
			field_map={},
			target_schema={
				"fields": [{"fieldname": "mapping", "fieldtype": "Link", "options": "Old Mapping"}]
			},
		)
		parent_spec = SimpleNamespace(
			target="YRP Item Production Detail",
			field_map={},
			table_option_map={"item_attributes": "YRP IPD Item Attribute"},
			target_schema={"fields": []},
		)
		plan = SimpleNamespace(
			specs={
				"Item Item Attribute": child_spec,
				"Item Production Detail": parent_spec,
			},
			target_schemas={
				"YRP IPD Item Attribute": {
					"fields": [
						{
							"fieldname": "mapping",
							"fieldtype": "Link",
							"options": "YRP Item Item Attribute Mapping",
						}
					]
				}
			},
		)
		source = SimpleNamespace(
			iter_broken_links=lambda: iter(
				[
					{
						"source_doctype": "Item Item Attribute",
						"source_name": "ROW-1",
						"fieldname": "mapping",
						"value": "MISSING-MAP",
						"parenttype": "Item Production Detail",
						"parentfield": "item_attributes",
					}
				]
			)
		)

		self.assertEqual(
			_source_broken_link_manifest(plan, source),
			[
				{
					"target_doctype": "YRP IPD Item Attribute",
					"target_name": "ROW-1",
					"target_field": "mapping",
					"target_link_doctype": "YRP Item Item Attribute Mapping",
					"value": "MISSING-MAP",
				}
			],
		)

	def test_guarded_queue_entrypoints_mark_preflight_failures(self):
		for entrypoint, target in (
			(run_job_guarded, "essdee_yrp.migration.live.run_job"),
			(run_reset_job_guarded, "essdee_yrp.migration.live.run_reset_job"),
		):
			with (
				patch(target, side_effect=MigrationError("preflight")),
				patch(
					"essdee_yrp.migration.live.frappe.db.get_value",
					return_value="Queued",
				),
				patch("essdee_yrp.migration.live._mark_failed") as mark_failed,
				self.assertRaisesRegex(MigrationError, "preflight"),
			):
				entrypoint(migration_name="MIG-1")
			mark_failed.assert_called_once_with("MIG-1")

	def test_guarded_queue_entrypoints_do_not_fail_the_lock_owner(self):
		for entrypoint, target in (
			(run_job_guarded, "essdee_yrp.migration.live.run_job"),
			(run_reset_job_guarded, "essdee_yrp.migration.live.run_reset_job"),
		):
			with (
				patch(target, side_effect=MigrationAlreadyRunningError("already running")),
				patch("essdee_yrp.migration.live._mark_failed") as mark_failed,
				self.assertRaisesRegex(MigrationAlreadyRunningError, "already running"),
			):
				entrypoint(migration_name="MIG-1")
			mark_failed.assert_not_called()

	def test_reset_revalidates_profile_defaults_after_deletion(self):
		settings = SimpleNamespace(
			target_site="target.test",
			source_site="source.test",
			required_defaults={
				"IPD Settings.default_knitting_process": "Knitting",
				"IPD Settings.default_dyeing_process": "Dyeing",
			},
		)
		plan = SimpleNamespace(ready=True)
		source = SimpleNamespace(status=Mock(return_value={"site": "source.test", "maintenance_mode": True}))
		migration = SimpleNamespace()
		before = {"total": 0}
		after = {"total": 0}

		with ExitStack() as stack:
			for target, kwargs in (
				("essdee_yrp.migration.live.get_migration_settings", {"return_value": settings}),
				("essdee_yrp.migration.live.is_target_reset_enabled", {"return_value": True}),
				("essdee_yrp.migration.live._assert_target_site", {}),
				("essdee_yrp.migration.live._assert_no_other_active_migration", {}),
				("essdee_yrp.migration.live.frappe.get_doc", {"return_value": migration}),
				("essdee_yrp.migration.live.F15SourceBridge", {"return_value": source}),
				(
					"essdee_yrp.migration.live.build_live_schema_analysis",
					{"return_value": (plan, {"target_prerequisites": {}})},
				),
				("essdee_yrp.migration.live._validate_live_target_metadata", {}),
				("essdee_yrp.migration.live._source_broken_link_manifest", {"return_value": []}),
				("essdee_yrp.migration.live._source_snapshot", {"return_value": {}}),
				("essdee_yrp.migration.live._require_previous_snapshot", {}),
				(
					"essdee_yrp.migration.live._build_target_reset_manifest",
					{"return_value": {"single_target_doctypes": []}},
				),
				("essdee_yrp.migration.live._target_reset_counts", {"side_effect": [{}, {}]}),
				(
					"essdee_yrp.migration.live._include_reset_generated_audit_scope",
					{"side_effect": [before, after]},
				),
				(
					"essdee_yrp.migration.live._bind_reset_series_checkpoint",
					{"return_value": before},
				),
				("essdee_yrp.migration.live._mark_reset_started", {}),
				("essdee_yrp.migration.live._delete_target_reset_manifest", {}),
				("essdee_yrp.migration.live._nonzero_reset_counts", {"return_value": {}}),
				(
					"essdee_yrp.migration.live._target_stock_contract",
					{"return_value": ([], [], [])},
				),
				("essdee_yrp.migration.live._mark_reset_complete", {}),
				("essdee_yrp.migration.live.frappe.clear_cache", {}),
			):
				stack.enter_context(patch(target, **kwargs))
			validate_prerequisites = stack.enter_context(
				patch(
					"essdee_yrp.migration.live._validate_target_migration_prerequisites",
					return_value={},
				)
			)
			result = run_reset_job("MIG-1")

		validate_prerequisites.assert_called_once_with(
			[],
			plan=plan,
			source=source,
			required_defaults=settings.required_defaults,
		)
		self.assertEqual(result["preserved_target_prerequisites"], {})

	def test_migration_jobs_enqueue_only_after_the_queued_state_commits(self):
		with patch("essdee_yrp.migration.live.frappe.enqueue") as enqueue:
			enqueue_job("MIG-1", "dry_run", allow_missing_files=True)
			self.assertTrue(enqueue.call_args.kwargs["enqueue_after_commit"])
			self.assertEqual(
				enqueue.call_args.args[0],
				"essdee_yrp.migration.live.run_job_guarded",
			)

			enqueue.reset_mock()
			enqueue_reset_job("MIG-1")
			self.assertTrue(enqueue.call_args.kwargs["enqueue_after_commit"])
			self.assertEqual(
				enqueue.call_args.args[0],
				"essdee_yrp.migration.live.run_reset_job_guarded",
			)

	def test_reset_delete_never_deletes_a_preserved_single_table(self):
		manifest = {
			"parent_target_doctypes": ["Parent", "YRP Supplier"],
			"single_target_doctypes": ["Settings"],
			"child_target_doctypes": ["Child"],
			"source_series_names": ["PARENT-.#####"],
			"delete_generated_supplier_warehouses": True,
		}
		before = {
			"file_names": ["FILE-1", "FILE-2"],
			"reset_generated_deleted_document_names": [],
			"generated_supplier_warehouse_names": ["SUP-1"],
			"child_counts": {"Child": 2},
			"parent_counts": {"Parent": 1, "YRP Supplier": 1},
			"preserved_series_values": {"": 7, "PARENT-.#####": 3},
		}
		with (
			patch("essdee_yrp.migration.live._delete_reset_file") as delete_file,
			patch("essdee_yrp.migration.live.frappe.db.delete") as delete,
			patch("essdee_yrp.migration.live.frappe.db.sql") as sql,
			patch("essdee_yrp.migration.live.frappe.db.commit"),
			patch("essdee_yrp.migration.live.frappe.db.set_value"),
			patch("essdee_yrp.migration.live._update_progress") as update_progress,
		):
			_delete_target_reset_manifest("MIG-1", manifest, before)

		self.assertEqual(delete_file.call_args_list, [call("FILE-1"), call("FILE-2")])
		deleted_doctypes = [call.args[0] for call in delete.call_args_list]
		self.assertEqual(deleted_doctypes, ["Warehouse", "Child", "Parent", "YRP Supplier"])
		self.assertNotIn("Settings", deleted_doctypes)
		sql.assert_not_called()
		self.assertEqual(
			[call.args[1] for call in update_progress.call_args_list],
			[1, 2, 3, 5, 6, 7],
		)
		self.assertEqual(_nonzero_reset_counts({"parent_total": 0}), {})

	def test_reset_file_uses_physical_lifecycle_without_queueing(self):
		doc = SimpleNamespace(
			validate_protected_file=Mock(),
			_delete_file_on_disk=Mock(),
		)
		with (
			patch("essdee_yrp.migration.live.frappe.get_doc", return_value=doc),
			patch("essdee_yrp.migration.live.frappe.delete_doc") as delete_doc,
			patch("frappe.model.delete_doc.delete_dynamic_links") as delete_links,
		):
			_delete_reset_file("FILE-1")

		doc.validate_protected_file.assert_called_once_with()
		doc._delete_file_on_disk.assert_called_once_with()
		delete_doc.assert_called_once_with(
			"File",
			"FILE-1",
			ignore_permissions=True,
			force=True,
			for_reload=True,
			delete_permanently=True,
		)
		delete_links.assert_called_once_with("File", "FILE-1")

	def test_reset_retry_includes_only_exact_checkpointed_audit_identities(self):
		counts = {"total": 10}
		migration = SimpleNamespace(
			checkpoint_json=json.dumps(
				{
					"mode": "reset",
					"reset_started_on": "2026-08-25 21:29:47.466686",
					"reset_generated_deleted_document_names": [
						"DELETED-1",
						"DELETED-2",
					],
					"reset_generated_comment_names": ["COMMENT-1", "COMMENT-2"],
				}
			)
		)

		def get_all(doctype, **kwargs):
			requested = kwargs["filters"]["name"][1]
			return [name for name in requested if name != "DELETED-2"]

		with patch("essdee_yrp.migration.live.frappe.get_all", side_effect=get_all) as get_all_mock:
			result = _include_reset_generated_audit_scope(migration, counts)

		self.assertEqual(result["reset_generated_deleted_document_total"], 1)
		self.assertEqual(result["reset_generated_comment_total"], 2)
		self.assertEqual(result["reset_generated_audit_total"], 3)
		self.assertEqual(result["total"], 13)
		self.assertTrue(
			all(
				call.kwargs["filters"].keys() == {"name"} and call.kwargs["limit_page_length"] == 0
				for call in get_all_mock.call_args_list
			)
		)

	def test_fresh_reset_checkpoint_serializes_its_start_time(self):
		started_on = datetime(2026, 8, 25, 23, 46, 12, 123456)
		with (
			patch("essdee_yrp.migration.live.now_datetime", return_value=started_on),
			patch("essdee_yrp.migration.live.frappe.db.set_value") as set_value,
			patch("essdee_yrp.migration.live.frappe.db.commit"),
		):
			_mark_reset_started(
				"MIG-1",
				{"total": 5, "preserved_series_values": {"": 7}},
			)

		checkpoint = json.loads(set_value.call_args_list[0].args[2]["checkpoint_json"])
		self.assertEqual(checkpoint["reset_started_on"], str(started_on))
		self.assertEqual(checkpoint["preserved_series_values"], {"": 7})
		self.assertEqual(checkpoint["reset_generated_deleted_document_names"], [])
		self.assertEqual(checkpoint["reset_generated_comment_names"], [])

	def test_reset_counts_preserve_every_series_value_exactly(self):
		manifest = {
			"parent_target_doctypes": [],
			"single_target_doctypes": [],
			"child_target_doctypes": [],
			"source_series_names": ["", "SOURCE-.#####"],
			"delete_generated_supplier_warehouses": False,
		}
		with patch(
			"essdee_yrp.migration.live.frappe.db.sql",
			return_value=[["", 5207], ["TARGET-.#####", 91]],
		):
			before = _target_reset_counts(manifest)

		self.assertEqual(before["total"], 0)
		self.assertEqual(before["series_total"], 0)
		self.assertEqual(before["preserved_series_total"], 2)
		self.assertEqual(before["preserved_series_values"], {"": 5207, "TARGET-.#####": 91})

		with patch(
			"essdee_yrp.migration.live.frappe.db.sql",
			return_value=[["", 5207], ["TARGET-.#####", 92]],
		):
			after = _target_reset_counts(manifest, expected_identities=before)

		self.assertEqual(after["preserved_series_mismatch_total"], 1)
		self.assertEqual(_nonzero_reset_counts(after), {"preserved_series_mismatch_total": 1})

	def test_reset_retry_keeps_the_first_series_checkpoint(self):
		before = {
			"preserved_series_values": {"": 5207, "TARGET-.#####": 91},
			"preserved_series_total": 2,
			"preserved_series_mismatch_total": 0,
			"preserved_series_mismatches": [],
		}
		migration = SimpleNamespace(
			checkpoint_json=json.dumps(
				{
					"mode": "reset",
					"preserved_series_values": {
						"": 5207,
						"TARGET-.#####": 91,
					},
				}
			)
		)
		bound = _bind_reset_series_checkpoint(migration, before)
		self.assertEqual(bound["preserved_series_values"], before["preserved_series_values"])

		before["preserved_series_values"] = {"": 5207, "TARGET-.#####": 92}
		with self.assertRaisesRegex(MigrationError, "after the first reset attempt"):
			_bind_reset_series_checkpoint(migration, before)

	def test_fresh_reviewed_reset_discards_old_load_checkpoint(self):
		migration = SimpleNamespace(
			checkpoint_json=json.dumps({"version": 2, "doctypes": {"Item": {"processed": 2}}}),
			report_json=json.dumps({"mode": "dry_run", "failed": 0}),
		)
		before = {"preserved_series_values": {"TARGET-": 91}}
		bound = _bind_reset_series_checkpoint(migration, before)
		self.assertEqual(bound["preserved_series_values"], {"TARGET-": 91})
		self.assertIsNone(bound["reset_started_on"])

	def test_reset_rejects_old_load_checkpoint_without_successful_dry_run(self):
		for report in ({}, {"mode": "migrate"}, {"mode": "dry_run", "failed": 1}):
			with self.subTest(report=report):
				migration = SimpleNamespace(
					checkpoint_json=json.dumps({"version": 2, "doctypes": {"Item": {}}}),
					report_json=json.dumps(report),
				)
				with self.assertRaisesRegex(MigrationError, "non-reset checkpoint"):
					_bind_reset_series_checkpoint(migration, {"preserved_series_values": {}})

	def test_reset_post_counts_reinventory_the_complete_current_scope(self):
		manifest = {
			"parent_target_doctypes": [],
			"single_target_doctypes": [],
			"child_target_doctypes": [],
			"source_series_names": [],
			"delete_generated_supplier_warehouses": True,
		}
		expected = {
			"file_names": ["OLD-FILE"],
			"generated_supplier_warehouse_names": ["OLD-WAREHOUSE"],
			"preserved_series_values": {"WO-": 40},
		}
		with (
			patch(
				"essdee_yrp.migration.live._target_reset_file_names",
				return_value=["NEW-FILE"],
			),
			patch(
				"essdee_yrp.migration.live._generated_supplier_warehouse_names",
				return_value=["NEW-WAREHOUSE"],
			),
			patch(
				"essdee_yrp.migration.live._target_series_values",
				return_value={"WO-": 40},
			),
			patch(
				"essdee_yrp.migration.live._existing_document_names",
				side_effect=lambda doctype, _names: ["OLD-FILE" if doctype == "File" else "OLD-WAREHOUSE"],
			),
		):
			after = _target_reset_counts(manifest, expected_identities=expected)

		self.assertEqual(after["file_names"], ["NEW-FILE", "OLD-FILE"])
		self.assertEqual(
			after["generated_supplier_warehouse_names"],
			["NEW-WAREHOUSE", "OLD-WAREHOUSE"],
		)
		self.assertEqual(after["total"], 4)

	def test_reset_files_include_only_non_single_parent_graph(self):
		manifest = {
			"parent_target_doctypes": ["Parent"],
			"single_target_doctypes": ["Settings"],
			"child_target_doctypes": ["Child"],
		}
		file_rows = [
			SimpleNamespace(
				name="FILE-PARENT",
				attached_to_doctype="Parent",
				attached_to_name="P-1",
			),
			SimpleNamespace(
				name="FILE-CHILD-DELETE",
				attached_to_doctype="Child",
				attached_to_name="C-1",
			),
			SimpleNamespace(
				name="FILE-CHILD-PRESERVE",
				attached_to_doctype="Child",
				attached_to_name="C-SETTINGS",
			),
		]

		def get_all(doctype, **kwargs):
			return file_rows if doctype == "File" else ["C-1"]

		with patch("essdee_yrp.migration.live.frappe.get_all", side_effect=get_all) as get_all_mock:
			names = _target_reset_file_names(manifest)

		self.assertEqual(names, ["FILE-PARENT", "FILE-CHILD-DELETE"])
		self.assertTrue(get_all_mock.call_args_list)
		self.assertTrue(
			all(call.kwargs.get("limit_page_length") == 0 for call in get_all_mock.call_args_list)
		)
		child_call = next(call for call in get_all_mock.call_args_list if call.args[0] == "Child")
		self.assertEqual(
			child_call.kwargs["filters"]["name"],
			["in", ["C-1", "C-SETTINGS"]],
		)

	def test_generated_supplier_warehouse_scope_survives_a_missing_supplier(self):
		manifest = {"delete_generated_supplier_warehouses": True}
		with patch(
			"essdee_yrp.migration.live.frappe.db.sql",
			return_value=[["SUP-ORPHAN"]],
		) as sql:
			names = _generated_supplier_warehouse_names(manifest)

		self.assertEqual(names, ["SUP-ORPHAN"])
		self.assertNotIn("JOIN", sql.call_args.args[0].upper())

	def test_target_reset_enable_flag_parses_zero_as_disabled(self):
		with patch(
			"essdee_yrp.migration.config.frappe",
			SimpleNamespace(conf={"essdee_yrp_allow_target_reset": "0"}),
		):
			self.assertFalse(is_target_reset_enabled())
		with patch(
			"essdee_yrp.migration.config.frappe",
			SimpleNamespace(conf={"essdee_yrp_allow_target_reset": "1"}),
		):
			self.assertTrue(is_target_reset_enabled())

	def test_target_migration_prerequisites_require_only_default_received_type(self):
		values = {
			("SD YRP IPD Settings", "item_group"): "Products",
			("SD YRP IPD Settings", "default_cutting_process"): "Cutting",
			("SD YRP IPD Settings", "default_knitting_process"): "Knitting",
			("SD YRP IPD Settings", "default_dyeing_process"): "Dyeing",
			("SD YRP IPD Settings", "default_packing_process"): "Packing",
			("SD YRP IPD Settings", "default_pack_in_stage"): "Piece",
			("SD YRP IPD Settings", "default_packing_attribute"): "Colour",
			("SD YRP IPD Settings", "default_pack_out_stage"): "Pack",
			("SD YRP IPD Settings", "default_stitching_process"): "Stitching",
			("SD YRP IPD Settings", "default_stitching_in_stage"): "Cut",
			("SD YRP IPD Settings", "default_stitching_attribute"): "Panel",
			("SD YRP IPD Settings", "default_stitching_out_stage"): "Piece",
			("SD YRP IPD Settings", "default_set_item_attribute"): "Part",
			("YRP Stock Settings", "default_received_type"): "Accepted",
		}
		dimensions = [
			{
				"dimension_doctype": "SD YRP Lot",
				"fieldname": "lot",
				"label": "Lot",
				"mandatory": 1,
				"in_valuation": 1,
				"is_production_group": 1,
			},
			{
				"dimension_doctype": "YRP Received Type",
				"fieldname": "received_type",
				"label": "Received Type",
				"mandatory": 1,
				"in_valuation": 1,
				"is_production_group": 0,
			},
		]
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_single_value",
				side_effect=lambda doctype, fieldname: values[(doctype, fieldname)],
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
		):
			result = _validate_target_migration_prerequisites(dimensions)

		self.assertEqual(result["ipd_settings"]["item_group"], "Products")
		self.assertEqual(result["stock_settings"], {"default_received_type": "Accepted"})
		self.assertEqual(
			[row["fieldname"] for row in result["stock_dimensions"]],
			["lot", "received_type"],
		)

	def test_target_migration_prerequisites_reject_missing_and_unsafe_dimensions(self):
		def get_value(doctype, fieldname):
			if (doctype, fieldname) == ("SD YRP IPD Settings", "default_cutting_process"):
				return None
			return "Configured Value"

		dimensions = [
			{
				"dimension_doctype": "SD YRP Lot",
				"fieldname": "lot",
				"mandatory": 1,
				"in_valuation": 1,
				"is_production_group": 1,
			},
			{
				"dimension_doctype": "YRP Received Type",
				"fieldname": "received_type",
				"mandatory": 1,
				"in_valuation": 0,
				"is_production_group": 0,
			},
		]
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_single_value",
				side_effect=get_value,
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
			self.assertRaisesRegex(
				MigrationError,
				"default_cutting_process is required[\\s\\S]*received_type[\\s\\S]*in_valuation=1",
			),
		):
			_validate_target_migration_prerequisites(dimensions)

	def test_empty_target_ipd_settings_use_production_api_and_profile_defaults(self):
		stock_values = {
			("YRP Stock Settings", "default_received_type"): "Accepted",
		}
		dimensions = [
			{
				"dimension_doctype": "SD YRP Lot",
				"fieldname": "lot",
				"mandatory": 1,
				"in_valuation": 1,
				"is_production_group": 1,
			},
			{
				"dimension_doctype": "YRP Received Type",
				"fieldname": "received_type",
				"mandatory": 1,
				"in_valuation": 1,
				"is_production_group": 0,
			},
		]
		source_ipd_settings = {
			"doctype": "IPD Settings",
			"name": "IPD Settings",
			"item_group": "Products",
			"default_cutting_process": "Cutting",
			"default_packing_process": "Packing",
			"default_pack_in_stage": "Piece",
			"default_packing_attribute": "Colour",
			"default_pack_out_stage": "Pack",
			"default_stitching_process": "Stitching",
			"default_stitching_in_stage": "Cut",
			"default_stitching_attribute": "Panel",
			"default_stitching_out_stage": "Piece",
			"default_set_item_attribute": "Part",
		}
		plan = SimpleNamespace(
			specs={
				"Item Group": SimpleNamespace(target="Item Group", is_child=False),
				"Item Attribute": SimpleNamespace(target="Item Attribute", is_child=False),
				"Item Attribute Value": SimpleNamespace(target="Item Attribute Value", is_child=False),
				"Process": SimpleNamespace(target="YRP Process", is_child=False),
				"Supplier": SimpleNamespace(target="YRP Supplier", is_child=False),
				"GRN Item Type": SimpleNamespace(target="YRP Received Type", is_child=False),
			}
		)
		source = SimpleNamespace(
			iter_documents=lambda doctype, **_kwargs: iter(
				[source_ipd_settings] if doctype == "IPD Settings" else []
			),
			document_exists=lambda _doctype, _value: True,
		)
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_single_value",
				side_effect=lambda doctype, fieldname: stock_values.get((doctype, fieldname)),
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=False),
		):
			result = _validate_target_migration_prerequisites(
				dimensions,
				plan=plan,
				source=source,
				required_defaults={
					"IPD Settings.default_knitting_process": "Knitting",
					"IPD Settings.default_dyeing_process": "Dyeing",
				},
			)

		self.assertEqual(result["ipd_settings"]["default_cutting_process"], "Cutting")
		self.assertEqual(result["ipd_settings"]["default_knitting_process"], "Knitting")
		self.assertEqual(
			result["ipd_settings_sources"],
			{
				"item_group": "production_api",
				"default_cutting_process": "production_api",
				"default_knitting_process": "migration_profile",
				"default_dyeing_process": "migration_profile",
				"default_packing_process": "production_api",
				"default_pack_in_stage": "production_api",
				"default_packing_attribute": "production_api",
				"default_pack_out_stage": "production_api",
				"default_stitching_process": "production_api",
				"default_stitching_in_stage": "production_api",
				"default_stitching_attribute": "production_api",
				"default_stitching_out_stage": "production_api",
				"default_set_item_attribute": "production_api",
			},
		)

	def test_target_migration_prerequisites_parse_string_check_values(self):
		dimensions = [
			{
				"dimension_doctype": "SD YRP Lot",
				"fieldname": "lot",
				"mandatory": "1",
				"in_valuation": "1",
				"is_production_group": "1",
			},
			{
				"dimension_doctype": "YRP Received Type",
				"fieldname": "received_type",
				"mandatory": "1",
				"in_valuation": "1",
				"is_production_group": "0",
			},
		]
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_single_value",
				return_value="Configured Value",
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
		):
			result = _validate_target_migration_prerequisites(dimensions)

		self.assertEqual(result["stock_dimensions"][1]["is_production_group"], "0")

	def test_target_migration_prerequisites_resolve_links_from_frozen_source_after_reset(self):
		values = {
			("SD YRP IPD Settings", fieldname): value
			for fieldname, value in {
				"item_group": "Products",
				"default_primary_attribute": "Size",
				"default_cutting_process": "Cutting",
				"default_knitting_process": "Knitting",
				"default_dyeing_process": "Dyeing",
				"default_packing_process": "Packing",
				"default_pack_in_stage": "Piece",
				"default_packing_attribute": "Colour",
				"default_pack_out_stage": "Pack",
				"default_stitching_process": "Stitching",
				"default_stitching_in_stage": "Cut",
				"default_stitching_attribute": "Panel",
				"default_stitching_out_stage": "Piece",
				"default_set_item_attribute": "Part",
			}.items()
		}
		values.update(
			{
				("YRP Stock Settings", "default_received_type"): "Accepted",
			}
		)
		dimensions = [
			{
				"dimension_doctype": "SD YRP Lot",
				"fieldname": "lot",
				"mandatory": 1,
				"in_valuation": 1,
				"is_production_group": 1,
			},
			{
				"dimension_doctype": "YRP Received Type",
				"fieldname": "received_type",
				"mandatory": 1,
				"in_valuation": 1,
				"is_production_group": 0,
			},
		]
		plan = SimpleNamespace(
			specs={
				"Item Group": SimpleNamespace(target="Item Group", is_child=False),
				"Item Attribute": SimpleNamespace(target="Item Attribute", is_child=False),
				"Item Attribute Value": SimpleNamespace(target="Item Attribute Value", is_child=False),
				"Process": SimpleNamespace(target="YRP Process", is_child=False),
				"Supplier": SimpleNamespace(target="YRP Supplier", is_child=False),
				"GRN Item Type": SimpleNamespace(target="YRP Received Type", is_child=False),
			}
		)
		source = SimpleNamespace(document_exists=lambda doctype, value: True)
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_single_value",
				side_effect=lambda doctype, fieldname: values[(doctype, fieldname)],
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=False),
		):
			result = _validate_target_migration_prerequisites(dimensions, plan=plan, source=source)

		self.assertEqual(result["stock_settings"]["default_received_type"], "Accepted")

	def test_missing_link_doctype_uses_structured_failure_result(self):
		with patch("essdee_yrp.migration.live.frappe.db.exists", return_value=False):
			self.assertEqual(
				_broken_static_link_count("Parent", "reference", "Missing Master", is_single=False),
				{
					"total": 1,
					"audited": 0,
					"unexpected": 1,
					"samples": ["missing target DocType Missing Master"],
				},
			)

	def test_value_audit_flattens_children_with_written_parent_metadata(self):
		plan = SimpleNamespace(
			target_schemas={
				"Parent": {
					"fields": [
						{
							"fieldname": "items",
							"fieldtype": "Table",
							"options": "Child",
						}
					]
				},
				"Child": {"fields": [{"fieldname": "value", "fieldtype": "Data"}]},
			}
		)
		grouped = {}
		skipped = _collect_expected_value_rows(
			{
				"doctype": "Parent",
				"name": "P-1",
				"title": "One",
				"items": [
					{
						"doctype": "Child",
						"name": "C-1",
						"idx": 99,
						"value": "A",
					}
				],
			},
			plan,
			grouped,
		)
		self.assertEqual(skipped, 0)
		self.assertEqual(grouped["Parent"], [{"name": "P-1", "title": "One"}])
		self.assertEqual(
			grouped["Child"],
			[
				{
					"name": "C-1",
					"idx": 99,
					"value": "A",
					"parent": "P-1",
					"parenttype": "Parent",
					"parentfield": "items",
				}
			],
		)

	def test_value_audit_uses_database_equivalent_numeric_and_json_comparison(self):
		self.assertTrue(_same_migrated_value(1, 1.0, "Float"))
		self.assertTrue(_same_migrated_value("1619.333333333", "1619.333", "Float", numeric_scale=3))
		self.assertFalse(_same_migrated_value("1619.333333333", "1619.333", "Float"))
		self.assertTrue(_same_migrated_value({"b": 2, "a": 1}, '{"a":1,"b":2}', "JSON"))
		self.assertFalse(_same_migrated_value(None, "", "Data"))

	def test_value_audit_accepts_only_exact_file_lifecycle_attachment_url(self):
		with patch("essdee_yrp.migration.live.frappe.db.exists", return_value="FILE-1") as exists:
			self.assertTrue(
				_is_verified_attachment_url(
					"SD YRP Product Image", "IMG-1", "image", "/files/renamed.png", "Attach Image"
				)
			)
		exists.assert_called_once_with(
			"File",
			{
				"is_folder": 0,
				"attached_to_doctype": "SD YRP Product Image",
				"attached_to_name": "IMG-1",
				"attached_to_field": "image",
				"file_url": "/files/renamed.png",
			},
		)
		self.assertFalse(
			_is_verified_attachment_url(
				"SD YRP Product Image", "IMG-1", "title", "/files/renamed.png", "Data"
			)
		)

	def test_attachment_relocation_requires_matching_file_identity_and_bytes(self):
		plan = SimpleNamespace(
			specs={
				"Signature": SimpleNamespace(
					target="SD YRP Signature",
					source_schema={"issingle": 0},
					field_map={"signature": "signature"},
				)
			}
		)
		source = SimpleNamespace(
			iter_files=lambda **_kwargs: iter(
				[
					{
						"name": "FILE-1",
						"file_url": "/files/old.jpg",
						"content_hash": "abc",
						"file_size": 12,
						"is_private": 0,
						"app_references": [
							{
								"doctype": "Signature",
								"name": "SIGN-1",
								"fieldname": "signature",
								"fieldtype": "Attach Image",
							}
						],
					}
				]
			),
		)
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value={
				"content_hash": "abc",
				"file_size": 12,
				"is_private": 0,
				"file_url": "/files/new.jpg",
			},
		):
			relocations = _verified_attachment_url_relocations(plan, source)
		with patch("essdee_yrp.migration.live.frappe.db.exists", return_value=False):
			self.assertTrue(
				_is_verified_attachment_url(
					"SD YRP Signature",
					"SIGN-1",
					"signature",
					"/files/new.jpg",
					"Attach Image",
					expected_url="/files/old.jpg",
					verified_relocations=relocations,
				)
			)
			self.assertFalse(
				_is_verified_attachment_url(
					"SD YRP Signature",
					"SIGN-1",
					"signature",
					"/files/other.jpg",
					"Attach Image",
					expected_url="/files/old.jpg",
					verified_relocations=relocations,
				)
			)

	def test_supplier_alias_normalizes_master_and_supplier_warehouse_links(self):
		references = {"supplier_aliases": {"Sivan Motor Works": "Sivan Motors Works"}}
		with patch("yrp.attribute_links.fields", return_value={}):
			supplier = {"doctype": "Supplier", "name": "Sivan Motor Works"}
			_apply_contextual_defaults(supplier, {"fields": []}, references)
			self.assertEqual(supplier["name"], "Sivan Motors Works")
			bill = {
				"doctype": "YRP Bill Tracking",
				"name": "VBT-1",
				"supplier": "Sivan Motor Works",
				"warehouse": "Sivan Motor Works",
			}
			_apply_contextual_defaults(
				bill,
				{
					"fields": [
						{"fieldname": "supplier", "fieldtype": "Link", "options": "Supplier"},
						{"fieldname": "warehouse", "fieldtype": "Link", "options": "Warehouse"},
					]
				},
				references,
			)
		self.assertEqual(bill["supplier"], "Sivan Motors Works")
		self.assertEqual(bill["warehouse"], "Sivan Motors Works")

	def _merged_supplier_fixture(self):
		old = {
			"doctype": "Supplier",
			"name": "S-0092",
			"modified": "2023-08-26 14:58:00.692512",
			"disabled": 1,
			"gstin": None,
			"deparments": [{"doctype": "Supplier Department", "name": "ab11481237", "idx": 1}],
		}
		new = {
			"doctype": "Supplier",
			"name": "CHANCHAL TAPES",
			"modified": "2025-07-01 13:12:22.468783",
			"disabled": 0,
			"gstin": "33BKVPS2685F1ZK",
			"deparments": [{"doctype": "Supplier Department", "name": "87f9972a99", "idx": 1}],
		}
		references = {
			"supplier_aliases": {
				"S-0092": "CHANCHAL TAPES",
				"CHANCHAL TAPES": "CHANCHAL TAPES",
				"LONE SUPPLIER": "LONE SUPPLIER",
			}
		}
		plan = SimpleNamespace(
			target_schemas={
				"Supplier": {"fields": [{"fieldname": "deparments", "fieldtype": "Table MultiSelect"}]}
			}
		)

		def transform(source_document, _plan):
			return {
				**source_document,
				"deparments": [
					{**row, "doctype": "YRP Supplier Department"} for row in source_document["deparments"]
				],
			}

		return old, new, references, plan, transform

	def test_merged_suppliers_take_newest_parent_and_every_department_row(self):
		old, new, references, plan, transform = self._merged_supplier_fixture()
		siblings = _supplier_alias_siblings(references)
		self.assertEqual(siblings, {"S-0092": ["CHANCHAL TAPES"], "CHANCHAL TAPES": ["S-0092"]})
		results = []
		for current, other in ((old, new), (new, old)):
			source = Mock()
			source.iter_documents.return_value = [other]
			with patch("essdee_yrp.migration.live.transform_document", side_effect=transform):
				results.append(_transform_source_document("Supplier", current, siblings, source, plan))
			source.iter_documents.assert_called_once_with("Supplier", names=[other["name"]])
		self.assertEqual(results[0], results[1])
		self.assertEqual(results[0]["name"], "CHANCHAL TAPES")
		self.assertEqual((results[0]["disabled"], results[0]["gstin"]), (0, "33BKVPS2685F1ZK"))
		self.assertEqual([row["name"] for row in results[0]["deparments"]], ["87f9972a99", "ab11481237"])

	def test_unmerged_documents_are_transformed_alone(self):
		old, _new, references, plan, transform = self._merged_supplier_fixture()
		source = Mock()
		with patch("essdee_yrp.migration.live.transform_document", side_effect=transform):
			result = _transform_source_document(
				"YRP Bill Tracking", old, _supplier_alias_siblings(references), source, plan
			)
		source.iter_documents.assert_not_called()
		self.assertEqual(result["name"], "S-0092")

	def test_value_audit_compares_merged_supplier_with_newest_source(self):
		old, new, references, plan, transform = self._merged_supplier_fixture()
		plan.parent_doctypes = ("Supplier",)
		plan.specs = {"Supplier": SimpleNamespace(target="Supplier")}
		source = Mock()
		source.reference_data.return_value = references
		source.iter_documents.side_effect = lambda _doctype, **kwargs: [new] if kwargs.get("names") else [old]
		audit = Mock(
			return_value={
				"documents": 1,
				"values": 1,
				"skipped_password_values": 0,
				"normalized_attachment_urls": [],
				"normalized_numeric_values": [],
				"failures": [],
			}
		)
		with ExitStack() as stack:
			stack.enter_context(patch("essdee_yrp.migration.live.transform_document", side_effect=transform))
			stack.enter_context(patch("essdee_yrp.migration.live._verified_attachment_url_relocations"))
			stack.enter_context(
				patch("essdee_yrp.migration.live._resolve_and_validate_required_target_values")
			)
			stack.enter_context(patch("essdee_yrp.migration.live._update_progress"))
			stack.enter_context(patch("essdee_yrp.migration.live._verify_transformed_value_batch", audit))
			_verify_source_values(plan, source, "MIG-1")
		[expected] = audit.call_args.args[0]
		self.assertEqual((expected["disabled"], expected["gstin"]), (0, "33BKVPS2685F1ZK"))

	def test_stitching_major_value_uses_source_master_attribute_identity(self):
		from yrp.attribute_value_identity import attribute_value_name

		document = {
			"doctype": "YRP Item Production Detail",
			"name": "IPD-1",
			"stiching_attribute": "Panel",
			"stiching_major_attribute_value": "Top",
		}
		references = {
			"attribute_value_pairs": {"Top": ["Part"]},
			"source_attribute_value_attributes": {},
		}
		with patch("yrp.attribute_links.fields", return_value={}):
			_apply_contextual_defaults(document, {"fields": []}, references)
		self.assertEqual(
			document["stiching_major_attribute_value"],
			attribute_value_name("Part", "Top"),
		)

	def test_registered_stitching_major_value_keeps_stitching_attribute_fallback(self):
		from yrp.attribute_value_identity import attribute_value_name

		document = {
			"doctype": "YRP Item Production Detail",
			"name": "IPD-1",
			"stiching_attribute": "Panel",
			"stiching_major_attribute_value": "Front",
		}
		references = {
			"attribute_value_pairs": {"Front": ["Panel", "Type"]},
			"source_attribute_value_attributes": {},
		}
		registry = {"YRP Item Production Detail": ["stiching_major_attribute_value"]}
		with patch("yrp.attribute_links.fields", return_value=registry):
			_apply_contextual_defaults(document, {"fields": []}, references)
		self.assertEqual(
			document["stiching_major_attribute_value"],
			attribute_value_name("Panel", "Front"),
		)

	def test_single_identity_is_counted_without_querying_a_physical_table(self):
		plan = SimpleNamespace(target_schemas={"SD YRP Company Settings": {"issingle": 1, "fields": []}})
		pending = {}
		expected = {}
		_collect_document_identities(
			{"doctype": "SD YRP Company Settings", "name": "SD YRP Company Settings"},
			plan,
			pending,
			expected,
		)
		self.assertEqual(pending, {})
		self.assertEqual(expected, {"SD YRP Company Settings": 1})

	def test_generated_child_identity_is_counted_without_a_source_name(self):
		plan = SimpleNamespace(
			target_schemas={"SD YRP Essdee Purchase Invoice Item": {"issingle": 0, "fields": []}}
		)
		pending = {}
		expected = {}
		_collect_document_identities(
			{
				"doctype": "SD YRP Essdee Purchase Invoice Item",
				"parent": "PI-1",
				"parenttype": "YRP Purchase Invoice",
				"parentfield": "essdee_items",
				"idx": 1,
			},
			plan,
			pending,
			expected,
		)
		self.assertEqual(pending, {})
		self.assertEqual(expected, {"SD YRP Essdee Purchase Invoice Item": 1})

	def test_value_audit_uses_child_position_for_generated_rows(self):
		doctype = "SD YRP Essdee Purchase Invoice Item"
		document = {
			"doctype": doctype,
			"item": "ITEM-1",
			"parent": "PI-1",
			"parenttype": "YRP Purchase Invoice",
			"parentfield": "essdee_items",
			"idx": 1,
		}
		actual = {"name": "generated-name", **document}
		actual.pop("doctype")
		plan = SimpleNamespace(
			target_schemas={
				doctype: {
					"issingle": 0,
					"fields": [{"fieldname": "item", "fieldtype": "Link"}],
				}
			}
		)

		def sql(query, _values=None, **_kwargs):
			return [] if "information_schema" in query else [actual]

		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_table_columns",
				return_value=[
					"name",
					"item",
					"parent",
					"parenttype",
					"parentfield",
					"idx",
				],
			),
			patch("essdee_yrp.migration.live.frappe.db.sql", side_effect=sql),
		):
			result = _verify_transformed_value_batch([document], plan)

		self.assertEqual(result["documents"], 1)
		self.assertEqual(result["failures"], [])

	def test_orphan_attachment_metadata_is_preserved_and_missing_blob_audited(self):
		row = {
			"name": "FILE-ORPHAN",
			"file_name": "orphan.png",
			"file_url": "/private/files/orphan.png",
			"file_size": 10,
			"content_hash": "hash-1",
			"is_private": 1,
			"attached_to_doctype": "Product Sub brand",
			"attached_to_name": "DELETED-PARENT",
			"attached_to_field": "sub_brand_image",
			"missing_blob": 1,
			"orphan_attachment": 1,
		}
		row["source_file_metadata"] = {
			key: value for key, value in row.items() if key not in {"missing_blob", "orphan_attachment"}
		}
		source = SimpleNamespace(
			settings=configured_settings(),
			file_status=lambda: {
				"site": "source.test",
				"file_count": 1,
				"file_bytes": 10,
				"unique_content_count": 1,
				"unique_content_bytes": 10,
				"max_file_size": 10,
			},
			iter_files=lambda **_kwargs: iter([row]),
		)
		plan = SimpleNamespace(
			specs={"Product Sub brand": SimpleNamespace(target="SD YRP Product Sub brand", field_map={})}
		)
		checkpoint = {"version": 2, "doctypes": {}}
		with (
			patch("essdee_yrp.migration.live._load_checkpoint", return_value=checkpoint),
			patch(
				"essdee_yrp.migration.live.frappe.db.get_table_columns",
				return_value=list(row["source_file_metadata"]),
			),
			patch.object(FrappeBulkTarget, "_bulk_upsert"),
			patch("essdee_yrp.migration.live._prepare_file_settings"),
			patch("essdee_yrp.migration.live._restore_file_settings"),
			patch("essdee_yrp.migration.live.frappe.db.set_value"),
			patch("essdee_yrp.migration.live.frappe.db.commit"),
			patch.object(FrappeBulkTarget, "upsert_missing_file_metadata") as upsert,
		):
			result = _run_files("MIG-1", plan, source, dry_run=False, allow_missing_files=True)

		upsert.assert_called_once_with(row, plan)
		self.assertEqual(result["processed"], 1)
		self.assertEqual(result["orphan_attachment_count"], 1)
		self.assertEqual(checkpoint["files"]["orphan_attachment_names"], ["FILE-ORPHAN"])
		self.assertEqual(checkpoint["files"]["missing_blob_names"], ["FILE-ORPHAN"])

	def test_selected_attachment_bridge_arguments_are_explicit(self):
		bridge = F15SourceBridge(configured_settings())
		with patch.object(bridge, "_run", return_value=iter([{"file_count": 2}])) as run:
			self.assertEqual(bridge.file_status(names=["FILE-2", "FILE-1"])["file_count"], 2)
		run.assert_called_once_with(["file-status", "--names-json", '["FILE-1", "FILE-2"]'])

	def test_series_bridge_is_fixed_to_the_source_series_command(self):
		bridge = F15SourceBridge(configured_settings())
		with patch.object(
			bridge,
			"_run",
			return_value=iter([{"name": "WO-", "current": 42}]),
		) as run:
			self.assertEqual(
				list(bridge.iter_series()),
				[{"name": "WO-", "current": 42}],
			)
		run.assert_called_once_with(["series"])

		with patch.object(bridge, "_run", return_value=iter([])) as run:
			self.assertEqual(
				list(bridge.iter_files(names=["FILE-2", "FILE-1"], allow_missing=True)),
				[],
			)
		run.assert_called_once_with(
			[
				"files",
				"--names-json",
				'["FILE-1", "FILE-2"]',
				"--allow-missing",
			]
		)

	def test_configured_default_can_resolve_from_frozen_source_master(self):
		settings = configured_settings()
		settings = MigrationSettings(
			**{
				**settings.__dict__,
				"required_defaults": {"Lot BOM.process_name": "Packing"},
			}
		)
		plan = SimpleNamespace(
			target_schemas={
				"SD YRP Lot BOM": {
					"fields": [
						{
							"fieldname": "process_name",
							"fieldtype": "Link",
							"options": "YRP Process",
						}
					]
				}
			},
			specs={
				"Lot BOM": SimpleNamespace(target="SD YRP Lot BOM", is_child=True),
				"Process": SimpleNamespace(target="YRP Process", is_child=False),
			},
		)
		source = SimpleNamespace(document_exists=lambda doctype, name: True)
		with patch("essdee_yrp.migration.live.frappe.db.exists", return_value=False):
			_validate_configured_default_contract(plan, settings, source)

	def test_unknown_configured_default_fails_schema_analysis(self):
		settings = configured_settings()
		settings = MigrationSettings(
			**{
				**settings.__dict__,
				"required_defaults": {"Lot BOM.misspelled_field": "Packing"},
			}
		)
		plan = SimpleNamespace(
			target_schemas={"SD YRP Lot BOM": {"fields": []}},
			specs={"Lot BOM": SimpleNamespace(target="SD YRP Lot BOM")},
		)
		with self.assertRaisesRegex(MigrationError, "Unknown configured migration default"):
			_validate_configured_default_contract(plan, settings, SimpleNamespace())

	def test_migration_contract_fingerprint_includes_server_defaults(self):
		base = configured_settings()
		changed = MigrationSettings(
			**{
				**base.__dict__,
				"required_defaults": {"Lot BOM.process_name": "Packing"},
			}
		)
		plan = SimpleNamespace(target_schemas={}, specs={})
		self.assertNotEqual(
			_migration_contract_fingerprint(base, plan),
			_migration_contract_fingerprint(changed, plan),
		)

	def test_source_snapshot_fingerprint_includes_target_prerequisites(self):
		settings = configured_settings()
		plan = SimpleNamespace(target_schemas={}, specs={})
		status = {
			"snapshot_fingerprint": "source-1",
			"total_parent_records": 1,
		}
		before = _source_snapshot(
			settings,
			status,
			[],
			plan,
			{"stock_settings": {"default_received_type": "Accepted"}},
		)
		after = _source_snapshot(
			settings,
			status,
			[],
			plan,
			{"stock_settings": {"default_received_type": "Fresh"}},
		)
		self.assertNotEqual(
			before["target_prerequisite_fingerprint"],
			after["target_prerequisite_fingerprint"],
		)

	def test_migrate_requires_the_exact_dry_run_snapshot(self):
		migration = SimpleNamespace(
			report_json=json.dumps({"source_snapshot": {"migration_contract_fingerprint": "before"}})
		)
		_require_previous_snapshot(
			migration,
			"migrate",
			{"migration_contract_fingerprint": "before"},
		)
		with self.assertRaisesRegex(MigrationError, "changed after the previous"):
			_require_previous_snapshot(
				migration,
				"migrate",
				{"migration_contract_fingerprint": "after"},
			)

	def test_verify_allows_verifier_revision_but_not_source_change(self):
		migration = SimpleNamespace(
			report_json=json.dumps(
				{
					"source_snapshot": {
						"snapshot_fingerprint": "source-1",
						"migration_contract_fingerprint": "before",
					}
				}
			)
		)
		_require_previous_snapshot(
			migration,
			"verify",
			{
				"snapshot_fingerprint": "source-1",
				"migration_contract_fingerprint": "after",
			},
		)
		with self.assertRaisesRegex(MigrationError, "snapshot_fingerprint"):
			_require_previous_snapshot(
				migration,
				"verify",
				{
					"snapshot_fingerprint": "source-2",
					"migration_contract_fingerprint": "after",
				},
			)

	def test_attachment_transport_is_byte_and_hash_checked(self):
		content = b"historical attachment bytes\x00\xff"
		row = {
			"name": "FILE-1",
			"file_size": len(content),
			"content_hash": hashlib.md5(content, usedforsecurity=False).hexdigest(),
			"content_base64": base64.b64encode(content).decode("ascii"),
		}
		self.assertEqual(_decode_and_validate_file_payload(row), content)
		row["content_hash"] = "incorrect"
		with self.assertRaisesRegex(MigrationError, "hash mismatch"):
			_decode_and_validate_file_payload(row)

	def test_single_child_tables_are_replaced_with_target_parent_identity(self):
		meta = SimpleNamespace(
			name="SD YRP MRP Settings",
			get_table_fields=lambda: [SimpleNamespace(fieldname="routes", options="MRP Settings Route")],
		)
		target = FrappeBulkTarget()
		bulk_rows = []
		with (
			patch("essdee_yrp.migration.live.frappe.db.delete") as delete,
			patch.object(target, "_bulk_upsert", side_effect=lambda doctype, rows: bulk_rows.extend(rows)),
		):
			target._replace_child_tables(
				meta,
				[
					{
						"doctype": "SD YRP MRP Settings",
						"name": "SD YRP MRP Settings",
						"routes": [
							{
								"doctype": "MRP Settings Route",
								"name": "ROW-1",
								"route": "YRP Goods Received Note",
							}
						],
					}
				],
			)

		delete.assert_called_once_with(
			"MRP Settings Route",
			{
				"parenttype": "SD YRP MRP Settings",
				"parentfield": "routes",
				"parent": ["in", ["SD YRP MRP Settings"]],
			},
		)
		self.assertEqual(bulk_rows[0]["parenttype"], "SD YRP MRP Settings")
		self.assertEqual(bulk_rows[0]["parentfield"], "routes")
		self.assertEqual(bulk_rows[0]["parent"], "SD YRP MRP Settings")

	def test_renamed_single_child_replacement_cleans_source_and_target_parents(self):
		meta = SimpleNamespace(
			name="SD YRP MRP Settings",
			get_table_fields=lambda: [SimpleNamespace(fieldname="routes", options="MRP Settings Route")],
		)
		target = FrappeBulkTarget()
		with (
			patch("essdee_yrp.migration.live.frappe.db.delete") as delete,
			patch.object(target, "_bulk_upsert"),
		):
			target._replace_child_tables(
				meta,
				[
					{
						"doctype": "SD YRP MRP Settings",
						"name": "SD YRP MRP Settings",
						"routes": [
							{
								"doctype": "MRP Settings Route",
								"name": "ROW-1",
								"parent": "MRP Settings",
							}
						],
					}
				],
			)

		delete.assert_called_once_with(
			"MRP Settings Route",
			{
				"parenttype": "SD YRP MRP Settings",
				"parentfield": "routes",
				"parent": ["in", ["SD YRP MRP Settings", "MRP Settings"]],
			},
		)

	def test_single_required_value_can_be_preserved_from_target(self):
		schema = {
			"name": "SD YRP IPD Settings",
			"issingle": 1,
			"fields": [{"fieldname": "required_existing_value", "fieldtype": "Data", "reqd": 1}],
		}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_single_value",
			return_value="Knitting",
		):
			document = {"doctype": "SD YRP IPD Settings", "name": "SD YRP IPD Settings"}
			preserved = _validate_required_target_values(document, schema)
			self.assertEqual(preserved, 1)
			self.assertEqual(document["required_existing_value"], "Knitting")

	def test_f16_ipd_settings_required_processes_use_exact_source_masters(self):
		schema = {
			"name": "SD YRP IPD Settings",
			"issingle": 1,
			"fields": [
				{"fieldname": "default_knitting_process", "fieldtype": "Link", "reqd": 1},
				{"fieldname": "default_dyeing_process", "fieldtype": "Link", "reqd": 1},
			],
		}
		document = {"doctype": "SD YRP IPD Settings", "name": "SD YRP IPD Settings"}
		reference_data = {
			"migration_defaults": {
				"IPD Settings.default_knitting_process": "Knitting",
				"IPD Settings.default_dyeing_process": "Dyeing",
			}
		}
		_apply_contextual_defaults(document, schema, reference_data)
		preserved = _validate_required_target_values(document, schema, reference_data=reference_data)
		self.assertEqual(preserved, 0)
		self.assertEqual(document["default_knitting_process"], "Knitting")
		self.assertEqual(document["default_dyeing_process"], "Dyeing")

	def test_required_value_can_be_preserved_from_existing_target_document(self):
		schema = {
			"name": "Item",
			"fields": [{"fieldname": "item_group", "fieldtype": "Link", "reqd": 1}],
		}
		document = {"doctype": "Item", "name": "Legacy Item", "item_group": None}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value="All Item Groups",
		):
			preserved = _validate_required_target_values(document, schema)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["item_group"], "All Item Groups")

	def test_legacy_item_without_group_uses_root_group(self):
		schema = {
			"name": "Item",
			"fields": [{"fieldname": "item_group", "fieldtype": "Link", "reqd": 1}],
		}
		document = {"doctype": "Item", "name": "Legacy Item", "item_group": None}
		preserved = _validate_required_target_values(
			document,
			schema,
			reference_data={"migration_defaults": {"root_item_groups": ["All Item Groups"]}},
		)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["item_group"], "All Item Groups")

	def test_legacy_item_without_uom_uses_target_stock_default(self):
		schema = {
			"name": "Item",
			"fields": [{"fieldname": "stock_uom", "fieldtype": "Link", "reqd": 1}],
		}
		document = {"doctype": "Item", "name": "Legacy Service", "stock_uom": None}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_single_value",
			return_value="Nos",
		):
			preserved = _validate_required_target_values(
				document,
				schema,
				reference_data={"item_defaults": {"Legacy Service": None}},
			)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["stock_uom"], "Nos")

	def test_purchase_invoice_item_group_is_derived_from_item_variant(self):
		schema = {
			"name": "YRP Purchase Invoice Item",
			"fields": [{"fieldname": "item_group", "fieldtype": "Data", "reqd": 1}],
		}
		document = {
			"doctype": "YRP Purchase Invoice Item",
			"name": "ROW-1",
			"item": "VARIANT-1",
			"item_group": None,
		}
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_value",
				side_effect=["ITEM-1", "Fabric"],
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
		):
			preserved = _validate_required_target_values(document, schema)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["item_group"], "Fabric")

	def test_legacy_purchase_invoice_item_uses_legacy_item_root_group(self):
		schema = {
			"name": "YRP Purchase Invoice Item",
			"fields": [{"fieldname": "item_group", "fieldtype": "Data", "reqd": 1}],
		}
		document = {
			"doctype": "YRP Purchase Invoice Item",
			"name": "ROW-1",
			"item": "VARIANT-1",
			"item_group": None,
		}
		reference_data = {
			"variant_to_item": {"VARIANT-1": "LEGACY-ITEM"},
			"item_groups": {"LEGACY-ITEM": None},
			"migration_defaults": {"root_item_groups": ["All Item Groups"]},
		}
		preserved = _validate_required_target_values(document, schema, reference_data=reference_data)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["item_group"], "All Item Groups")

	def test_packaging_lot_bom_process_comes_from_server_profile(self):
		schema = {
			"name": "SD YRP Lot BOM",
			"fields": [{"fieldname": "process_name", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "SD YRP Lot BOM",
			"name": "ROW-1",
			"item_name": "TOP-BOX-VARIANT",
			"process_name": None,
		}
		reference_data = {"migration_defaults": {"Lot BOM.process_name": "Packing"}}
		_apply_contextual_defaults(document, schema, reference_data)
		preserved = _validate_required_target_values(document, schema, reference_data=reference_data)
		self.assertEqual(preserved, 0)
		self.assertEqual(document["process_name"], "Packing")

	def test_packaging_lot_bom_uom_is_derived_from_item_master(self):
		schema = {
			"name": "SD YRP Lot BOM",
			"fields": [{"fieldname": "uom", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "SD YRP Lot BOM",
			"name": "ROW-1",
			"item_name": "TOP-BOX-VARIANT",
			"uom": None,
		}
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_value",
				side_effect=["TOP-BOX", "Nos"],
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
		):
			preserved = _validate_required_target_values(document, schema)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["uom"], "Nos")

	def test_purchase_order_item_uom_is_derived_from_item_master(self):
		schema = {
			"name": "Purchase Order Item",
			"fields": [{"fieldname": "uom", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "Purchase Order Item",
			"name": "ROW-1",
			"item_code": "LABEL-VARIANT",
			"uom": None,
		}
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_value",
				side_effect=["LABEL", "Nos"],
			),
			patch("essdee_yrp.migration.live.frappe.db.exists", return_value=True),
		):
			preserved = _validate_required_target_values(document, schema)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["uom"], "Nos")

	def test_source_item_reference_resolves_uom_before_target_write(self):
		schema = {
			"name": "Purchase Order Item",
			"fields": [{"fieldname": "uom", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "Purchase Order Item",
			"name": "ROW-NEWER-THAN-TARGET",
			"item_code": "NEW-VARIANT",
			"uom": None,
		}
		references = {
			"variant_to_item": {"NEW-VARIANT": "NEW-ITEM"},
			"item_defaults": {"NEW-ITEM": "Nos"},
		}
		with patch("essdee_yrp.migration.live.frappe.db.get_value") as get_value:
			preserved = _validate_required_target_values(document, schema, reference_data=references)
		get_value.assert_not_called()
		self.assertEqual(preserved, 1)
		self.assertEqual(document["uom"], "Nos")

	def test_historical_process_cost_blanks_are_preserved_and_audited(self):
		schema = {
			"name": "YRP Process Cost",
			"fields": [
				{"fieldname": "supplier", "fieldtype": "Link", "reqd": 1},
				{"fieldname": "lot", "fieldtype": "Link", "reqd": 1},
			],
		}
		document = {
			"doctype": "YRP Process Cost",
			"name": "PC-00001",
			"creation": "2025-01-29 14:14:37",
			"supplier": None,
			"lot": None,
		}
		audit = {}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value=None,
		):
			preserved = _validate_required_target_values(document, schema, audit)
		self.assertEqual(preserved, 0)
		self.assertEqual(
			audit,
			{"Process Cost.supplier": 1, "Process Cost.lot": 1},
		)

	def test_process_cost_blank_policy_does_not_depend_on_record_date(self):
		schema = {
			"name": "YRP Process Cost",
			"fields": [{"fieldname": "supplier", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "YRP Process Cost",
			"name": "PC-NEW",
			"creation": "2026-01-01 00:00:00",
			"supplier": None,
		}
		audit = {}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value=None,
		):
			preserved = _validate_required_target_values(document, schema, audit)
		self.assertEqual(preserved, 0)
		self.assertEqual(audit, {"Process Cost.supplier": 1})

	def test_historical_multi_lot_purchase_order_blank_is_audited(self):
		schema = {
			"name": "YRP Purchase Order",
			"fields": [{"fieldname": "lot", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "YRP Purchase Order",
			"name": "PO-2324-0138",
			"creation": "2023-04-22 17:09:45",
			"lot": None,
		}
		audit = {}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value=None,
		):
			preserved = _validate_required_target_values(document, schema, audit)
		self.assertEqual(preserved, 0)
		self.assertEqual(audit, {"Purchase Order.lot": 1})

	def test_historical_multi_lot_grn_blank_is_audited(self):
		schema = {
			"name": "YRP Goods Received Note",
			"fields": [{"fieldname": "lot", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "YRP Goods Received Note",
			"name": "GRN-2526-00001",
			"creation": "2025-04-01 10:00:00",
			"lot": None,
		}
		audit = {}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value=None,
		):
			preserved = _validate_required_target_values(document, schema, audit)
		self.assertEqual(preserved, 0)
		self.assertEqual(audit, {"Goods Received Note.lot": 1})

	def test_pre_field_cutting_planner_description_blank_is_audited(self):
		schema = {
			"name": "SD YRP Cutting Laysheet Planner",
			"fields": [{"fieldname": "description", "fieldtype": "Small Text", "reqd": 1}],
		}
		document = {
			"doctype": "SD YRP Cutting Laysheet Planner",
			"name": "CLP-2026-00001",
			"description": None,
		}
		audit = {}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value=None,
		):
			preserved = _validate_required_target_values(document, schema, audit)
		self.assertEqual(preserved, 0)
		self.assertEqual(audit, {"Cutting Laysheet Planner.description": 1})

	def test_legacy_blank_attribute_mappings_are_audited(self):
		cases = (
			("YRP Item Item Attribute Mapping", "attribute_name", "Item Item Attribute Mapping"),
			("YRP Item Item Attribute Mapping Value", "attribute_value", "Item Item Attribute Mapping Value"),
		)
		for doctype, fieldname, source_doctype in cases:
			with self.subTest(doctype=doctype):
				schema = {
					"name": doctype,
					"fields": [
						{"fieldname": fieldname, "fieldtype": "Link", "reqd": 1},
						{"fieldname": "other", "fieldtype": "Data", "reqd": 1},
					],
				}
				audit = {}
				with patch("essdee_yrp.migration.live.frappe.db.get_value", return_value=None):
					blank = {"doctype": doctype, "name": "ROW-1", fieldname: None, "other": "X"}
					self.assertEqual(_validate_required_target_values(blank, schema, audit), 0)
					filled = {"doctype": doctype, "name": "ROW-2", fieldname: "Size", "other": "X"}
					self.assertEqual(_validate_required_target_values(filled, schema, audit), 0)
					missing_other = {"doctype": doctype, "name": "ROW-3", fieldname: "Size", "other": None}
					with self.assertRaisesRegex(MigrationError, "has no required other"):
						_validate_required_target_values(missing_other, schema, audit)
				self.assertIsNone(blank[fieldname])
				self.assertEqual(filled[fieldname], "Size")
				self.assertEqual(audit, {f"{source_doctype}.{fieldname}": 1})

	def test_item_category_tree_is_rebuilt_after_load(self):
		with patch("frappe.utils.nestedset.rebuild_tree") as rebuild_tree:
			_rebuild_item_category_tree()
		rebuild_tree.assert_called_once_with("YRP Item Category")

	def test_cut_panel_warehouse_is_recovered_from_source_references(self):
		schema = {
			"name": "SD YRP Cut Panel Movement",
			"fields": [{"fieldname": "from_warehouse", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "SD YRP Cut Panel Movement",
			"name": "CPM-2505-00010",
			"creation": "2025-05-27 18:24:23",
			"from_warehouse": None,
		}
		references = {"cut_panel_from_warehouse": {"CPM-2505-00010": "S-0164"}}
		preserved = _validate_required_target_values(document, schema, reference_data=references)
		self.assertEqual(preserved, 1)
		self.assertEqual(document["from_warehouse"], "S-0164")

	def test_blank_legacy_stock_received_type_uses_configured_default(self):
		schema = {
			"name": "YRP Work Order Deliverables",
			"fields": [{"fieldname": "received_type", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "YRP Work Order Deliverables",
			"name": "ROW-1",
			"received_type": None,
		}
		reference_data = {"migration_defaults": {"default_received_type": "Accepted"}}
		_apply_contextual_defaults(document, schema, reference_data)
		preserved = _validate_required_target_values(document, schema, reference_data=reference_data)
		self.assertEqual(preserved, 0)
		self.assertEqual(document["received_type"], "Accepted")

	def test_unrecoverable_pre_field_cut_panel_warehouse_is_audited(self):
		schema = {
			"name": "SD YRP Cut Panel Movement",
			"fields": [{"fieldname": "from_warehouse", "fieldtype": "Link", "reqd": 1}],
		}
		document = {
			"doctype": "SD YRP Cut Panel Movement",
			"name": "CPM-2503-00001",
			"creation": "2025-03-25 18:16:12",
			"from_warehouse": None,
		}
		audit = {}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_value",
			return_value=None,
		):
			preserved = _validate_required_target_values(document, schema, audit)
		self.assertEqual(preserved, 0)
		self.assertEqual(audit, {"Cut Panel Movement.from_warehouse": 1})

	def test_single_required_value_still_fails_when_both_sites_are_empty(self):
		schema = {
			"name": "SD YRP IPD Settings",
			"issingle": 1,
			"fields": [{"fieldname": "unknown_required_process", "fieldtype": "Link", "reqd": 1}],
		}
		with patch(
			"essdee_yrp.migration.live.frappe.db.get_single_value",
			return_value=None,
		):
			with self.assertRaisesRegex(Exception, "unknown_required_process"):
				_validate_required_target_values(
					{"doctype": "SD YRP IPD Settings", "name": "SD YRP IPD Settings"}, schema
				)


class ItemMigrationRolesTest(unittest.TestCase):
	def item_lookup(self, rows):
		def lookup(doctype, **kwargs):
			names = {name.casefold() for name in kwargs["filters"]["name"][1]}
			found = [row for row in rows if row["name"].casefold() in names]
			return [row["name"] for row in found] if kwargs.get("pluck") else found

		return patch("frappe.get_all", side_effect=lookup)

	def test_case_only_item_clash_uses_sparse_canonical_merge(self):
		document = {
			"doctype": "Item",
			"name": "AAMA POLO",
			"item_code": "AAMA POLO",
			"has_variants": 1,
			"variant_of": None,
			"item_name": "Do not overwrite",
			"attributes": [{"parent": "AAMA POLO", "attribute": "Size"}],
		}
		with self.item_lookup([{"name": "Aama Polo", "has_variants": 1, "variant_of": None}]):
			result = _prepare_item_migration_documents("Item", [document])[0]
		self.assertEqual(result["name"], "Aama Polo")
		self.assertEqual(result["item_code"], "Aama Polo")
		self.assertEqual(result["attributes"][0]["parent"], "Aama Polo")
		self.assertNotIn("item_name", result)
		self.assertEqual(document["name"], "AAMA POLO")

	def test_case_only_role_change_checks_canonical_stock_history(self):
		with (
			self.item_lookup([{"name": "Aama Polo", "has_variants": 0, "variant_of": None}]),
			patch("frappe.db.exists", return_value=True) as exists,
			self.assertRaisesRegex(MigrationError, "Aama Polo.*stock history"),
		):
			_prepare_item_migration_documents("Item", [{"name": "AAMA POLO", "has_variants": 1}])
		exists.assert_called_once_with("Stock Ledger Entry", {"item_code": "Aama Polo", "is_cancelled": 0})

	def test_variant_and_parent_names_are_canonicalized(self):
		rows = [{"name": "Fabric", "has_variants": 1}, {"name": "Fabric-Red", "variant_of": "Fabric"}]
		document = {
			"name": "FABRIC-RED",
			"variant_of": "FABRIC",
			"attributes": [{"attribute": "Colour", "attribute_value": "Red", "variant_of": "FABRIC"}],
		}
		with self.item_lookup(rows), patch("frappe.db.exists", return_value=False):
			result = _prepare_item_migration_documents("Item Variant", [document])[0]
		self.assertEqual(result["name"], "Fabric-Red")
		self.assertEqual(result["variant_of"], "Fabric")
		self.assertEqual(result["attributes"][0]["parent"], "Fabric-Red")
		self.assertEqual(result["attributes"][0]["variant_of"], "Fabric")

	def test_zipper_orphan_variant_is_standalone_and_diagnosed(self):
		document = {
			"name": "Zipper-7 Inch",
			"variant_of": "ZIPPER",
			"item_tuple_attribute": "tuple",
			"attributes": [{"attribute": "Size", "attribute_value": "7 Inch"}],
		}
		diagnostics = []
		with self.item_lookup([{"name": "Zipper", "has_variants": 0}]):
			result = _prepare_item_migration_documents("Item Variant", [document], diagnostics)[0]
		self.assertIsNone(result["variant_of"])
		self.assertEqual(result["has_variants"], 0)
		self.assertEqual(result["attributes"], [])
		self.assertEqual(result["item_tuple_attribute"], "tuple")
		self.assertEqual(diagnostics, ["Zipper-7 Inch"])

	def test_item_precedes_item_variant_in_plan(self):
		from essdee_yrp.migration.engine import build_plan
		from essdee_yrp.migration.rules import RULES
		from essdee_yrp.migration.transformers import POST_TRANSFORMERS, TRANSFORMERS

		plan = build_plan(
			{"Item": {"fields": []}, "Item Variant": {"fields": []}},
			{"Item": {"fields": []}},
			rules=RULES,
			transformers=TRANSFORMERS,
			post_transformers=POST_TRANSFORMERS,
		)
		self.assertLess(plan.parent_doctypes.index("Item"), plan.parent_doctypes.index("Item Variant"))

	def test_unique_item_counts_report_merge_and_role_mismatch(self):
		from essdee_yrp.migration.live import _verify_source_identities

		plan = SimpleNamespace(
			parent_doctypes=("Item", "Item Variant"), target_schemas={"Item": {"fields": []}}
		)
		source = Mock()
		source.reference_data.return_value = {}
		source.iter_orphan_children.return_value = []
		source.iter_documents.side_effect = lambda doctype, **kwargs: (
			[{"doctype": "Item", "name": "Fabric", "has_variants": 1}]
			if doctype == "Item"
			else [{"doctype": "Item", "name": "FABRIC", "item": "Fabric", "attributes": []}]
		)
		with (
			self.item_lookup([{"name": "Fabric", "has_variants": 0}]),
			patch(
				"essdee_yrp.migration.live.transform_document",
				side_effect=lambda document, plan: dict(document),
			),
			patch("essdee_yrp.migration.live._resolve_and_validate_required_target_values"),
			patch("essdee_yrp.migration.live._migration_generated_identity_allowances", return_value={}),
			patch("essdee_yrp.migration.live._identity_scope_count", return_value=2),
			patch("essdee_yrp.migration.live._verify_target_variant_parents", return_value=[]),
			patch("frappe.get_meta", return_value=SimpleNamespace(issingle=False, istable=False)),
		):
			result = _verify_source_identities(plan, source, "test")
		self.assertEqual(result["doctypes"][0]["source_identity_count"], 1)
		self.assertEqual(result["merged"], 1)
		self.assertEqual(result["doctypes"][0]["unexpected_target_only_count"], 0)
		self.assertEqual(result["doctypes"][0]["preserved_target_owned_count"], 1)
		self.assertEqual(result["doctypes"][0]["status"], "Failed")
		self.assertTrue(any("role mismatch" in failure for failure in result["failures"]))

	def test_item_status_ignores_unrelated_item_attribute_failures(self):
		from essdee_yrp.migration.live import _verify_source_identities

		plan = SimpleNamespace(
			parent_doctypes=("Item",),
			target_schemas={
				"Item": {"fields": []},
				"Item Attribute": {"fields": []},
			},
		)
		source = Mock()
		source.reference_data.return_value = {}
		source.iter_documents.return_value = [{"doctype": "Item", "name": "Fabric", "has_variants": 1}]
		source.iter_orphan_children.return_value = [{"doctype": "Item Attribute", "name": "Missing"}]
		with (
			self.item_lookup([{"name": "Fabric", "has_variants": 1}]),
			patch(
				"essdee_yrp.migration.live.transform_document",
				side_effect=lambda document, plan: dict(document),
			),
			patch(
				"essdee_yrp.migration.preservation.transform_orphan",
				side_effect=lambda document, plan: dict(document),
			),
			patch("essdee_yrp.migration.live._resolve_and_validate_required_target_values"),
			patch("essdee_yrp.migration.live._migration_generated_identity_allowances", return_value={}),
			patch("essdee_yrp.migration.live._identity_scope_count", return_value=2),
			patch("essdee_yrp.migration.live._verify_target_variant_parents", return_value=[]),
			patch("frappe.get_meta", return_value=SimpleNamespace(issingle=False, istable=False)),
		):
			result = _verify_source_identities(plan, source, "test")
		self.assertIn("Missing Item Attribute Missing", result["failures"])
		item = next(row for row in result["doctypes"] if row["target_doctype"] == "Item")
		self.assertEqual(item["status"], "Pass")

	def test_transform_failure_stops_before_checkpoint_can_skip_row(self):
		from essdee_yrp.migration.live import _run_documents

		checkpoint = {"version": 2, "doctypes": {}}
		source = Mock()
		source.reference_data.return_value = {}
		source.iter_related_business_masters.return_value = []
		source.iter_documents.return_value = iter([{"name": "A"}, {"name": "B"}, {"name": "C"}])
		plan = SimpleNamespace(
			parent_doctypes=("Example",), specs={"Example": SimpleNamespace(target="Example")}
		)
		with ExitStack() as stack:
			for name, value in {
				"_load_checkpoint": checkpoint,
				"_bind_checkpoint_to_source_snapshot": checkpoint,
				"_validate_external_references": (0, {}),
				"_ensure_supporting_masters": None,
				"_load_supporting_external_masters": {},
				"_run_approved_frappe_data": {"processed": 0},
				"_resolve_and_validate_required_target_values": 0,
			}.items():
				stack.enter_context(patch(f"essdee_yrp.migration.live.{name}", return_value=value))
			stack.enter_context(patch("frappe.db.set_value"))
			stack.enter_context(patch("frappe.db.commit"))
			stack.enter_context(patch("essdee_yrp.migration.live.FrappeBulkTarget"))
			transform = stack.enter_context(
				patch(
					"essdee_yrp.migration.live._transform_source_document",
					side_effect=[{"doctype": "Example", "name": "A"}, ValueError("bad transform")],
				)
			)
			flush = stack.enter_context(patch("essdee_yrp.migration.live._flush_batch", wraps=_flush_batch))
			with self.assertRaisesRegex(MigrationError, "Example:B: bad transform"):
				_run_documents("test", plan, source, dry_run=False, batch_size=1, source_snapshot={})
			flush.assert_called_once()
			self.assertEqual(transform.call_count, 2)
		self.assertEqual(checkpoint["doctypes"]["Example"]["last_name"], "A")

	def test_variant_parent_must_exist(self):
		with self.item_lookup([]), self.assertRaisesRegex(MigrationError, "Missing parent Item Parent"):
			_prepare_item_migration_documents("Item Variant", [{"name": "Variant", "variant_of": "Parent"}])

	def test_variant_inherits_parent_uom_and_keeps_other_explicit_source_values(self):
		document = {
			"name": "Variant",
			"variant_of": "Parent",
			"stock_uom": "Nos",
			"item_group": None,
			"description": "",
			"is_stock_item": 0,
			"attributes": [{"attribute": "Size", "attribute_value": "One"}],
		}
		with self.item_lookup(
			[
				{
					"name": "Parent",
					"has_variants": 1,
					"stock_uom": "Kg",
					"item_group": "Parent Group",
					"description": "Inherited",
					"is_stock_item": 1,
				}
			]
		):
			result = _prepare_item_migration_documents("Item Variant", [document])[0]
		self.assertEqual(result["stock_uom"], "Kg")
		self.assertEqual(result["item_group"], "Parent Group")
		self.assertEqual(result["description"], "Inherited")
		self.assertEqual(result["is_stock_item"], 0)

	def test_canonicalization_rewrites_other_child_tables(self):
		from essdee_yrp.migration.live import _canonicalize_item_document

		document = {"name": "FABRIC", "uoms": [{"parent": "FABRIC", "uom": "Nos"}]}
		_canonicalize_item_document(document, {"fabric": "Fabric"})
		self.assertEqual(document["uoms"][0]["parent"], "Fabric")

	def test_standalone_existing_item_keeps_sparse_merge(self):
		rows = [
			{"name": "Parent", "has_variants": 0, "disabled": 1, "description": "Parent description"},
			{"name": "Child", "has_variants": 0, "disabled": 0, "description": "ERP description"},
		]
		document = {"name": "Child", "_source_item_parent": "Parent", "attributes": []}
		with self.item_lookup(rows):
			result = _prepare_item_migration_documents("Item Variant", [document])[0]
		self.assertNotIn("disabled", result)
		self.assertNotIn("description", result)
		self.assertNotIn("stock_uom", result)

	def test_ambiguous_casefold_database_names_fail(self):
		from essdee_yrp.item_roles import get_canonical_item_names

		with (
			patch("frappe.get_all", return_value=["Fabric", "FABRIC"]),
			self.assertRaisesRegex(ValueError, "Ambiguous Item names"),
		):
			get_canonical_item_names(["FABRIC"])

	def merge_existing_item(self, source_flag, has_variants=1):
		item = {"name": "Vest", "has_variants": has_variants}
		with self.item_lookup([{**item, "is_stock_item": 0}]):
			return _prepare_item_migration_documents("Item", [{**item, "is_stock_item": source_flag}])[0]

	def test_source_stock_template_marks_the_existing_item(self):
		self.assertEqual(self.merge_existing_item(1)["is_stock_item"], 1)

	def test_existing_stock_flag_is_never_lowered_or_set_on_other_items(self):
		self.assertNotIn("is_stock_item", self.merge_existing_item(0))
		self.assertNotIn("is_stock_item", self.merge_existing_item(1, has_variants=0))

	def test_verification_reports_a_source_stock_template_left_without_the_flag(self):
		from essdee_yrp.migration.live import _verify_item_role

		document = {"name": "Vest", "is_stock_item": 1}
		for flag, expected in ((1, 0), (0, 1)):
			failures = []
			_verify_item_role(document, "template", {"has_variants": 1, "is_stock_item": flag}, {}, failures)
			self.assertEqual(len(failures), expected)

	def test_all_target_variant_parents_are_checked(self):
		from essdee_yrp.migration.live import _verify_target_variant_parents

		with patch("frappe.db.sql", return_value=[("Orphan", "Plain")]):
			self.assertEqual(
				_verify_target_variant_parents(), ["Item Orphan variant_of Plain is not a template"]
			)

	def test_dry_run_variants_use_projected_item_parents_without_writes(self):
		checkpoint = {"doctypes": {}, "standalone_orphan_variants": ["Old", "Old"]}
		parents = {}
		target = Mock()
		with self.item_lookup([]), patch("frappe.db.set_value") as set_value:
			_flush_batch(
				"test",
				"Item",
				"Item",
				[
					(
						{"name": "Parent"},
						{
							"name": "Parent",
							"has_variants": 1,
							"stock_uom": "Nos",
							"attributes": [{"attribute": "Size"}],
							"unused": "large",
						},
					)
				],
				target,
				checkpoint,
				True,
				dry_run_item_parents=parents,
			)
			_flush_batch(
				"test",
				"Item Variant",
				"Item",
				[
					(
						{"name": "Child"},
						{
							"name": "Child",
							"variant_of": "Parent",
							"attributes": [{"attribute": "Size", "attribute_value": "One"}],
						},
					)
				],
				target,
				checkpoint,
				True,
				dry_run_item_parents=parents,
			)
		self.assertNotIn("dry_run_item_parents", checkpoint)
		self.assertEqual(parents, {"parent": {"name": "Parent", "has_variants": 1, "stock_uom": "Nos"}})
		self.assertEqual(checkpoint["standalone_orphan_variants"], ["Old"])
		target.upsert_batch.assert_not_called()
		set_value.assert_not_called()

	def test_flush_variant_strips_source_parent_before_upsert(self):
		target = Mock()
		document = {
			"name": "Child",
			"_source_item_parent": "Parent",
			"has_variants": 0,
			"variant_of": None,
			"attributes": [],
		}
		with (
			self.item_lookup([{"name": "Parent", "has_variants": 1}]),
			patch("frappe.db.set_value"),
			patch("frappe.db.commit"),
		):
			_flush_batch(
				"test",
				"Item Variant",
				"Item",
				[({"name": "Child"}, document)],
				target,
				{"doctypes": {}},
				False,
			)
		documents = target.upsert_batch.call_args.args[1]
		self.assertEqual(len(documents), 1)
		self.assertNotIn("_source_item_parent", documents[0])

	def test_item_surplus_is_preserved_and_deficit_is_unexpected(self):
		from essdee_yrp.migration.live import _classify_target_only_identities

		self.assertEqual(_classify_target_only_identities("Item", 5), (5, 0))
		self.assertEqual(_classify_target_only_identities("Item", -1), (0, -1))


class FGItemMasterMigrationTest(unittest.TestCase):
	def test_fg_item_master_links_are_kept(self):
		references = {"item_fg_item_masters": {"TEE FG": [{"name": "TEE FG", "item": "TEE FG"}]}}
		documents = (
			{"doctype": "SD YRP Box Sticker Print", "name": "BSP-1", "fg_item": "ORPHAN FG"},
			{"doctype": "SD YRP Lotwise Item Profit", "name": "LIP-1", "item": "TEE FG"},
		)
		for document in documents:
			expected = dict(document)
			with (
				self.subTest(document=document["name"]),
				patch("yrp.attribute_links.fields", return_value={}),
			):
				_apply_contextual_defaults(document, {"fields": []}, references)
				self.assertEqual(document, expected)

	def test_item_gets_packaging_from_its_fg_item_master(self):
		schema = {
			"fields": [
				{"fieldname": fieldname, "fieldtype": "Int"}
				for fieldname in (
					"custom_pieces_per_box",
					"custom_box_per_carton",
					"custom_pieces_per_carton",
				)
			]
			+ [{"fieldname": "custom_display_name", "fieldtype": "Data"}]
		}
		rows = [
			{"name": "TEE FG", "is_scheme": 0, "pcs_per_box": 6, "box_per_carton": 10, "display_name": "Tee"},
			{
				"name": "TEE SCHEME",
				"is_scheme": 1,
				"pcs_per_box": 1,
				"box_per_carton": 1,
				"display_name": "X",
			},
		]
		references = {
			"item_fg_item_masters": {
				"TEE": rows,
				"POLO": [rows[0], {**rows[0], "name": "POLO 2", "pcs_per_box": 4}],
			}
		}
		item = {"doctype": "Item", "name": "TEE"}
		plain = {"doctype": "Item", "name": "PLAIN"}
		with patch("yrp.attribute_links.fields", return_value={}):
			_apply_contextual_defaults(item, schema, references)
			_apply_contextual_defaults(plain, schema, references)
			with self.assertRaises(MigrationError):
				_apply_contextual_defaults({"doctype": "Item", "name": "POLO"}, schema, references)
		self.assertEqual(
			item,
			{
				"doctype": "Item",
				"name": "TEE",
				"custom_pieces_per_box": 6,
				"custom_box_per_carton": 10,
				"custom_pieces_per_carton": 60,
				"custom_display_name": "Tee",
			},
		)
		self.assertEqual(plain, {"doctype": "Item", "name": "PLAIN"})

	def test_bridge_reference_data_indexes_fg_item_masters(self):
		bridge = F15SourceBridge(configured_settings())
		row = {"kind": "fg_item_master", "name": "TEE FG", "item": "TEE", "is_scheme": 0, "pcs_per_box": 6}
		with patch.object(bridge, "_run", return_value=iter([row])):
			data = bridge.reference_data()
		self.assertNotIn("fg_item_master_items", data)
		self.assertEqual(data["item_fg_item_masters"], {"TEE": [row]})


if __name__ == "__main__":
	unittest.main()


class MetadataOnlyFilesTest(unittest.TestCase):
	def setUp(self):
		self.row = {
			"name": "FILE-221",
			"file_name": "image.png",
			"file_url": "/files/image.png",
			"file_size": 123,
			"content_hash": "source-hash",
			"is_private": 0,
			"attached_to_doctype": "Example",
			"attached_to_name": "DOC-1",
			"attached_to_field": "image",
		}
		self.row["source_file_metadata"] = dict(self.row)
		self.row["app_references"] = [
			{"doctype": "Example", "name": "DOC-1", "fieldname": "image", "fieldtype": "Attach Image"}
		]
		self.source = SimpleNamespace(
			settings=replace(configured_settings(), copy_file_contents=False),
			file_status=Mock(
				return_value={
					"site": "source.test",
					"file_count": 1,
					"unique_content_count": 50,
					"unique_content_bytes": 99999,
				}
			),
			iter_files=Mock(side_effect=lambda **kwargs: iter([self.row])),
		)
		self.plan = SimpleNamespace(
			specs={
				"Example": SimpleNamespace(
					target="Example",
					field_map={},
					source_schema={"fields": [{"fieldname": "image", "fieldtype": "Attach Image"}]},
				)
			}
		)
		self.stack = ExitStack()
		self.addCleanup(self.stack.close)
		self.stack.enter_context(
			patch(
				"essdee_yrp.migration.live.frappe.db.get_table_columns",
				return_value=list(self.row["source_file_metadata"]),
			)
		)
		self.decode = self.stack.enter_context(
			patch(
				"essdee_yrp.migration.live._decode_and_validate_file_payload",
				side_effect=AssertionError("Must not read bytes"),
			)
		)

	def test_config_boolean_and_public_snapshot(self):
		for value in (True, False, "false", 0, 1, None):
			with (
				self.subTest(value=value),
				patch(
					"essdee_yrp.migration.config.frappe.conf",
					{
						"essdee_yrp_migration": {
							"source_bench": "/source",
							"source_site": "source.test",
							"copy_file_contents": value,
						}
					},
				),
				patch(
					"essdee_yrp.migration.config.frappe.get_installed_apps",
					return_value=["yrp", "essdee_yrp", "frappe_tools", "spine"],
				),
				patch("essdee_yrp.migration.config._validate_local_source"),
				patch("essdee_yrp.migration.config.frappe.local", SimpleNamespace(site="target.test")),
			):
				if isinstance(value, bool):
					self.assertIs(get_migration_settings().public_dict()["copy_file_contents"], value)
				else:
					with self.assertRaisesRegex(MigrationError, "must be a boolean"):
						get_migration_settings()
		self.assertTrue(configured_settings().copy_file_contents)

	def test_default_config_copies_contents(self):
		with (
			patch(
				"essdee_yrp.migration.config.frappe.conf",
				{"essdee_yrp_migration": {"source_bench": "/source", "source_site": "source.test"}},
			),
			patch(
				"essdee_yrp.migration.config.frappe.get_installed_apps",
				return_value=["yrp", "essdee_yrp", "frappe_tools", "spine"],
			),
			patch("essdee_yrp.migration.config._validate_local_source"),
			patch("essdee_yrp.migration.config.frappe.local", SimpleNamespace(site="target.test")),
		):
			self.assertTrue(get_migration_settings().copy_file_contents)

	def test_dry_run_ignores_content_totals_but_checks_file_count(self):
		result = _run_files("RUN", self.plan, self.source, dry_run=True)
		self.assertEqual(result["content_skipped"], 1)
		self.assertEqual(result["missing_source_blob_count"], 0)
		self.assertEqual(result["file_content_policy"], "Owner-managed file content (metadata only)")
		self.source.iter_files.assert_called_once_with(
			start_after=None, allow_missing=False, metadata_only=True
		)
		self.source.file_status.return_value["file_count"] = 2
		with self.assertRaisesRegex(MigrationError, "count mismatch"):
			_run_files("RUN", self.plan, self.source, dry_run=True)

	def test_resume_restores_settings_and_preserves_metadata_and_references(self):
		checkpoint = {
			"version": 2,
			"doctypes": {},
			"files": {"last_name": "FILE-220", "processed": 220},
			"file_settings": {"restored": False, "original_max_file_size": 10, "original_strip_exif": 1},
		}
		self.row["orphan_attachment"] = True
		with (
			patch("essdee_yrp.migration.live._load_checkpoint", return_value=checkpoint),
			patch.object(FrappeBulkTarget, "_bulk_upsert") as upsert,
			patch.object(FrappeBulkTarget, "upsert_file") as blob,
			patch("essdee_yrp.migration.live._prepare_file_settings") as prepare,
			patch("essdee_yrp.migration.live._clear_system_settings_cache"),
			patch("essdee_yrp.migration.live.frappe.db.set_single_value") as settings,
			patch("essdee_yrp.migration.live.frappe.db.set_value"),
			patch("essdee_yrp.migration.live.frappe.db.commit") as commit,
			patch("essdee_yrp.migration.live._update_direct_attachment_field") as attachment,
		):
			result = _run_files("RUN", self.plan, self.source, dry_run=False)
		self.source.iter_files.assert_called_once_with(
			start_after="FILE-220", allow_missing=False, metadata_only=True
		)
		upsert.assert_called_once_with("File", [self.row["source_file_metadata"]])
		attachment.assert_called_once_with(
			"Example", "DOC-1", "image", "/files/image.png", source_url="/files/image.png"
		)
		blob.assert_not_called()
		prepare.assert_not_called()
		settings.assert_has_calls(
			[
				call("System Settings", "max_file_size", 10),
				call("System Settings", "strip_exif_metadata_from_uploaded_images", 1),
			]
		)
		self.assertTrue(checkpoint["file_settings"]["restored"])
		self.assertEqual(checkpoint["files"]["last_name"], "FILE-221")
		self.assertEqual(checkpoint["files"]["orphan_attachment_names"], ["FILE-221"])
		self.assertNotIn("missing_blob_names", checkpoint["files"])
		self.assertEqual(result["processed"], 221)
		self.assertEqual(commit.call_count, 2)

	def test_verify_checks_metadata_without_touching_blobs(self):
		with (
			patch(
				"essdee_yrp.migration.live.frappe.db.get_value",
				return_value=frappe._dict(self.row["source_file_metadata"]),
			) as get,
			patch("essdee_yrp.migration.live.frappe.get_doc", side_effect=AssertionError("No blob checks")),
		):
			result = _verify_files(self.plan, self.source, allowed_missing_blob_names={"FILE-221"})
			self.assertEqual(result["status"], "Pass")
			self.assertEqual(result["audited_missing_blob_count"], 0)
			get.return_value = None
			self.assertEqual(_verify_files(self.plan, self.source)["status"], "Failed")

	def test_reviewed_metadata_gate_keeps_file_resume_and_restoration(self):
		checkpoint = {
			"version": 2,
			"doctypes": {"Example": {}},
			"files": {"last_name": "FILE-220", "processed": 220},
			"file_settings": {"restored": False, "original_max_file_size": 10},
		}
		bound = _bind_checkpoint_to_source_snapshot(checkpoint, {"copy_file_contents": False})
		self.assertEqual(bound["files"], checkpoint["files"])
		self.assertEqual(bound["file_settings"], checkpoint["file_settings"])
		self.assertEqual(bound["doctypes"], {})

	def test_content_policy_change_requires_review(self):
		before = configured_settings().public_dict()
		after = self.source.settings.public_dict()
		migration = SimpleNamespace(report_json=json.dumps({"source_snapshot": before}))
		with self.assertRaisesRegex(MigrationError, "copy_file_contents"):
			_require_previous_snapshot(migration, "migrate", after)

	def test_archive_bridge_and_status_request_metadata_only(self):
		bridge = F15SourceBridge(self.source.settings)
		for method, command in (
			(bridge.iter_retired_rows, "retired-rows"),
			(bridge.iter_framework_rows, "framework-rows"),
		):
			with patch.object(bridge, "_run", return_value=iter([])) as run:
				list(method())
				run.assert_called_once_with([command, "--metadata-only"])

	def test_interrupted_settings_are_restored_before_inventory_in_both_modes(self):
		for copy_contents in (True, False):
			self.source.settings = replace(configured_settings(), copy_file_contents=copy_contents)
			checkpoint = {"version": 2, "doctypes": {}, "file_settings": {"restored": False}}
			self.source.file_status.side_effect = MigrationError("Inventory unavailable")
			with (
				self.subTest(copy_contents=copy_contents),
				patch("essdee_yrp.migration.live._load_checkpoint", return_value=checkpoint),
				patch("essdee_yrp.migration.live._restore_file_settings") as restore,
			):
				with self.assertRaisesRegex(MigrationError, "Inventory unavailable"):
					_run_files("RUN", self.plan, self.source, dry_run=False)
				restore.assert_called_once_with("RUN", checkpoint)

	def test_verify_file_count_mismatch_is_a_failure(self):
		self.source.iter_files.side_effect = lambda **kwargs: iter([])
		result = _verify_files(self.plan, self.source)
		self.assertEqual(result["status"], "Failed")
		self.assertEqual(result["failures"], ["File count mismatch: 0 != 1"])

	def test_copy_mode_still_rejects_missing_source_blob(self):
		self.source.settings = configured_settings()
		self.row["missing_blob"] = 1
		with self.assertRaisesRegex(MigrationError, "has no source blob"):
			_run_files("RUN", self.plan, self.source, dry_run=True)


class MigrationUserPreservationTest(unittest.TestCase):
	"""Exercise the live SQL writer on local-only rows, rolled back after each test."""

	def setUp(self):
		frappe.db.savepoint("migration_user_preservation")
		self.addCleanup(frappe.db.rollback, save_point="migration_user_preservation")
		self.target = FrappeBulkTarget()
		self.prefix = "_Test Migration User " + frappe.generate_hash(length=10)
		self.name = self.prefix.lower().replace(" ", "-") + "@example.invalid"
		self.roles = [self.prefix + suffix for suffix in (" ERP", " Shared", " MRP")]
		self.target.upsert_batch(
			"Role", [{"doctype": "Role", "name": role, "role_name": role} for role in self.roles]
		)
		self.target.upsert_batch(
			"Email Account",
			[
				{
					"doctype": "Email Account",
					"name": self.prefix,
					"email_id": self.name,
					"enable_incoming": 0,
					"enable_outgoing": 0,
				}
			],
		)
		self.source_document = {
			"doctype": "User",
			"name": self.name,
			"email": self.name,
			"first_name": "MRP local test",
			"enabled": 1,
			"username": self.name.split("@")[0],
			"mobile_no": frappe.generate_hash(length=10),
			"api_key": frappe.generate_hash(length=15),
			"time_zone": "Asia/Kolkata",
			"send_welcome_email": 0,
			"roles": [
				{"doctype": "Has Role", "name": frappe.generate_hash(length=10), "role": role}
				for role in self.roles[1:]
			],
			"block_modules": [
				{"doctype": "Block Module", "name": frappe.generate_hash(length=10), "module": "Desk"}
			],
			"user_emails": [
				{
					"doctype": "User Email",
					"name": frappe.generate_hash(length=10),
					"email_account": self.prefix,
					"email_id": self.name,
				}
			],
			"social_logins": [
				{
					"doctype": "User Social Login",
					"name": frappe.generate_hash(length=10),
					"provider": "local-test",
					"userid": "mrp-local-id",
				}
			],
			"__migration_passwords": {"password": "mrp-local-password", "api_secret": "mrp-local-secret"},
		}
		doctypes = ["User", *(field.options for field in frappe.get_meta("User").get_table_fields())]
		self.plan = SimpleNamespace(
			specs={}, target_schemas={doctype: frappe.get_meta(doctype).as_dict() for doctype in doctypes}
		)

	def snapshot(self):
		return {
			"row": frappe.db.get_value("User", self.name, "*", as_dict=True),
			"children": {
				field.fieldname: frappe.get_all(
					field.options,
					filters={"parent": self.name, "parenttype": "User", "parentfield": field.fieldname},
					fields=["*"],
					order_by="name",
					limit_page_length=0,
				)
				for field in frappe.get_meta("User").get_table_fields()
			},
			"auth": frappe.db.sql(
				"SELECT * FROM __Auth WHERE doctype='User' AND name=%s ORDER BY fieldname",
				(self.name,),
			),
		}

	def test_existing_user_keeps_row_auth_and_children_across_both_phases(self):
		erp = deepcopy(self.source_document)
		erp.update(first_name="ERP local test", enabled=0, username=None, mobile_no=None, time_zone="UTC")
		erp["api_key"] = frappe.generate_hash(length=15)
		erp["roles"][1]["role"] = self.roles[0]
		erp["block_modules"][0]["module"] = "Core"
		erp["social_logins"][0]["userid"] = "erp-local-id"
		erp["__migration_passwords"] = {"api_secret": "erp-local-secret"}
		self.target.upsert_batch("User", [erp])
		update_password(self.name, "erp-local-password")
		before = self.snapshot()
		# The incoming missing-role hash deliberately collides with an ERP-only role.
		self.source_document["name"] = self.name.upper()
		source = SimpleNamespace(
			iter_supporting_documents=lambda doctype, names: (
				iter([deepcopy(self.source_document)]) if doctype == "User" else iter([])
			),
			iter_approved_frappe_documents=lambda: iter([deepcopy(self.source_document)]),
		)
		reconciliation = {}
		_load_supporting_external_masters(
			self.target,
			source,
			{"User": {self.source_document["name"]}},
			plan=self.plan,
			dry_run=False,
			reconciliation=reconciliation,
		)
		self.assertEqual(
			reconciliation["preserved_target_identities"]["User"], {self.source_document["name"]: self.name}
		)
		with patch("essdee_yrp.migration.live.frappe.db.commit"):
			report = _run_approved_frappe_data(self.plan, source, self.target, dry_run=False, batch_size=1)
		self.target.upsert_batch("User", [self.source_document])
		after = self.snapshot()
		self.assertEqual(before["row"], after["row"])
		self.assertEqual(before["auth"], after["auth"])
		before_roles = before["children"].pop("roles")
		after_roles = after["children"].pop("roles")
		self.assertEqual(before["children"], after["children"])
		self.assertEqual({row.role for row in after_roles}, set(self.roles))
		self.assertEqual(len(after_roles), 3)
		for row in before_roles:
			self.assertIn(row, after_roles)
		preserved = report["preserved_target_identities"]["User"]
		self.assertEqual(preserved, {self.source_document["name"]: self.name})
		verified = _verify_approved_frappe_data(self.plan, source, preserved_users=preserved)
		self.assertEqual(verified["failures"], [])
		self.assertEqual(verified["status"], "Pass")
		self.assertEqual(after["auth"], self.snapshot()["auth"])

	def test_new_user_inserts_source_row_children_and_passwords(self):
		self.target.upsert_batch("User", [self.source_document])
		verified = _verify_transformed_value_batch([self.source_document], self.plan, preserved_users={})
		self.assertEqual(verified["failures"], [])
		for fieldname, expected in self.source_document["__migration_passwords"].items():
			self.assertEqual(get_decrypted_password("User", self.name, fieldname), expected)
		self.assertEqual(frappe.db.get_value("User", self.name, "enabled"), 1)

	def test_approved_new_user_is_verified_exactly_and_reports_no_preserved_identity(self):
		source = SimpleNamespace(
			iter_approved_frappe_documents=lambda: iter([deepcopy(self.source_document)])
		)
		with patch("essdee_yrp.migration.live.frappe.db.commit"):
			report = _run_approved_frappe_data(self.plan, source, self.target, dry_run=False, batch_size=1)
		self.assertEqual(report["preserved_target_identities"], {"User": {}})
		verified = _verify_approved_frappe_data(self.plan, source, preserved_users={})
		self.assertEqual(verified["failures"], [])
		self.assertEqual(verified["verified_password_values"], 1)
		frappe.db.set_value("User", self.name, "first_name", "unexpected change", update_modified=False)
		self.assertEqual(
			_verify_approved_frappe_data(self.plan, source, preserved_users={})["status"], "Failed"
		)

	def test_verification_rejects_missing_user_and_missing_source_role(self):
		self.assertIn(
			f"Missing User {self.name}",
			_verify_transformed_value_batch([self.source_document], self.plan)["failures"],
		)
		erp = deepcopy(self.source_document)
		erp["roles"] = erp["roles"][:1]
		self.target.upsert_batch("User", [erp])
		result = _verify_transformed_value_batch([self.source_document], self.plan)
		self.assertEqual(result["failures"], [f"Missing source role for User {self.name}: {self.roles[2]}"])
		self.assertEqual(len(self.snapshot()["children"]["roles"]), 1)

	def test_new_user_alias_collision_cannot_update_an_existing_user(self):
		self.target.upsert_batch("User", [self.source_document])
		before = self.snapshot()
		new_user = deepcopy(self.source_document)
		new_user.update(name="new-" + self.name, email="new-" + self.name, first_name="Another local user")
		for field in frappe.get_meta("User").get_table_fields():
			for child in new_user.get(field.fieldname) or []:
				child["name"] = frappe.generate_hash(length=10)
		self.target.upsert_batch("User", [new_user])
		self.assertEqual(before, self.snapshot())
		self.assertEqual(frappe.db.get_value("User", new_user["name"], "first_name"), "Another local user")
		for fieldname in ("username", "mobile_no", "api_key"):
			self.assertIsNone(frappe.db.get_value("User", new_user["name"], fieldname))

	def test_existing_user_rejects_a_role_that_has_not_been_loaded(self):
		self.target.upsert_batch("User", [self.source_document])
		before = self.snapshot()
		self.source_document["roles"] = [{"doctype": "Has Role", "role": self.prefix + " Missing"}]
		with self.assertRaisesRegex(MigrationError, "Invalid source role"):
			self.target.upsert_batch("User", [self.source_document])
		self.assertEqual(before, self.snapshot())
