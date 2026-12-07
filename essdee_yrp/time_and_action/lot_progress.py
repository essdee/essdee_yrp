from collections import defaultdict
from functools import cached_property

import frappe
from frappe.utils import cint, flt
from yrp.utils import update_if_string_instance

from essdee_yrp.dynamic_packing import LEGACY_BATCH_TRACKING_VERSION
from essdee_yrp.finishing.status import get_set_item_parts_count
from essdee_yrp.planning.dashboard import ladder
from essdee_yrp.planning.dashboard.lot_metrics import LotMetrics

WAITING_FOR_IRONING = "Waiting for Ironing"
WAITING_FOR_CUTTING = "Waiting for Cutting"
IRONING_ACTION = "ironning and packing"
CUTTING_ACTION = "cutting"


def normalize_action(action: str) -> str:
	return " ".join(action.split()).lower()


def is_pending_from(steps: dict, action_key: str) -> bool:
	"""The T&A has `action_key` and neither it nor any later action has an actual date."""
	keys = [normalize_action(action) for action in steps]
	if action_key not in keys:
		return False
	return not any(step.get("actual") for step in list(steps.values())[keys.index(action_key) :])


class LotProgress:
	"""Batched production facts of many Lots for the T&A sheet: Finishing Plan GRN and dispatched pieces, and the extra statuses."""

	def __init__(self, lots):
		self.lots = list(dict.fromkeys(lots))
		self.metrics = LotMetrics([{"name": lot} for lot in self.lots])

	def get_status(self, lot: str, steps: dict, stage: str) -> str:
		"""`stage` from the actual dates, unless a quantity status applies before its action is dated."""
		if self.is_waiting_for_ironing(lot) and is_pending_from(steps, IRONING_ACTION):
			return WAITING_FOR_IRONING
		if self.is_waiting_for_cutting(lot) and is_pending_from(steps, CUTTING_ACTION):
			return WAITING_FOR_CUTTING
		return stage

	def is_waiting_for_ironing(self, lot: str) -> bool:
		"""Sewing Work Orders received ≥ 90% of the cut (else planned) pieces and no DC against a packing Work Order yet."""
		planned, cut = self.metrics.order_quantities.get(lot, (0.0, 0.0))
		basis = ladder.get_basis(planned, cut)
		if not basis or lot in self.finishing_delivered_lots:
			return False
		sewing = [
			order
			for order in self.metrics.get_production_orders(lot)
			if order["process_name"] in self.metrics.sewing
		]
		received = sum(self.metrics.get_order_total(order, "received") for order in sewing)
		return received / basis >= ladder.SEWN_SHARE

	def is_waiting_for_cutting(self, lot: str) -> bool:
		"""A Work Order exists, but no live Cutting LaySheet or Cutting Marker on the Lot's Cutting Plans."""
		return bool(self.metrics.get_production_orders(lot)) and lot not in self.laid_lots

	@cached_property
	def finishing_delivered_lots(self) -> set[str]:
		"""Lots with a submitted Delivery Challan against one of their packing (includes packing) Work Orders."""
		packing = {
			order["name"]: order["lot"] for order in self.metrics.orders if cint(order["includes_packing"])
		}
		if not packing:
			return set()
		work_orders = frappe.get_all(
			"YRP Delivery Challan",
			filters={"docstatus": 1, "work_order": ["in", list(packing)]},
			pluck="work_order",
			distinct=True,
		)
		return {packing[name] for name in work_orders}

	@cached_property
	def laid_lots(self) -> set[str]:
		"""Lots with a live Cutting LaySheet or Cutting Marker on one of their non-cancelled Cutting Plans."""
		if not self.lots:
			return set()
		rows = frappe.db.sql(
			"""select cp.lot from `tabSD YRP Cutting Plan` cp
			where cp.lot in %(lots)s and cp.docstatus<2 and ifnull(cp.cp_status, '')<>'Cancelled'
				and (exists(select 1 from `tabSD YRP Cutting Marker` marker
						where marker.cutting_plan=cp.name and marker.docstatus<2)
					or exists(select 1 from `tabSD YRP Cutting LaySheet` laysheet
						where laysheet.cutting_plan=cp.name and ifnull(laysheet.status, '')<>'Cancelled'))""",
			{"lots": tuple(self.lots)},
		)
		return {lot for (lot,) in rows}

	@cached_property
	def finishing_plans(self) -> list:
		if not self.lots:
			return []
		return frappe.db.sql(
			"""select fp.name, fp.lot, fp.work_order, fp.pieces_per_box,
				coalesce(nullif(fp.production_detail, ''), lot.production_detail) as production_detail
			from `tabSD YRP Finishing Plan` fp left join `tabSD YRP Lot` lot on lot.name=fp.lot
			where fp.lot in %(lots)s""",
			{"lots": tuple(self.lots)},
			as_dict=True,
		)

	@cached_property
	def packed_pieces(self) -> dict[str, float]:
		"""{lot: pieces} the Dispatch auto date measures against: finishing_dates.get_packed_pieces of each plan, batched."""
		boxes = self.get_plan_sums("SD YRP Finishing Plan GRN Detail", "quantity")
		dynamic = self.dynamic_packed
		result = defaultdict(float)
		for plan in self.finishing_plans:
			parts = get_set_item_parts_count(plan)
			key = (plan.work_order, plan.lot)
			if key in dynamic:
				result[plan.lot] += dynamic[key] * parts
			else:
				result[plan.lot] += boxes.get(plan.name, 0.0) * flt(plan.pieces_per_box) * parts
		return result

	@cached_property
	def dispatched_pieces(self) -> dict[str, float]:
		"""{lot: pieces} of the plans' live dispatch logs, the Dispatch auto date's running total."""
		dispatched = self.get_plan_sums(
			"SD YRP Finishing Plan Dispatch Log",
			"dispatch_pieces",
			"and cancelled=0 and posting_date is not null",
		)
		result = defaultdict(float)
		for plan in self.finishing_plans:
			result[plan.lot] += dispatched.get(plan.name, 0.0)
		return result

	def get_plan_sums(self, child_doctype: str, field: str, condition: str = "") -> dict[str, float]:
		names = tuple(plan.name for plan in self.finishing_plans)
		if not names:
			return {}
		rows = frappe.db.sql(
			f"""select parent, sum(`{field}`) from `tab{child_doctype}`
			where parenttype='SD YRP Finishing Plan' and parent in %(names)s {condition} group by parent""",
			{"names": names},
		)
		return {parent: flt(total) for parent, total in rows}

	@cached_property
	def dynamic_packed(self) -> dict[tuple, float]:
		"""{(work order, lot): packed pieces} of batch-tracked packing GRNs, as get_dynamic_packed_qty totals them."""
		work_orders = tuple({plan.work_order for plan in self.finishing_plans if plan.work_order})
		if not work_orders:
			return {}
		rows = frappe.db.sql(
			"""select grn.against_id, grn.lot, batch.box_quantity, batch.ratio_json
			from `tabYRP Goods Received Note` grn
			left join `tabSD YRP GRN Packing Batch` batch
				on batch.parent=grn.name and batch.parenttype='YRP Goods Received Note'
			where grn.against='YRP Work Order' and grn.against_id in %(work_orders)s and grn.docstatus=1
				and grn.is_return=0 and grn.includes_packing=1 and grn.from_finishing=1
				and grn.packing_calculation_version>=%(version)s""",
			{"work_orders": work_orders, "version": LEGACY_BATCH_TRACKING_VERSION},
		)
		result = defaultdict(float)
		for work_order, lot, boxes, ratio in rows:
			per_box = sum(flt(value) for value in (update_if_string_instance(ratio) or {}).values())
			result[(work_order, lot)] += flt(boxes) * per_box
		return result
