const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const WAREHOUSES = { "S-ONE": ["WH-ONE"], "S-TWO": ["WH-TWO"], "S-MANY": ["WH-A", "WH-B"] };
const OWNERS = { "WH-ONE": "S-ONE", "WH-TWO": "S-TWO", "WH-A": "S-MANY", "WH-B": "S-MANY" };

function load() {
	const handlers = {};
	const context = {
		__: (value) => value,
		essdee_yrp: {},
		frappe: {
			provide() {},
			ui: { form: { on(doctype, registered) { handlers[doctype] = registered; } } },
			async call({ method, args }) {
				assert.equal(method, "essdee_yrp.api.supplier_warehouse.get_single_location_options");
				if (args.warehouse) return { message: { supplier: OWNERS[args.warehouse] } };
				const warehouses = WAREHOUSES[args.supplier] || [];
				return { message: { warehouse: warehouses.length === 1 ? warehouses[0] : null } };
			},
		},
	};
	context.window = context;
	vm.createContext(context);
	for (const file of ["supplier_warehouse.js", "goods_received_note.js", "delivery_challan.js"]) {
		vm.runInContext(fs.readFileSync(`${__dirname}/${file}`, "utf8"), context, { filename: file });
	}
	return handlers;
}

function makeForm(doc) {
	const frm = { doc: { docstatus: 0, ...doc }, async set_value(fieldname, value) { frm.doc[fieldname] = value; } };
	return frm;
}

(async () => {
	const handlers = load();
	const grn = handlers["YRP Goods Received Note"];
	const dc = handlers["YRP Delivery Challan"];

	const frm = makeForm({ delivery_location: "S-TWO", to_warehouse: "WH-ONE" });
	await grn.delivery_location(frm);
	assert.equal(frm.doc.to_warehouse, "WH-TWO", "GRN To Warehouse follows the new Delivery Location");
	frm.doc.delivery_location = "S-MANY";
	await grn.delivery_location(frm);
	assert.equal(frm.doc.to_warehouse, "", "several Warehouses clear the previous location's Warehouse");
	frm.doc.to_warehouse = "WH-B";
	await grn.delivery_location(frm);
	assert.equal(frm.doc.to_warehouse, "WH-B", "a Warehouse of the location itself is kept");
	frm.doc.delivery_location = "";
	await grn.delivery_location(frm);
	assert.equal(frm.doc.to_warehouse, "", "clearing the location clears its Warehouse");

	const supplier = makeForm({ supplier: "S-ONE", from_warehouse: "" });
	await grn.supplier(supplier);
	assert.equal(supplier.doc.from_warehouse, "WH-ONE", "GRN From Warehouse follows the Supplier");

	const challan = makeForm({ from_location: "S-TWO", from_warehouse: "WH-ONE", supplier: "S-ONE", to_warehouse: "WH-TWO" });
	await dc.from_location(challan);
	await dc.supplier(challan);
	assert.equal(challan.doc.from_warehouse, "WH-TWO", "DC From Warehouse follows the From Location");
	assert.equal(challan.doc.to_warehouse, "WH-ONE", "DC To Warehouse follows the Supplier");

	const submitted = makeForm({ docstatus: 1, delivery_location: "S-TWO", to_warehouse: "WH-ONE" });
	await grn.delivery_location(submitted);
	assert.equal(submitted.doc.to_warehouse, "WH-ONE", "submitted documents are untouched");

	console.log("location warehouse follow: OK");
})().catch((error) => {
	console.error(error);
	process.exit(1);
});
