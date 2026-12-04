frappe.ui.form.on("SD YRP Fabric Bill", {
	refresh(frm) {
		if (frm.is_new() || frm.doc.status !== "Unclosed") return;
		frm.add_custom_button(__("Link Work Order"), () => {
			frappe.prompt(
				{
					fieldname: "work_order",
					fieldtype: "Link",
					options: "YRP Work Order",
					label: __("Work Order"),
					reqd: 1,
					get_query: () => ({
						query: "essdee_yrp.fabric_bill.api.search_work_orders",
						filters: { fabric_bill: frm.doc.name },
					}),
				},
				({ work_order }) =>
					frappe
						.call("essdee_yrp.fabric_bill.api.link_work_order", { fabric_bill: frm.doc.name, work_order })
						.then(() => frm.reload_doc()),
				__("Link Work Order")
			);
		});
	},
});
