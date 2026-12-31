// Copyright (c) 2026, Essdee and contributors
// For license information, please see license.txt

frappe.query_reports["Itemwise Pending"] = {
	filters: [
		{ fieldname: "sales_partner", label: __("Sales Partner"), fieldtype: "Link", options: "Sales Partner" },
		{ fieldname: "customer", label: __("Customer"), fieldtype: "Link", options: "Customer" },
		{ fieldname: "order_type", label: __("Order Type"), fieldtype: "Select", options: "\nPrimary\nSecondary" },
		{
			fieldname: "warehouse",
			label: __("Warehouses"),
			fieldtype: "MultiSelectList",
			get_data: (text) => frappe.db.get_link_options("Warehouse", text, { is_group: 0 }),
		},
		{
			fieldname: "item_columns",
			label: __("Item Columns"),
			fieldtype: "MultiSelectList",
			get_data: (text) => frappe.db.get_link_options("YRP Item Category", text, { node_type: "Category" }),
		},
	],
	formatter(value, row, column, data, default_formatter) {
		value = default_formatter(value, row, column, data);
		if (column.fieldname !== "item_name" || !data?.is_deprecated) return value;
		return `<span style="color: var(--red-600); text-decoration: line-through;">${value}</span>`;
	},
};
