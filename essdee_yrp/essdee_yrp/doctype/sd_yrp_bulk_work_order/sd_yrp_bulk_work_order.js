const BULK_LOT_DOCTYPE = "SD YRP Bulk Work Order Lot";
const PROCESS_COST_API = "essdee_yrp.merch.process_cost_workspace";
const LOT_OPTIONAL_FIELD = "sd_yrp_lot_not_mandatory_for_process_cost";

frappe.ui.form.on("SD YRP Bulk Work Order", {
	setup(frm) {
		frm.set_query("supplier_address", () => party_address_query(frm, "supplier"));
		frm.set_query("source_address", () => party_address_query(frm, "source_location"));
		frm.set_query("source_warehouse", () => ({
			filters: { supplier: frm.doc.source_location || "", disabled: 0 },
		}));
	},
	refresh(frm) {
		add_print_buttons(frm);
		load_process_cost_actions(frm);
	},
	supplier(frm) {
		frm.set_value("supplier_address", "");
		(frm.doc.lots || []).forEach(clear_calculation);
		frm.refresh_field("lots");
	},
	process_name(frm) {
		rebuild_lot_rows(frm);
	},
	source_location(frm) {
		frm.set_value("source_warehouse", "");
		frm.set_value("source_address", "");
	},
	planned_end_date(frm) {
		if (!frm.doc.expected_delivery_date) frm.set_value("expected_delivery_date", frm.doc.planned_end_date);
	},
});

frappe.ui.form.on(BULK_LOT_DOCTYPE, {
	lot(frm, cdt, cdn) {
		apply_lot_selection(frm, locals[cdt][cdn]);
	},
	calculate(frm, cdt, cdn) {
		open_bulk_calculate(frm, locals[cdt][cdn]);
	},
	create_process_cost(frm, cdt, cdn) {
		open_process_cost_dialog(frm, locals[cdt][cdn]);
	},
	approve_process_cost(frm, cdt, cdn) {
		open_process_cost_actions(frm, locals[cdt][cdn]);
	},
	view_details(frm, cdt, cdn) {
		open_lot_details(frm, locals[cdt][cdn]);
	},
});

function party_address_query(frm, party_field) {
	return {
		query: "frappe.contacts.doctype.address.address.address_query",
		filters: { link_doctype: "Supplier", link_name: frm.doc[party_field] || "" },
	};
}

function clear_calculation(row) {
	Object.assign(row, { calc_input: null, calc_summary: "", planned_quantity: 0 });
}

async function apply_lot_selection(frm, row) {
	clear_calculation(row);
	Object.assign(row, { item: "", production_detail: "" });
	frm.refresh_field("lots");
	if (!row.lot || !frm.doc.process_name) return;
	const context = await essdee_yrp.work_order_calculate.call_message({
		method: "essdee_yrp.api.work_order.get_work_order_selection_context",
		args: { lot: row.lot, process_name: frm.doc.process_name },
	});
	const taken = new Set(
		(frm.doc.lots || []).filter((other) => other.name !== row.name).map((other) => `${other.lot}|${other.production_detail}`),
	);
	const options = ((context || {}).options || []).filter((option) => !taken.has(`${row.lot}|${option.production_detail}`));
	if (!options.length) {
		frappe.show_alert({ message: __("Lot {0} has no new Item for Process {1}.", [row.lot, frm.doc.process_name]), indicator: "orange" });
		return;
	}
	Object.assign(row, { item: options[0].item, production_detail: options[0].production_detail });
	options.slice(1).forEach((option) => {
		frm.add_child("lots", { lot: row.lot, item: option.item, production_detail: option.production_detail });
	});
	if (options.length > 1) {
		frappe.show_alert({ message: __("Added a row for each of the {0} Lot fabrics. Remove the ones you do not need.", [options.length]), indicator: "blue" });
	}
	frm.refresh_field("lots");
	frm.dirty();
}

async function rebuild_lot_rows(frm) {
	const lots = [...new Set((frm.doc.lots || []).map((row) => row.lot).filter(Boolean))];
	frm.clear_table("lots");
	for (const lot of lots) {
		await apply_lot_selection(frm, frm.add_child("lots", { lot }));
	}
	frm.refresh_field("lots");
}

function get_bulk_calculate_context(frm, row, source_process = null) {
	return essdee_yrp.work_order_calculate.call_message({
		method: "essdee_yrp.bulk_work_order.get_calculate_context",
		args: {
			lot: row.lot,
			process_name: frm.doc.process_name,
			item: row.item,
			production_detail: row.production_detail,
			supplier: frm.doc.supplier,
			wo_date: frm.doc.wo_date,
			source_process,
		},
		freeze: true,
		freeze_message: __("Loading Lot items..."),
	});
}

function bulk_calculate_adapter(frm, row) {
	return {
		title: frm.doc.process_name,
		load_context(source_process = null) {
			return get_bulk_calculate_context(frm, row, source_process).then((result) => result && result.context);
		},
		submit(payload) {
			frappe.model.set_value(row.doctype, row.name, "calc_input", JSON.stringify(payload));
			return frm.save();
		},
	};
}

function open_bulk_calculate(frm, row) {
	if (frm.doc.docstatus !== 0) return;
	if (!frm.doc.supplier || !frm.doc.process_name || !row.lot) {
		frappe.msgprint(__("Select the Supplier, Process and Lot first."));
		return;
	}
	get_bulk_calculate_context(frm, row).then((result) => {
		if (!result) return;
		const adapter = bulk_calculate_adapter(frm, row);
		const dialogs = essdee_yrp.work_order_calculate;
		if (result.kind === "Fabric") {
			dialogs.show_fabric_calculate(adapter, result.context);
		} else {
			dialogs.show_garment_calculate(adapter, result.context);
		}
	});
}

function open_process_cost_dialog(frm, row) {
	if (frm.doc.docstatus !== 0) return;
	if (!row.item || !frm.doc.supplier || !frm.doc.process_name) {
		frappe.msgprint(__("Select the Supplier, Process and Lot first."));
		return;
	}
	if (row.process_cost_status && row.process_cost_status !== "Missing") {
		frappe.msgprint(__("Process Cost {0} is already {1}.", [row.process_cost, row.process_cost_status]));
		return;
	}
	const scope = { lot: row.lot, process_name: frm.doc.process_name, item: row.item, supplier: frm.doc.supplier };
	const attribute_names = {};
	const dialog = new frappe.ui.Dialog({
		title: __("Create Process Cost"),
		size: "large",
		fields: process_cost_fields(frm, scope, () => load_attribute_values(dialog, scope, attribute_names), () => change_process_cost_lot(dialog, scope)),
		primary_action_label: __("Save"),
		primary_action: () => save_process_cost(frm, dialog, scope, attribute_names, false),
		secondary_action_label: __("Save and Send for Approval"),
		secondary_action: () => save_process_cost(frm, dialog, scope, attribute_names, true),
	});
	dialog.show();
	load_attribute_options(dialog, scope);
	frappe.db.get_value("YRP Process", scope.process_name, LOT_OPTIONAL_FIELD).then(({ message }) => {
		if ((message || {})[LOT_OPTIONAL_FIELD]) dialog.set_df_property("lot", "read_only", 0);
	});
}

function load_attribute_options(dialog, scope) {
	essdee_yrp.work_order_calculate.call_message({
		method: `${PROCESS_COST_API}.search_process_cost_attributes`,
		args: { ...scope, text: "" },
	}).then((result) => {
		dialog.set_df_property("attribute", "options", ["", ...((result || {}).options || []).map((option) => option.name)]);
	});
}

// The Process allows a lot-less cost: Lot stays prefilled but may be cleared.
function change_process_cost_lot(dialog, scope) {
	const lot = dialog.get_value("lot") || null;
	if (lot === scope.lot) return;
	scope.lot = lot;
	dialog.set_value("attribute", "");
	load_attribute_options(dialog, scope);
}

function process_cost_fields(frm, scope, on_attribute_change, on_lot_change) {
	const read_only = (fieldname, label, options) => ({
		fieldtype: "Link", fieldname, label, options, default: scope[fieldname], read_only: 1,
	});
	return [
		{ ...read_only("lot", __("Lot"), "SD YRP Lot"), onchange: on_lot_change },
		read_only("process_name", __("Process"), "YRP Process"),
		{ fieldtype: "Column Break" },
		read_only("item", __("Item"), "Item"),
		read_only("supplier", __("Supplier"), "Supplier"),
		{ fieldtype: "Section Break" },
		{ fieldtype: "Date", fieldname: "from_date", label: __("From Date"), reqd: 1, default: frm.doc.wo_date },
		{ fieldtype: "Date", fieldname: "to_date", label: __("To Date") },
		{ fieldtype: "Column Break" },
		{
			fieldtype: "Link", fieldname: "tax_slab", label: __("Tax Slab"), options: "YRP Tax Slab", reqd: 1,
			get_query: () => ({ filters: { enabled: 1 } }),
		},
		{ fieldtype: "Select", fieldname: "attribute", label: __("Attribute"), options: [""], onchange: on_attribute_change },
		{ fieldtype: "Section Break", label: __("Prices") },
		{
			fieldtype: "Table",
			fieldname: "prices",
			label: __("Prices"),
			in_place_edit: true,
			data: [{ min_order_qty: 0 }],
			fields: [
				{ fieldtype: "Select", fieldname: "attribute_value", label: __("Attribute Value"), options: [""], in_list_view: 1 },
				{ fieldtype: "Float", fieldname: "min_order_qty", label: __("Min Qty"), in_list_view: 1 },
				{ fieldtype: "Currency", fieldname: "price", label: __("Price"), in_list_view: 1, reqd: 1 },
			],
		},
	];
}

function load_attribute_values(dialog, scope, attribute_names) {
	const attribute = dialog.get_value("attribute");
	const table = dialog.fields_dict.prices;
	const set_rows = (values) => {
		Object.keys(attribute_names).forEach((label) => delete attribute_names[label]);
		values.forEach((value) => { attribute_names[value.label] = value.name; });
		table.grid.update_docfield_property("attribute_value", "options", ["", ...values.map((value) => value.label)]);
		table.df.data = values.length
			? values.map((value) => ({ attribute_value: value.label, min_order_qty: 0 }))
			: [{ min_order_qty: 0 }];
		table.grid.refresh();
	};
	if (!attribute) {
		set_rows([]);
		return;
	}
	essdee_yrp.work_order_calculate.call_message({
		method: `${PROCESS_COST_API}.get_process_cost_grid`,
		args: { ...scope, attribute },
	}).then((result) => set_rows((result || {}).attribute_values || []));
}

function save_process_cost(frm, dialog, scope, attribute_names, send_for_approval) {
	const values = dialog.get_values();
	if (!values) return;
	const { call_message } = essdee_yrp.work_order_calculate;
	const process_cost_values = (dialog.fields_dict.prices.df.data || []).map((row) => ({
		attribute_value: attribute_names[row.attribute_value] || null,
		min_order_qty: flt(row.min_order_qty),
		price: flt(row.price),
	}));
	call_message({
		method: `${PROCESS_COST_API}.save_process_cost`,
		args: {
			values: {
				...scope,
				from_date: values.from_date,
				to_date: values.to_date || null,
				tax_slab: values.tax_slab,
				attribute: values.attribute || null,
				is_rework: 0,
				process_cost_values,
			},
		},
		freeze: true,
	}).then((workspace) => (send_for_approval ? send_process_cost_for_approval(workspace) : workspace))
		.then((workspace) => {
			dialog.hide();
			frappe.show_alert({
				message: __("Process Cost {0} is {1}.", [workspace.record.name, workspace.record.workflow_state]),
				indicator: "green",
			});
			frm.dirty();
			frm.save();
		});
}

function send_process_cost_for_approval(workspace) {
	const action = (workspace.actions || []).find((row) => row.next_state === "Approval Pending" && row.allowed);
	if (!action) {
		frappe.msgprint(__("Process Cost {0} was saved as a Draft. You cannot send it for approval.", [workspace.record.name]));
		return workspace;
	}
	return essdee_yrp.work_order_calculate.call_message({
		method: `${PROCESS_COST_API}.execute_process_cost_command`,
		args: { name: workspace.record.name, action: action.action, expected_modified: workspace.record.modified },
		freeze: true,
	});
}

function add_print_buttons(frm) {
	if (frm.is_new()) return;
	const open_print = (format) => {
		const params = new URLSearchParams({ doctype: frm.doctype, name: frm.doc.name, format, no_letterhead: 1 });
		window.open(`/printview?${params}`, "_blank");
	};
	frm.add_custom_button(__("Print Deliverables"), () => open_print("Essdee Bulk WO Deliverables"), __("Print"));
	frm.add_custom_button(__("Print Receivables"), () => open_print("Essdee Bulk WO Receivables"), __("Print"));
	if (frm.doc.docstatus === 1) {
		frm.add_custom_button(__("Print Delivery Challans"), () => open_print("Essdee Bulk WO Delivery Challans"), __("Print"));
	}
}

function load_process_cost_actions(frm) {
	const pending = (frm.doc.lots || []).filter((row) => row.process_cost_status === "Pending" && row.process_cost);
	if (frm.doc.docstatus !== 0 || !pending.length) return;
	essdee_yrp.work_order_calculate.call_message({
		method: "essdee_yrp.bulk_work_order.process_cost.get_process_cost_actions",
		args: { process_costs: [...new Set(pending.map((row) => row.process_cost))] },
	}).then((actions) => {
		pending.forEach((row) => { row.__process_cost_actions = (actions || {})[row.process_cost] || []; });
		frm.refresh_field("lots");
	});
}

function open_process_cost_actions(frm, row) {
	const actions = row.__process_cost_actions || [];
	if (!actions.length) {
		frappe.msgprint(__("You cannot send or approve Process Cost {0}.", [row.process_cost]));
		return;
	}
	const dialog = new frappe.ui.Dialog({
		title: __("Process Cost {0}", [row.process_cost]),
		fields: [{
			fieldtype: "HTML",
			options: `<p>${__("Lot {0} · {1} · {2}", [row.lot, frm.doc.process_name, frm.doc.supplier].map(frappe.utils.escape_html))}</p>
				<p><a href="/app/yrp-process-cost/${encodeURIComponent(row.process_cost)}" target="_blank">${__("Open Process Cost")}</a></p>`,
		}],
	});
	const [primary, secondary] = [...actions].reverse();
	dialog.set_primary_action(primary.label, () => run_process_cost_actions(frm, dialog, row, primary.actions));
	if (secondary) {
		dialog.set_secondary_action_label(secondary.label);
		dialog.set_secondary_action(() => run_process_cost_actions(frm, dialog, row, secondary.actions));
	}
	dialog.show();
}

async function run_process_cost_actions(frm, dialog, row, steps) {
	const { call_message } = essdee_yrp.work_order_calculate;
	let modified = (await frappe.db.get_value("YRP Process Cost", row.process_cost, "modified")).message.modified;
	for (const action of steps) {
		const workspace = await call_message({
			method: `${PROCESS_COST_API}.execute_process_cost_command`,
			args: { name: row.process_cost, action, expected_modified: modified },
			freeze: true,
		});
		modified = workspace.record.modified;
	}
	dialog.hide();
	frm.dirty();
	frm.save();
}

function open_lot_details(frm, row) {
	if (frm.is_dirty() || frm.is_new()) {
		frappe.msgprint(__("Save the Bulk Work Order first."));
		return;
	}
	essdee_yrp.work_order_calculate.call_message({
		method: "essdee_yrp.bulk_work_order.preview.preview_lot",
		args: { bulk_name: frm.doc.name, row_name: row.name },
		freeze: true,
		freeze_message: __("Calculating Deliverables and Receivables..."),
	}).then((details) => details && show_lot_details(frm, row, details));
}

function lot_print_url(frm, row, kind) {
	const titles = { deliverables: "Deliverables", receivables: "Receivables" };
	if (row.work_order) {
		const params = new URLSearchParams({ doctype: "YRP Work Order", name: row.work_order, trigger_print: 1, format: `Essdee Work Order ${titles[kind]}`, no_letterhead: 0 });
		return `/printview?${params}`;
	}
	const params = new URLSearchParams({ doctype: frm.doctype, name: frm.doc.name, format: `Essdee Bulk WO ${titles[kind]}`, no_letterhead: 1, row: row.name });
	return `/printview?${params}`;
}

function show_lot_details(frm, row, details) {
	const link = details.work_order
		? `<a href="/app/yrp-work-order/${encodeURIComponent(details.work_order)}" target="_blank">${frappe.utils.escape_html(details.work_order)}</a>`
		: __("Preview: the Work Order is created on submit.");
	const dialog = new frappe.ui.Dialog({
		title: __("Lot {0} · Work Order Details", [row.lot]),
		size: "extra-large",
		fields: [
			{ fieldtype: "HTML", fieldname: "work_order", options: `<p>${link}</p>` },
			{ fieldtype: "HTML", fieldname: "deliverables" },
			{ fieldtype: "HTML", fieldname: "receivables" },
		],
	});
	dialog.add_custom_action(__("Print Deliverables"), () => window.open(lot_print_url(frm, row, "deliverables"), "_blank"));
	dialog.add_custom_action(__("Print Receivables"), () => window.open(lot_print_url(frm, row, "receivables"), "_blank"));
	dialog.show();
	[
		["deliverables", __("Deliverables"), "work_order_deliverables", details.deliverable_details],
		["receivables", __("Receivables"), "work_order_receivables", details.receivable_details],
	].forEach(([fieldname, title, editorType, data]) => {
		const editor = new frappe.yrp.work_order.ItemEditor(dialog.fields_dict[fieldname].wrapper, {
			title,
			editorType,
			showDimensions: false,
			allowCreate: false,
			allowEdit: false,
			allowRemove: false,
			aggregateDisplay: true,
			aggregateRouteFields: [
				"fabric_reference_variant",
				"fabric_reference_allocations",
				"additional_parameters",
				"source_grn",
				"source_grn_item",
			],
		});
		editor.load_data(data || []);
		editor.update_status();
	});
}
