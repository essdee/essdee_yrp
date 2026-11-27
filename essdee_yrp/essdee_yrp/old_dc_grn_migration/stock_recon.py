"""Lots whose finished cloth came into yrp by Stock Reconciliation (or by Lot Transfer from a sub-lot): their
last-process GRNs land in that warehouse just after it, and a Material Issue of the same qty follows each GRN.

A yrp Stock Reconciliation snaps the balance to its count on every replay, so a migrated receipt dated before it would
be absorbed (and its SLE qty would no longer match the bucket). Posting the GRN after the reconciliation and issuing
the same qty right after keeps every later balance as it is; FIFO makes the issue take the reconciled stock first, so
cutting consumes the migrated cloth. A Lot Transfer in is treated the same way, so the cloth is not counted twice.
"""

from datetime import datetime, timedelta

import frappe
from frappe.utils import flt, get_datetime
from yrp.stock.save_stock_items import group_items_for_ui

# User decision 27-11-2026: lot -> warehouse its finished cloth was reconciled into and cut from.
STOCK_RECON_LOTS = {
	"F0826-40": "S-0005",
	"F0826-41": "S-0164",
	"F0826-42": "S-0164",
	"F0826-43": "S-0163",
	"F0826-44": "S-0164",
	"F0926-46": "S-0163",
	"F0926-47": "S-0163",
	"F1026-57": "S-0005",
}
# User decision 27-11-2026: lot -> warehouse its finished cloth came into by SD YRP Lot Transfer and was cut from
# (F0826-36: LT-2026-02618 from F0826-36/1 on 20-10-2026).
LOT_TRANSFER_LOTS = {"F0826-36": "S-0163"}
RECONCILIATION = "YRP Stock Reconciliation"
LOT_TRANSFER = "SD YRP Lot Transfer"
ISSUE_NOTES = {RECONCILIATION: "(stock reconciliation issue)", LOT_TRANSFER: "(lot transfer issue)"}


class StockReconError(Exception):
	"""A migrated receipt cannot replace the reconciled stock the way the user decided."""


def get_recon_warehouse(lot):
	return STOCK_RECON_LOTS.get(lot) or LOT_TRANSFER_LOTS.get(lot)


def get_anchor_voucher(lot):
	"""The voucher type that brought the lot's finished cloth into yrp."""
	return LOT_TRANSFER if lot in LOT_TRANSFER_LOTS else RECONCILIATION


def get_recon_buckets(lot, warehouse):
	"""{item variant: (first reconciliation or lot transfer in, first outflow after it or None)} for the lot."""
	rows = frappe.db.sql(
		"""select item, voucher_type, qty, posting_datetime from `tabYRP Stock Ledger Entry`
		where is_cancelled = 0 and lot = %s and warehouse = %s order by posting_datetime, creation""",
		(lot, warehouse),
		as_dict=True,
	)
	return build_recon_buckets(rows, get_anchor_voucher(lot))


def build_recon_buckets(rows, anchor=RECONCILIATION):
	"""anchor: the voucher type that brought the cloth in; a Lot Transfer counts only where it adds stock."""
	recon, outflow = {}, {}
	for row in rows:
		when = get_datetime(row.posting_datetime)
		if row.voucher_type == anchor and (anchor == RECONCILIATION or flt(row.qty) > 0):
			recon.setdefault(row.item, when)
		elif row.item in recon and flt(row.qty) < 0:
			outflow.setdefault(row.item, when)
	return {item: (when, outflow.get(item)) for item, when in recon.items()}


def get_receipt_posting(buckets, items, old_date, sequence):
	"""(date, time, note) for a GRN receiving items: one second per sequence after the latest first reconciliation of
	its items, or its old date late in the day when that is later. Note is set when cutting already took stock."""
	missing = sorted(item for item in items if item not in buckets)
	if missing:
		raise StockReconError(
			f"no Stock Reconciliation or Lot Transfer in of {', '.join(missing)} in this warehouse for the lot"
		)
	start = max(buckets[item][0] for item in items).replace(microsecond=0)
	when = max(start + timedelta(seconds=sequence), datetime.fromisoformat(f"{old_date} 23:00:00"))
	outflows = [buckets[item][1] for item in items if buckets[item][1]]
	note = ""
	if outflows and when >= min(outflows):
		note = (
			f"posted {when:%d-%m-%Y %H:%M:%S}, after stock was first taken on {min(outflows):%d-%m-%Y %H:%M}"
		)
	return when.strftime("%Y-%m-%d"), when.strftime("%H:%M:%S"), note


def get_received_stock(grn, warehouse):
	"""[{item, qty, lot, received_type}] the GRN added to warehouse."""
	rows = frappe.db.sql(
		"""select item, lot, received_type, sum(qty) qty from `tabYRP Stock Ledger Entry`
		where is_cancelled = 0 and voucher_type = 'YRP Goods Received Note' and voucher_no = %s
		and warehouse = %s and qty > 0 group by item, lot, received_type""",
		(grn, warehouse),
		as_dict=True,
	)
	return [row for row in rows if flt(row.qty) > 0]


def make_material_issue(grn_doc, warehouse, tag):
	"""Issue what the GRN put into warehouse, one second after it."""
	stock = get_received_stock(grn_doc.name, warehouse)
	if not stock:
		raise StockReconError(f"{grn_doc.name} put nothing into {warehouse}")
	items = [
		{
			"item": row.item,
			"qty": flt(row.qty, 6),
			"uom": frappe.db.get_value("Item", row.item, "stock_uom"),
			"lot": row.lot,
			"received_type": row.received_type,
		}
		for row in stock
	]
	when = get_datetime(f"{grn_doc.posting_date} {grn_doc.posting_time}").replace(microsecond=0) + timedelta(
		seconds=1
	)
	doc = frappe.new_doc("YRP Stock Entry")
	doc.update(
		{
			"naming_series": "STE-.YYYY.-",
			"purpose": "Material Issue",
			"from_warehouse": warehouse,
			"comments": tag,
			"edit_posting_date_and_time": 1,
			"posting_date": when.strftime("%Y-%m-%d"),
			"posting_time": when.strftime("%H:%M:%S"),
		}
	)
	doc.item_details = frappe.as_json(group_items_for_ui(items, "YRP Stock Entry"))
	doc.insert()
	doc.submit()
	return doc


def get_issue_tag(grn_number, lot):
	from essdee_yrp.essdee_yrp.old_dc_grn_migration.documents import get_tag

	return f"{get_tag(grn_number)} {ISSUE_NOTES[get_anchor_voucher(lot)]}"
