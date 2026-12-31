"""Disable pre-existing enabled Item variants whose primary Size falls outside their template's Size Range.

Runs automatically on `bench migrate` so existing production data satisfies
`essdee_yrp.product_sales.validate_variant_size_range` without crashing on
unrelated legacy Item hooks or altering manually disabled in-range variants.
"""

import frappe
from yrp import attribute_links as attribute_db

from essdee_yrp.product_sales import IPD_SETTINGS, get_range_size_labels


def execute():
	if not frappe.db.exists("DocType", "SD YRP FG Item Size Range"):
		return
	if not frappe.db.has_column("Item", "custom_size_range"):
		return

	default_primary = (
		attribute_db.get_single_value(IPD_SETTINGS, "default_primary_attribute")
		if frappe.db.exists("DocType", IPD_SETTINGS)
		else None
	) or "Size"

	templates = frappe.get_all(
		"Item",
		filters={
			"has_variants": 1,
			"variant_of": ["is", "not set"],
			"custom_size_range": ["is", "set"],
		},
		fields=["name", "custom_size_range", "primary_attribute"],
		order_by="name asc",
	)
	if not templates:
		return

	logger = frappe.logger("essdee_yrp")
	range_cache = {}
	disabled_by_template = {}

	for tpl in templates:
		size_range = tpl.custom_size_range
		if size_range not in range_cache:
			range_cache[size_range] = (
				get_range_size_labels(size_range)
				if frappe.db.exists("SD YRP FG Item Size Range", size_range)
				else set()
			)
		allowed = range_cache[size_range]
		if not allowed:
			logger.warning(
				"disable_out_of_range_size_variants: skipping template %s because Size Range %s has no sizes.",
				tpl.name,
				size_range,
			)
			continue

		primary = tpl.primary_attribute or default_primary
		rows = frappe.db.sql(
			"""
			select v.name as item, p.attribute_value as size
			from `tabItem` v
			join `tabItem Variant Attribute` p
				on p.parent = v.name
				and p.parenttype = 'Item'
				and p.parentfield = 'attributes'
				and p.attribute = %(primary)s
			where v.variant_of = %(template)s
			  and v.disabled = 0
			order by v.name asc
			""",
			{"template": tpl.name, "primary": primary},
			as_dict=True,
		)

		out_of_range = [
			(row.item, attribute_db.value(row.size))
			for row in rows
			if row.size and attribute_db.value(row.size) not in allowed
		]
		if not out_of_range:
			continue

		for variant_name, _size in out_of_range:
			# Direct DB update avoids triggering unrelated legacy Item validate/on_update hooks
			# (e.g., record-level user locks or external syncs) during bench migrate.
			frappe.db.set_value("Item", variant_name, "disabled", 1, update_modified=True)
			frappe.clear_document_cache("Item", variant_name)

		disabled_by_template[tpl.name] = (size_range, out_of_range)
		summary = ", ".join(f"{code} ({size})" for code, size in out_of_range[:20])
		if len(out_of_range) > 20:
			summary += f" (+{len(out_of_range) - 20} more)"
		frappe.get_doc(
			{
				"doctype": "Comment",
				"comment_type": "Info",
				"reference_doctype": "Item",
				"reference_name": tpl.name,
				"content": (
					f"Migration auto-disabled {len(out_of_range)} variant(s) outside Size Range "
					f"<b>{frappe.utils.escape_html(size_range)}</b>: {frappe.utils.escape_html(summary)}"
				),
			}
		).insert(ignore_permissions=True)

	total_disabled = sum(len(items) for _, items in disabled_by_template.values())
	if total_disabled:
		logger.info(
			"disable_out_of_range_size_variants: disabled %s out-of-range variant(s) across %s template(s).",
			total_disabled,
			len(disabled_by_template),
		)
		print(
			f"[essdee_yrp] Disabled {total_disabled} out-of-range variant(s) across "
			f"{len(disabled_by_template)} template(s)."
		)
