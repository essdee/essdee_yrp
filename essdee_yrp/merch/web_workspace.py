import frappe
from frappe import _

from essdee_yrp.cutting.reports import get_report_permissions as get_cutting_report_permissions
from essdee_yrp.merch.ipd_workspace import DOCTYPE
from essdee_yrp.merch.reports import can_view_work_in_progress
from essdee_yrp.planning.reports import inhouse_quantity, inward_quantity, size_wise_stock, work_in_progress
from essdee_yrp.planning.reports.desk_adapters import can_run_desk_report
from essdee_yrp.web_common import permission_flags, report_access_scope

SECTIONS = {
	"lots": ("Lot", "SD YRP Lot"),
	"item_production_details": ("Item Production Detail", DOCTYPE),
	"production_orders": ("Production Order", "YRP Production Order"),
	"work_orders": ("Work Order", "YRP Work Order"),
	"bulk_work_orders": ("Bulk Work Order", "SD YRP Bulk Work Order"),
	"fabric_bills": ("Fabric Bills", "SD YRP Fabric Bill"),
	"delivery_challans": ("Delivery Challans", "YRP Delivery Challan"),
	"goods_received_notes": ("Goods Received Notes", "YRP Goods Received Note"),
	"cutting_plans": ("Cutting Plan", "SD YRP Cutting Plan"),
	"process_costs": ("Process Cost", "YRP Process Cost"),
	"po_material_requests": ("PO Material Request", "SD YRP PO Material Request"),
	"bill_tracking": ("Vendor Bill Tracking", "YRP Bill Tracking"),
	"purchase_invoices": ("Purchase Invoice", "YRP Purchase Invoice"),
	"suppliers": ("Supplier", "Supplier"),
	"laysheet_grammage_approvals": ("LaySheet Grammage Approval", "SD YRP Cutting LaySheet"),
}

# /web shows Fabric Bills read-only; the Fabric User creates them in /partner.
READ_ONLY = {"fabric_bills": {"can_create": False}}

REPORTS = {
	"work_in_progress": ("Work In Progress", can_view_work_in_progress),
	"inward_quantity": ("Inward Quantity", inward_quantity.can_view),
	"inhouse_quantity": ("In-house Quantity", inhouse_quantity.can_view),
	"work_order": ("Work Order", lambda: can_run_desk_report("SD YRP Work Order Report")),
	"planning_work_in_progress": ("Work In Progress", work_in_progress.can_view),
	"size_wise_stock": ("Size-wise Stock", size_wise_stock.can_view),
	"multi_ccr": ("Multi CCR", lambda: get_cutting_report_permissions()["multi-ccr"]),
	"ppo_report": ("PPO Report", lambda: frappe.has_permission("YRP Production Order", ptype="report")),
}


@frappe.whitelist()
@report_access_scope()
def get_capabilities() -> dict:
	reports = {key: {"label": _(label), "can_read": bool(access())} for key, (label, access) in REPORTS.items()}
	from essdee_yrp.desk_web_reports import department_report_capabilities

	reports.update(department_report_capabilities("merch", any(report["can_read"] for report in reports.values())))

	return {
		"sections": {
			key: {"label": _(label), **permission_flags(doctype, ("read", "create")), **READ_ONLY.get(key, {})}
			for key, (label, doctype) in SECTIONS.items()
		} | {"reports": {"label": _("Reports"), "can_read": any(report["can_read"] for report in reports.values()), "can_create": False}},
		"reports": reports,
	}
