frappe.ui.form.on("Item", {
	setup(frm) {
		frm.set_query("yarn_item", "yarn_ratio_details", () => ({
			filters: {
				disabled: 0,
				is_cloth_item: 0,
			},
		}));
	},

	onload(frm) {
		frm._initial_size_range = frm.doc.custom_size_range || "";
	},

	refresh(frm) {
		update_yarn_ratio_total(frm);
		if (!frm.is_dirty()) {
			frm._initial_size_range = frm.doc.custom_size_range || "";
		}
	},

	after_save(frm) {
		frm._initial_size_range = frm.doc.custom_size_range || "";
	},

	async before_save(frm) {
		if (
			!frappe.validated ||
			frm.is_new() ||
			!frm.doc.has_variants ||
			frm.doc.variant_of ||
			!frm.doc.custom_size_range ||
			frm.doc.custom_size_range === (frm._initial_size_range || "")
		) {
			return;
		}
		let variants = [];
		try {
			variants =
				(await frappe.xcall(
					"essdee_yrp.product_sales.get_variants_to_disable_for_size_range",
					{
						item_name: frm.doc.name,
						size_range: frm.doc.custom_size_range,
					}
				)) || [];
		} catch {
			frappe.validated = false;
			frappe.msgprint(__("Could not verify affected variants. Please try saving again."));
			return;
		}
		if (!variants.length) {
			return;
		}
		const sizes = [...new Set(variants.map((v) => v.size))];
		const preview = variants
			.slice(0, 10)
			.map((v) => `<li>${frappe.utils.escape_html(v.item)} (${frappe.utils.escape_html(v.size)})</li>`)
			.join("");
		const extra =
			variants.length > 10
				? `<p class="text-muted">${__("...and {0} more variant(s).", [variants.length - 10])}</p>`
				: "";
		const message =
			`<p>${__(
				"Changing Size Range to <b>{0}</b> will disable <b>{1}</b> variant(s) outside the new range ({2}):",
				[
					frappe.utils.escape_html(frm.doc.custom_size_range),
					variants.length,
					frappe.utils.escape_html(sizes.join(", ")),
				]
			)}</p>` +
			`<ul style="margin-top: 8px; padding-left: 18px;">${preview}</ul>` +
			extra +
			`<p style="margin-top: 8px;">${__("Do you want to proceed and disable these variants?")}</p>`;

		const confirmed = await new Promise((resolve) => {
			let settled = false;
			const finish = (value) => {
				if (settled) return;
				settled = true;
				resolve(value);
			};
			const dialog = frappe.confirm(
				message,
				() => finish(true),
				() => finish(false)
			);
			dialog.onhide = () => finish(false);
		});
		if (!confirmed) {
			frappe.validated = false;
		}
	},

	validate(frm) {
		if (!frm.doc.is_cloth_item) {
			return;
		}
		const rows = frm.doc.yarn_ratio_details || [];
		if (!rows.length && frm.doc.is_purchase_item) {
			return;
		}
		const total = rows.reduce((sum, row) => sum + Number(row.ratio || 0), 0);
		if (!rows.length) {
			frappe.throw(__("Add at least one Yarn Ratio row for a Cloth Item."));
		}
		if (Math.abs(total - 100) > 0.001) {
			frappe.throw(
				__("Yarn Ratio total must be exactly 100%. Current total is {0}%.", [
					format_yarn_ratio(total),
				])
			);
		}
	},
});

frappe.ui.form.on("SD YRP Item Yarn Ratio", {
	yarn_ratio_details_add(frm) {
		update_yarn_ratio_total(frm);
	},
	yarn_ratio_details_remove(frm) {
		update_yarn_ratio_total(frm);
	},
	ratio(frm) {
		update_yarn_ratio_total(frm);
	},
});

function format_yarn_ratio(value) {
	return Number(value || 0).toLocaleString(
		undefined,
		{ minimumFractionDigits: 0, maximumFractionDigits: 3 }
	);
}

function update_yarn_ratio_total(frm) {
	if (!frm.fields_dict.yarn_ratio_details) {
		return;
	}
	const rows = frm.doc.yarn_ratio_details || [];
	const total = rows.reduce((sum, row) => sum + Number(row.ratio || 0), 0);
	frm.set_df_property(
		"yarn_ratio_details",
		"description",
		__("Yarn composition for this cloth item. Current total: {0}% — required total: 100%.", [
			format_yarn_ratio(total),
		])
	);
}
