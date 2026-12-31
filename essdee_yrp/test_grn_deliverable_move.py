import json
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.patches import move_grn_deliverables_to_yrp as move

OLD, NEW = "test_grn_move_old", "test_grn_move_new"
COLUMNS = """name varchar(140) primary key, parent varchar(140), idx int not null default 0,
	item varchar(140), quantity decimal(21,{scale}) not null default 0, payload longtext"""


class TestCopyRows(IntegrationTestCase):
	def setUp(self):
		self.create(OLD, ", legacy varchar(140)")
		self.create(NEW, ", extra int not null default 0")
		frappe.db.sql(
			f"INSERT INTO `{OLD}` (name, parent, idx, item, quantity, payload) VALUES ('r1','G1',1,'A',1.234567,'{{\"lot\": \"L\"}}'),"
			"('r2','G1',2,NULL,0,NULL),('r3','G2',1,'a',5,'')"
		)

	def tearDown(self):
		for table in (OLD, NEW):
			self.temporary_table_sql(f"DROP TEMPORARY TABLE IF EXISTS `{table}`")

	def temporary_table_sql(self, query):
		# Frappe refuses every CREATE and DROP after a write; temporary tables never commit.
		with patch.object(frappe.db, "transaction_writes", 0):
			frappe.db.sql(query)

	def create(self, table, more="", scale=6):
		self.temporary_table_sql(f"DROP TEMPORARY TABLE IF EXISTS `{table}`")
		self.temporary_table_sql(
			f"CREATE TEMPORARY TABLE `{table}` ({COLUMNS.format(scale=scale)}{more}) COLLATE utf8mb4_unicode_ci"
		)

	def rows(self, table):
		return frappe.db.sql(f"SELECT name,parent,idx,item,quantity,payload FROM `{table}` ORDER BY name")

	def test_rows_keep_names_and_every_value(self):
		self.assertEqual(move.copy_rows(OLD, NEW), 3)
		self.assertEqual(self.rows(NEW), self.rows(OLD))

	def test_running_again_changes_nothing(self):
		move.copy_rows(OLD, NEW)
		self.assertEqual(move.copy_rows(OLD, NEW), 3)
		self.assertEqual(self.rows(NEW), self.rows(OLD))

	def test_changed_value_stops(self):
		move.copy_rows(OLD, NEW)
		# Only the letter case differs, which the column collation ignores.
		frappe.db.sql(f"UPDATE `{NEW}` SET item='A' WHERE name='r3'")
		with self.assertRaisesRegex(frappe.ValidationError, "3 old rows, 3 new rows, 2 identical"):
			move.copy_rows(OLD, NEW)

	def test_row_missing_from_old_table_stops_and_is_not_overwritten(self):
		frappe.db.sql(f"INSERT INTO `{NEW}` (name) VALUES ('later')")
		with self.assertRaisesRegex(frappe.ValidationError, "3 old rows, 1 new rows, 0 identical"):
			move.copy_rows(OLD, NEW)
		self.assertEqual([row[0] for row in self.rows(NEW)], ["later"])

	def test_lost_decimals_stop(self):
		self.create(NEW, scale=3)
		with self.assertRaisesRegex(frappe.ValidationError, "2 identical"):
			move.copy_rows(OLD, NEW)

	def test_old_only_column_stops_only_when_it_has_values(self):
		self.assertEqual(move.copy_rows(OLD, NEW), 3)
		frappe.db.sql(f"UPDATE `{OLD}` SET legacy='x' WHERE name='r1'")
		with self.assertRaisesRegex(frappe.ValidationError, "legacy has 1 values"):
			move.copy_rows(OLD, NEW)


class TestGRNDeliverableOwnership(IntegrationTestCase):
	def test_finished_move_is_not_repeated(self):
		with (
			patch.object(move.frappe, "reload_doc"),
			patch.object(move, "count_rows", return_value=5),
			patch.object(move, "copy_rows") as copy_rows,
		):
			move.execute()
		copy_rows.assert_not_called()

	def test_essdee_fields_are_custom_fields_on_the_yrp_table(self):
		meta = frappe.get_meta(move.NEW_DOCTYPE, cached=False)
		self.assertEqual(meta.get_field("lot").options, "SD YRP Lot")
		for fieldname in ("lot", "table_index", "row_index", "comments"):
			self.assertEqual(
				frappe.db.get_value(
					"Custom Field", {"dt": move.NEW_DOCTYPE, "fieldname": fieldname}, "module"
				),
				"Essdee YRP",
			)
		self.assertIn("lot", frappe.db.get_table_columns(move.NEW_DOCTYPE))

	def test_grn_uses_the_yrp_table_once(self):
		self.assertFalse(frappe.db.exists("Custom Field", move.OLD_CUSTOM_FIELD))
		fields = [
			field
			for field in frappe.get_meta("YRP Goods Received Note", cached=False).fields
			if field.fieldname == "grn_deliverables"
		]
		self.assertEqual([field.options for field in fields], [move.NEW_DOCTYPE])

	def test_fixture_no_longer_brings_back_the_old_field(self):
		with open(frappe.get_app_path("essdee_yrp", "fixtures", "custom_field.json")) as file:
			self.assertNotIn(move.OLD_DOCTYPE, json.dumps(json.load(file)))
