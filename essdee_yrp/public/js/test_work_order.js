const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadScript(filename) {
	const context = {
		console,
		__: (value) => value,
		flt: (value) => Number(value || 0),
		essdee_yrp: {},
		frappe: { ui: { form: { on() {} } }, provide() {} },
	};
	context.essdee_yrp.work_order_calculate = {};
	const sourcePath = path.join(__dirname, filename);
	vm.runInNewContext(fs.readFileSync(sourcePath, "utf8"), context, { filename: sourcePath });
	return context;
}

const form = loadScript("work_order.js");
const dialogs = loadScript("work_order_calculate_dialogs.js");
const entry = {
	cloth_qty: 30,
	manual_inputs: [
		{ fieldname: "input_a", qty_per_output: 0.58 },
		{ fieldname: "input_b", qty_per_output: 0.42 },
	],
};

assert.deepEqual(
	[...dialogs.knitting_input_updates(entry, 30)],
	[],
	"setting the prefilled cloth quantity keeps saved or edited yarn inputs",
);
assert.deepEqual(
	JSON.parse(JSON.stringify(dialogs.knitting_input_updates(entry, 20))),
	[["input_a", 11.6], ["input_b", 8.4]],
	"a cloth quantity change splits yarn inputs by the yarn ratio",
);
assert.deepEqual([...dialogs.knitting_input_updates(entry, 20)], [], "an unchanged quantity does not recalculate");
assert.deepEqual(
	JSON.parse(JSON.stringify(dialogs.knitting_input_updates(entry, 10 / 3))),
	[["input_a", 1.933], ["input_b", 1.4]],
	"yarn inputs round to three decimals",
);
assert.deepEqual(
	JSON.parse(JSON.stringify(dialogs.knitting_input_updates(entry, 0))),
	[["input_a", 0], ["input_b", 0]],
	"clearing the cloth quantity clears its yarn inputs",
);

function dateForm(doc, previous) {
	const values = [];
	const frm = { doc, _previous_planned_end_date: previous, set_value: (field, value) => { values.push([field, value]); doc[field] = value; } };
	return { frm, values };
}
const blank = dateForm({ planned_end_date: "2026-11-10", expected_delivery_date: "" }, "");
form.sync_expected_delivery_date(blank.frm);
assert.deepEqual(blank.values, [["expected_delivery_date", "2026-11-10"]], "an empty expected delivery date copies the end date");
const following = dateForm({ planned_end_date: "2026-11-12", expected_delivery_date: "2026-11-10" }, "2026-11-10");
form.sync_expected_delivery_date(following.frm);
assert.equal(following.frm.doc.expected_delivery_date, "2026-11-12", "a copied expected delivery date follows the end date");
const overridden = dateForm({ planned_end_date: "2026-11-12", expected_delivery_date: "2026-11-20" }, "2026-11-10");
form.sync_expected_delivery_date(overridden.frm);
assert.deepEqual(overridden.values, [], "a manual expected delivery date is kept");
assert.equal(overridden.frm._previous_planned_end_date, "2026-11-12");

const adapter = { title: "Knitting" };
const rendered = [];
dialogs.essdee_yrp.is_knitting_contract = () => true;
dialogs.essdee_yrp.render_knitting_contract_dialog = (...args) => rendered.push(args);
dialogs.show_fabric_calculate(adapter, { rows: [{ manual_io: true }] });
assert.equal(rendered.length, 1, "a knitting contract opens the contract dialog");
assert.equal(rendered[0][0], adapter, "the contract dialog receives the caller's adapter");

const messages = [];
dialogs.frappe.msgprint = (message) => messages.push(message);
dialogs.show_fabric_calculate(adapter, { rows: [], is_fabric_process: false });
assert.deepEqual(messages, ["{0} is not a fabric process for this Lot's fabrics."], "an empty non-fabric context explains itself");
dialogs.show_garment_calculate(adapter, { rows: [] });
assert.equal(messages[1], "The Lot has no items available for this process.", "an empty garment context explains itself");

async function deliveryLocationCase(doc, location) {
	const values = [];
	form.frappe.xcall = async (_method, args) => (args.process_name === "Stitching" ? { delivery_location: location, delivery_location_name: "Unit" } : null);
	const frm = { doc: { docstatus: 0, ...doc }, set_value: async (field, value) => { values.push([field, value]); } };
	await form.apply_process_delivery_location(frm);
	return values;
}

(async () => {
	assert.deepEqual(await deliveryLocationCase({ process_name: "Stitching" }, "S-0171"), [["delivery_location", "S-0171"]], "the finishing inward process prefills its delivery location");
	assert.deepEqual(await deliveryLocationCase({ process_name: "Cutting" }, "S-0171"), [], "other processes keep the delivery location empty");
	assert.deepEqual(await deliveryLocationCase({ process_name: "Stitching", delivery_location: "S-0170" }, "S-0171"), [], "a chosen delivery location is kept");
	assert.deepEqual(await deliveryLocationCase({ process_name: "Stitching", docstatus: 1 }, "S-0171"), [], "submitted Work Orders are not changed");
	console.log("work order dialog tests passed");
})();
