# Copyright (c) 2026, anas@essdee.fit and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.utils import flt

from essdee_yrp.api.work_order import _resolve_variant
from essdee_yrp.essdee_yrp.doctype.sd_yrp_ipd_settings.sd_yrp_ipd_settings import get_colour_attribute
from essdee_yrp.fabric_plan import get_plan_requirement, solve_chain_backward


def get_lot_yarn_requirement(lot_doc, program_rows):
	"""Yarn kg the Lot's knitting consumes for ``program_rows`` (final cloth routes).

	Walks each cloth IPD backward like the fabric plan ledger; returns
	[{yarn_item, yarn_colour, qty}] per yarn variant."""
	linked = {row.cloth_item: row.production_detail for row in lot_doc.get("lot_fabric_details") or []}
	by_cloth = {}
	for row in program_rows:
		if flt(row.weight) > 0:
			by_cloth.setdefault(row.cloth_item, []).append(row)
	yarns = {}
	for cloth_item, rows in by_cloth.items():
		if not linked.get(cloth_item):
			frappe.throw(_("Lot {0}: cloth {1} has no linked IPD.").format(lot_doc.name, cloth_item))
		ipd = frappe.get_cached_doc("YRP Item Production Detail", linked[cloth_item])
		step_plans, unreachable = solve_chain_backward(ipd, get_plan_requirement(ipd, rows))
		if unreachable:
			frappe.throw(
				_("Lot {0}: IPD {1} has no chain path for {2}.").format(
					lot_doc.name, ipd.name, unreachable[0]["attrs"]
				)
			)
		conversion = next((plan for plan in step_plans if plan["shape"] == "conversion"), None)
		for (item, attrs), kg in (conversion or {}).get("input_items", {}).items():
			if not item:
				frappe.throw(_("IPD {0}: the Knitting input has no yarn Item.").format(ipd.name))
			attrs = dict(attrs)
			variant = _resolve_variant(item, attrs)
			yarn = yarns.setdefault(
				variant,
				{"yarn_item": variant, "yarn_colour": attrs.get(get_colour_attribute()), "qty": 0},
			)
			yarn["qty"] += kg
	for yarn in yarns.values():
		yarn["qty"] = flt(yarn["qty"], 3)
	return list(yarns.values())
