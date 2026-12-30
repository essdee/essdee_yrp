"""Essdee entry point of the yrp Work Order reopen."""

import frappe
from yrp.stock import work_order_reopen
from yrp.stock.work_order_reopen import (
	get_reopen_comment,
	get_unreversed_close_entries,
	make_reopen_receipt,
	restore_deliverable_stock_update,
)


@frappe.whitelist(methods=["POST"])
def reopen_work_order(work_order):
	return work_order_reopen.reopen_work_order(work_order)
