"""Move the GRN consumed material rows into the table owned by YRP.

Runs before model sync so that the rows, the old Custom Field and the new standard
field change together. The old database table is kept as a safety copy.
"""

import json

import frappe

OLD_DOCTYPE = "SD YRP GRN Deliverable"
NEW_DOCTYPE = "YRP GRN Deliverable"
OLD_CUSTOM_FIELD = "YRP Goods Received Note-grn_deliverables"


def execute():
	frappe.reload_doc("yrp", "doctype", "yrp_grn_deliverable")
	if not frappe.db.exists("DocType", NEW_DOCTYPE):
		frappe.throw(f"{NEW_DOCTYPE} is missing. Deploy the matching yrp version together with essdee_yrp.")
	add_essdee_fields()
	if not is_move_pending():
		return

	copied = copy_rows(f"tab{OLD_DOCTYPE}", f"tab{NEW_DOCTYPE}")
	frappe.db.delete("Custom Field", {"name": OLD_CUSTOM_FIELD})
	frappe.db.delete("Custom Field", {"dt": OLD_DOCTYPE})
	# The first schema statement in here commits the copy and the field change together.
	frappe.reload_doc("yrp", "doctype", "yrp_goods_received_note")
	frappe.clear_cache(doctype="YRP Goods Received Note")
	print(f"{NEW_DOCTYPE}: {copied} rows match {OLD_DOCTYPE}")


def is_move_pending():
	if not frappe.db.table_exists(OLD_DOCTYPE, cached=False):
		return False
	if frappe.db.exists("Custom Field", OLD_CUSTOM_FIELD):
		return True
	return bool(count_rows(f"tab{OLD_DOCTYPE}") and not count_rows(f"tab{NEW_DOCTYPE}"))


def add_essdee_fields():
	"""Create the Essdee columns early from the fixture, their only definition."""
	with open(frappe.get_app_path("essdee_yrp", "fixtures", "custom_field.json"), encoding="utf-8") as file:
		rows = [row for row in json.load(file) if row["dt"] == NEW_DOCTYPE]
	for row in rows:
		if not frappe.db.exists("Custom Field", row["name"]):
			frappe.get_doc(row).insert(ignore_permissions=True)


def copy_rows(old_table, new_table):
	"""Copy every row unchanged and stop on any difference."""
	old_columns, new_columns = get_column_types(old_table), get_column_types(new_table)
	columns = [column for column in old_columns if column in new_columns]
	check_columns_left_behind(old_table, [column for column in old_columns if column not in new_columns])
	# Rows already there come from an earlier move; they must match, never be overwritten.
	if not count_rows(new_table):
		names = ", ".join(f"`{column}`" for column in columns)
		frappe.db.sql(f"INSERT INTO `{new_table}` ({names}) SELECT {names} FROM `{old_table}`")
	return check_same_rows(old_table, new_table, {column: old_columns[column] for column in columns})


def check_columns_left_behind(table, columns):
	for column in columns:
		used = frappe.db.sql(
			f"SELECT COUNT(*) FROM `{table}` WHERE NOT (`{column}` <=> DEFAULT(`{column}`))"
		)[0][0]
		if used:
			frappe.throw(f"{table}.{column} has {used} values but no column in {NEW_DOCTYPE}")


def check_same_rows(old_table, new_table, column_types):
	same = " AND ".join(
		f"BINARY o.`{column}` <=> BINARY n.`{column}`"
		if any(kind in column_type for kind in ("char", "text"))
		else f"o.`{column}` <=> n.`{column}`"
		for column, column_type in column_types.items()
	)
	old_count, new_count = count_rows(old_table), count_rows(new_table)
	matching = frappe.db.sql(
		f"SELECT COUNT(*) FROM `{old_table}` o INNER JOIN `{new_table}` n ON n.name = o.name WHERE {same}"
	)[0][0]
	if not old_count == new_count == matching:
		frappe.throw(
			f"{new_table} does not match {old_table}: {old_count} old rows, "
			f"{new_count} new rows, {matching} identical. Nothing was moved."
		)
	return matching


def get_column_types(table):
	return {row[0]: row[1].lower() for row in frappe.db.sql(f"SHOW COLUMNS FROM `{table}`")}


def count_rows(table):
	return frappe.db.sql(f"SELECT COUNT(*) FROM `{table}`")[0][0]
