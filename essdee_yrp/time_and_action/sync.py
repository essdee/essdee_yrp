"""Keep each T&A's Item, Qty and Sizes in step with its Lot or Production Order, without saving the T&A."""

import frappe
from frappe.utils import flt

from essdee_yrp.time_and_action.create import (
	AGAINST_DOCTYPES,
	TIME_AND_ACTION,
	get_against_values,
	get_sizes,
)

SYNCED_FIELDS = ("item", "qty", "sizes")


def sync_time_and_actions(source, method=None) -> list[str]:
	"""Lot / Production Order doc hook: write changed Item, Qty and Sizes to its T&As; returns the T&As changed."""
	rows = frappe.get_all(
		TIME_AND_ACTION,
		filters={"against": source.doctype, "against_id": source.name},
		fields=["name", *SYNCED_FIELDS],
	)
	if not rows:
		return []
	values = get_against_values(source)
	return [row.name for row in rows if write_changes(row, values)]


def sync_ipd_sizes(ipd, method=None) -> None:
	"""Item Production Detail doc hook: refresh Sizes of the T&As whose Lot or Production Order uses it."""
	sizes = None
	for against in AGAINST_DOCTYPES:
		sources = frappe.get_all(against, filters={"production_detail": ipd.name}, pluck="name")
		if not sources:
			continue
		rows = frappe.get_all(
			TIME_AND_ACTION,
			filters={"against": against, "against_id": ["in", sources]},
			fields=["name", "sizes"],
		)
		if rows and sizes is None:
			sizes = get_sizes(ipd.name) or ""
		for row in rows:
			write_changes(row, {"sizes": sizes or None})


def write_changes(row, values: dict) -> bool:
	changed = {field: value for field, value in values.items() if not is_same(row.get(field), value)}
	if changed:
		frappe.db.set_value(TIME_AND_ACTION, row.name, changed, update_modified=False)
	return bool(changed)


def is_same(stored, value) -> bool:
	if isinstance(value, float):
		return flt(stored) == flt(value)
	return (stored or None) == (value or None)
