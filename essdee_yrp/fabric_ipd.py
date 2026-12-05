# Copyright (c) 2026, anas@essdee.fit and contributors
# For license information, please see license.txt
import frappe
from frappe.utils import flt
from yrp.attribute_links import value as _attribute_value

from essdee_yrp.essdee_yrp.doctype.sd_yrp_ipd_settings.sd_yrp_ipd_settings import (
	get_colour_attribute,
	get_dia_attribute,
)
from essdee_yrp.ipd_validations import is_cloth_ipd

# (ipd process-link fieldname, kind)
FABRIC_PROCESS_FIELDS = (
	("knitting_process", "knitting"),
	("dyeing_process", "dyeing"),
	("compacting_process", "compacting"),
)


# The transformation SHAPE each fabric tab expects from its Process master
# (2026-06-25 design: the Process owns the reusable shape, the IPD supplies
# the values). conversion -> Process.is_item_conversion; swap -> the attribute
# in Process.value_change_attributes.
def get_fabric_kind_shapes():
	return {
		"knitting": {"is_item_conversion": 1},
		"dyeing": {"swap_attribute": get_colour_attribute()},
		"compacting": {"swap_attribute": get_dia_attribute()},
	}


def get_fabric_process_kind(ipd_doc, process_name):
	"""Which fabric process (knitting/dyeing/compacting) `process_name` is on this IPD, or None."""
	if not process_name:
		return None
	for fieldname, kind in FABRIC_PROCESS_FIELDS:
		if ipd_doc.get(fieldname) == process_name:
			return kind
	return None


def get_process_shape(process_name):
	"""The transformation shape the Process MASTER declares:
	("conversion", None) | ("swap", <attribute>) | ("multi_swap", [attrs]) |
	(None, None) when nothing is maintained (identity, or metadata unfilled).
	multi_swap = one process changing SEVERAL attributes at once (Dye-Compact:
	colour AND dia change in the same trip)."""
	if not process_name:
		return (None, None)
	doc = frappe.get_cached_doc("YRP Process", process_name)
	if doc.get("is_item_conversion"):
		return ("conversion", None)
	swaps = [r.attribute for r in doc.get("value_change_attributes") or []]
	if len(swaps) > 1:
		return ("multi_swap", swaps)
	if swaps:
		return ("swap", swaps[0])
	return (None, None)


@frappe.whitelist()
def get_process_transform(process):
	"""Client helper for the generic Fabric Processes entry table: read the
	transformation SHAPE the Process MASTER declares and return a display-ready
	payload the IPD form uses to show "what changes" per process row.

	The shape is the single source of truth (get_process_shape) — one of:
	item conversion (item A -> B), attribute swap (a value flips, possibly
	several at once), or identity (nothing maintained). Mirrors the 3-shape
	model in conventions (2026-07-07)."""
	doc = frappe.get_cached_doc("YRP Process", process)
	if not doc.get("is_cloth_process"):
		frappe.throw(frappe._("{0} is not configured as a Cloth Process.").format(process))
	shape, attribute = get_process_shape(process)
	if shape == "conversion":
		return {
			"shape": "conversion",
			"label": frappe._("Item Conversion"),
			"is_item_conversion": True,
			"change_attributes": [],
			"input_attributes": [
				row.attribute for row in doc.get("conversion_input_attributes") or [] if row.attribute
			],
			"output_attributes": [
				row.attribute for row in doc.get("conversion_output_attributes") or [] if row.attribute
			],
		}
	if shape == "swap":
		return {
			"shape": "swap",
			"label": frappe._("Attribute Swap"),
			"is_item_conversion": False,
			"change_attributes": [attribute],
			"input_attributes": [],
			"output_attributes": [],
		}
	if shape == "multi_swap":
		return {
			"shape": "multi_swap",
			"label": frappe._("Attribute Swap"),
			"is_item_conversion": False,
			"change_attributes": list(attribute or []),
			"input_attributes": [],
			"output_attributes": [],
		}
	return {
		"shape": "identity",
		"label": frappe._("Identity"),
		"is_item_conversion": False,
		"change_attributes": [],
		"input_attributes": [],
		"output_attributes": [],
	}


@frappe.whitelist()
def get_item_attributes(item):
	"""Client helper: the attribute names on an Item's own `attributes` child
	table — feeds the Fabric Processes editor's Consume dropdown (the consumed
	attribute lives on the INPUT item, which need not share the IPD item's
	attribute names)."""
	# [] for missing item AND for no-permission alike — a permission-less caller
	# must not be able to distinguish existing from non-existing Item names.
	if not item or not frappe.db.exists("Item", item):
		return []
	if not frappe.has_permission("Item", doc=item, ptype="read"):
		return []
	doc = frappe.get_cached_doc("Item", item)
	return [a.attribute for a in (doc.get("attributes") or [])]


def validate_fabric_process_shapes(doc):
	"""Non-blocking: each fabric tab's process should DECLARE the matching shape
	on its Process master — the master is the reusable template, the IPD only
	supplies values. Warns (never blocks) so unmaintained masters keep working."""
	problems = []
	kind_shapes = get_fabric_kind_shapes()
	for fieldname, kind in FABRIC_PROCESS_FIELDS:
		process_name = doc.get(fieldname)
		if not process_name:
			continue
		shape, attribute = get_process_shape(process_name)
		expected = kind_shapes[kind]
		if expected.get("is_item_conversion") and shape != "conversion":
			problems.append(
				frappe._("{0}: tick Item Conversion on the Process master (yarn → cloth).").format(
					frappe.utils.escape_html(process_name)
				)
			)
		elif expected.get("swap_attribute") and (shape, attribute) != ("swap", expected["swap_attribute"]):
			problems.append(
				frappe._("{0}: add {1} to Value Change Attributes on the Process master.").format(
					frappe.utils.escape_html(process_name), expected["swap_attribute"]
				)
			)
	if problems:
		frappe.msgprint(
			"<br>".join(problems),
			title=frappe._("Process master metadata incomplete"),
			indicator="orange",
		)


def validate_consume_mappings(doc):
	"""Consume-role shape rules over the generic fabric rows (called from
	validate_cloth_ipd — the sibling tables carry no other server-side
	role/from/to checks). Consume = INPUT-side-only stamp, the exact mirror of
	Introduce:
	  * from_value is REQUIRED — Consume always names the concrete consumed
	    value, it never wildcards;
	  * one mapping group may not both Consume and Change the SAME attribute
	    (ambiguous input-side stamp);
	  * Consume/Introduce entries need DIFFERING input/output items — the same
	    item cannot gain or lose attributes (use Change/Pin). A BLANK input_item
	    stays allowed (legacy knitting with blank yarn)."""
	for row in get_fabric_process_rows(doc):
		process = frappe.utils.escape_html(row.get("fabric_process") or "")
		in_item, out_item = row.get("input_item"), row.get("output_item")
		same_item = bool(in_item and out_item and in_item == out_item)
		for mapping_index, entries in _group_by_mapping_index(_entries(row)):
			consumed, changed = set(), set()
			for entry in entries:
				role = entry.get("role")
				attribute = frappe.utils.escape_html(entry.get("attribute") or "")
				if same_item and role in ("Consume", "Introduce"):
					frappe.throw(
						frappe._(
							"Fabric process {0}: {1} entries need differing input and output "
							"items — the same item ({2}) cannot gain or lose an attribute. "
							"Use Change or Pin instead."
						).format(process, role, frappe.utils.escape_html(in_item or ""))
					)
				if role == "Consume":
					# A blank input_item normalizes to the IPD item at build time —
					# which is exactly the same-item gain/loss case above. Only the
					# legacy knitting Introduce may leave the input blank.
					if not in_item:
						frappe.throw(
							frappe._(
								"Fabric process {0}: Consume entries need an explicit Input "
								"Item — a blank input falls back to the IPD's own item, which "
								"cannot lose an attribute."
							).format(process)
						)
					if not entry.get("from_value"):
						frappe.throw(
							frappe._(
								"Fabric process {0}: the Consume entry for attribute {1} needs a "
								"From Value — Consume always names the concrete consumed value "
								"(no wildcards)."
							).format(process, attribute)
						)
					if entry.get("to_value"):
						frappe.throw(
							frappe._(
								"Fabric process {0}: the Consume entry for attribute {1} must "
								"leave To Value empty — Consume stamps the input side only "
								"(pair it with an Introduce entry to produce something)."
							).format(process, attribute)
						)
					consumed.add(attribute)
				elif role == "Change":
					changed.add(attribute)
			for attribute in sorted(consumed & changed):
				frappe.throw(
					frappe._(
						"Fabric process {0}: mapping group {1} both Consumes and Changes "
						"attribute {2} — ambiguous. Use one role per attribute in a group."
					).format(process, mapping_index, attribute)
				)


def get_identity_process_row(ipd_doc, process_name):
	"""A cloth process that neither converts the item nor swaps an attribute treats
	its item 1:1 — deliverable = receivable, no matrix (e.g. in-chain Washing).

	Two sources, both cloth-IPD-only (garment IPDs also carry ipd_processes rows —
	stitching etc. — and must never enter the fabric path via a mis-pointed Lot
	fabric row):
	  * legacy tab IPDs: a row on `ipd_processes` (carries its own process_item);
	  * generic IPDs: an identity-shaped row on `fabric_processes` (process_item is
	    absent, so the popup treats the cloth as the treated item).
	Returns None for conversion/swap processes — those are resolved by
	get_fabric_step BEFORE this is consulted."""
	if not process_name or get_fabric_process_kind(ipd_doc, process_name):
		return None
	if not is_cloth_ipd(ipd_doc):
		return None
	for row in ipd_doc.get("ipd_processes") or []:
		if row.process_name == process_name:
			return row
	for row in get_fabric_process_rows(ipd_doc):
		if row.get("fabric_process") != process_name:
			continue
		shape, _attribute = get_process_shape(process_name)
		has_transition = any(
			m.get("role") in ("Change", "Introduce", "Consume") for m in (row.get("value_mappings") or [])
		)
		# Agree with fabric_chain._step_shape: a mapping-less row that CHANGES the
		# item (input != output) is a conversion, not identity — never treat it 1:1.
		in_item, out_item = row.get("input_item"), row.get("output_item")
		is_item_conversion = in_item and out_item and in_item != out_item
		if not shape and not has_transition and not is_item_conversion:
			return row
	return None


def ensure_cloth_item_attributes(doc, method=None):
	"""Cloth IPDs must list every attribute their fabric tabs use in
	`item_attributes` — base IPDProcessMatrix.validate_attributes_belong_to_ipd
	rejects matrix attributes missing from that table (the garment UI copies
	them via client JS; cloth mode ensures them server-side). The linked cloth
	Item must declare the same attributes because reference Item Variants are
	created from it during matrix/plan generation. Hooked on before_validate so
	both manual and Lot-built cloth IPDs use the same preparation path."""
	if not is_cloth_ipd(doc):
		return
	needed = missing_cloth_item_attribute_rows(doc)
	if not doc.get("item") or not needed:
		return
	item = frappe.get_doc("Item", doc.item)
	item_have = {row.attribute for row in item.get("attributes") or []}
	changed = False
	for attribute in needed:
		if attribute not in item_have:
			item.append("attributes", {"attribute": attribute})
			item_have.add(attribute)
			changed = True
	if changed:
		# This save only mirrors process attributes onto the cloth Item. Existing
		# cloth masters may still use the legacy per-program yarn recipe while
		# they are being migrated to Item-level recipes, so do not make this
		# internal housekeeping save responsible for validating that recipe.
		item.flags.skip_cloth_yarn_ratio_validation = True
		item.save(ignore_permissions=True)


def missing_cloth_item_attribute_rows(doc):
	"""Append the attributes the fabric tabs use to `item_attributes`; return them all."""
	needed = []
	if doc.get("knitting_process") or doc.get("compacting_process"):
		needed.append(get_dia_attribute())
	if doc.get("dyeing_process"):
		needed.append(get_colour_attribute())
	# Dia-wise dyeing rows reference Dia; colour-wise compacting rows reference Colour.
	if doc.get("dia_wise_colour_change") or any(
		_attribute_value(row.get("dia")) for row in doc.get("dyeing_colour_details") or []
	):
		needed.append(get_dia_attribute())
	if doc.get("colour_wise_dia_change") or any(
		_attribute_value(row.get("colour")) for row in doc.get("compacting_dia_details") or []
	):
		needed.append(get_colour_attribute())
	for process_row in get_fabric_process_rows(doc):
		for mapping in process_row.get("value_mappings") or []:
			if mapping.get("attribute") in (get_dia_attribute(), get_colour_attribute()) and mapping.get(
				"role"
			) in ("Change", "Introduce", "Consume", "Pin"):
				needed.append(mapping.get("attribute"))
	if doc.get("colour_yarn_recipes"):
		needed.append(get_colour_attribute())
	if doc.get("fabric_routes"):
		needed.extend((get_dia_attribute(), get_colour_attribute()))
	have = {row.attribute for row in doc.get("item_attributes") or []}
	needed = list(dict.fromkeys(needed))
	for attribute in needed:
		if attribute not in have:
			doc.append("item_attributes", {"attribute": attribute})
			have.add(attribute)
	return needed


# ---------------------------------------------------------------------------
# Generic fabric-process model (2026-07-07 commonization).
#
# TWO sibling tables on the IPD describe ANY fabric step as CONFIGURATION:
#   `fabric_processes`       -> child `IPD Fabric Process`      (one row per step)
#   `fabric_value_mappings`  -> child `IPD Fabric Value Mapping`(the from->to /
#                               introduce / pin entries, each keyed to its step
#                               by `sequence`).
# They are SIBLINGS, not parent/grandchild: Frappe's ORM does not persist a
# child-of-child table, so nesting the mappings under IPD Fabric Process silently
# saved 0 rows and wiped the matrices on re-save. Keying the mappings to their
# step by `sequence` gives the same per-step grouping while persisting natively.
# The 3 legacy tabs are still read through an in-memory adapter so today's IPDs
# build the SAME matrices before any row is persisted. See spec
# docs/superpowers/specs/2026-07-07-fabric-process-commonization-design.md.
# ---------------------------------------------------------------------------


def get_fabric_process_rows(doc):
	"""The ordered generic fabric-process rows to build/read from.

	Prefers the persisted `fabric_processes` table when populated (re-attaching
	each step's mappings from the sibling `fabric_value_mappings` table by
	`sequence`); otherwise synthesizes the equivalent rows IN MEMORY from the
	legacy knitting/dyeing/compacting tabs (the adapter, spec §5). Ordered by
	`sequence` so every consumer sees the chain first -> last. Both paths return
	the SAME row shape (a `value_mappings` list per row) so tab IPDs and persisted
	IPDs behave identically downstream."""
	rows = doc.get("fabric_processes")
	if rows:
		rows = _attach_persisted_mappings(doc, rows)
	else:
		rows = synthesize_fabric_processes_from_tabs(doc)
	return sorted(rows, key=lambda r: flt(r.get("sequence")))


def reconcile_fabric_route_processes(doc):
	"""Rebase managed Dyeing/Compacting mappings around custom ordered steps.

	The exact route owns two immutable endpoints: Knitting output and finished
	cloth. Custom steps (White Wash, washing, re-compacting, etc.) are fixed
	transitions authored by the user. The designated Dyeing Process may bridge
	Colour and the designated Compacting Process may bridge Dia. For every exact
	route this solver walks the current process order and selects the path that
	applies the greatest number of matching custom transitions, then materializes
	the managed bridge values at their actual positions.

	This supports both directions without re-entry:
	  Knitting Greige -> White Wash Bleached -> Dyeing Red
	  Knitting Greige -> Dyeing Red -> White Wash White
	Identity rows remain real steps but leave the state untouched. Multiple
	equally valid authored paths are retained as alternatives: a process such as
	White Wash may legitimately convert both Red -> White and Bleached -> White.
	The Work Order matrix key identifies which alternative the operator selects.
	"""
	if not (doc.get("fabric_routes") and doc.get("fabric_processes")):
		return
	rows = get_fabric_process_rows(doc)
	if not rows:
		return
	sequences = [flt(row.get("sequence")) for row in rows]
	if len(sequences) != len(set(sequences)):
		frappe.throw(
			frappe._("Every Fabric Process needs a distinct Sequence. Reorder the steps and save again.")
		)
	process_names = [row.get("fabric_process") for row in rows if row.get("fabric_process")]
	if len(process_names) != len(set(process_names)):
		frappe.throw(frappe._("Each Process can appear only once in a Fabric Process chain."))
	recipe_positions = [index for index, row in enumerate(rows) if is_cloth_recipe_conversion(doc, row)]
	if recipe_positions and recipe_positions[0] != 0:
		frappe.throw(frappe._("The cloth recipe Item Conversion must remain the first Fabric Process."))

	managed_pairs = [
		(process, attribute)
		for process, attribute in (
			(doc.get("dyeing_process"), get_colour_attribute()),
			(doc.get("compacting_process"), get_dia_attribute()),
		)
		if process
	]
	if len({process for process, _attribute in managed_pairs}) != len(managed_pairs):
		frappe.throw(frappe._("Dyeing and Compacting must use different Process masters."))
	managed = dict(managed_pairs)
	managed.pop(None, None)
	if not managed:
		return

	resolved = {process: [] for process in managed}
	for route in doc.get("fabric_routes") or []:
		for path in _solve_authored_fabric_routes(doc, rows, route, managed):
			for part in path:
				process = part["row"].get("fabric_process")
				attribute = managed.get(process)
				if not attribute:
					continue
				before, after = part["before"], part["after"]
				pin_attribute = _pinned_fabric_attribute(attribute)
				transition = (
					before.get("attrs", {}).get(attribute),
					after.get("attrs", {}).get(attribute),
					before.get("attrs", {}).get(pin_attribute),
				)
				if not transition[0] or not transition[1]:
					frappe.throw(
						frappe._(
							"Fabric Route {0} / {1} cannot derive the {2} entering and leaving {3}."
						).format(
							_attribute_value(route.finished_colour),
							_attribute_value(route.finished_dia),
							attribute,
							process,
						)
					)
				# A same-Dia route does not need a Compacting declaration. Colour
				# no-ops are retained because legacy knitting-output readers use the
				# Dyeing table to identify direct-colour routes.
				if attribute == get_dia_attribute() and transition[0] == transition[1]:
					continue
				if transition not in resolved[process]:
					resolved[process].append(transition)

	managed_sequences = {
		flt(row.get("sequence")): row.get("fabric_process")
		for row in rows
		if row.get("fabric_process") in managed
	}
	preserved = [
		row
		for row in doc.get("fabric_value_mappings") or []
		if flt(row.get("sequence")) not in managed_sequences
	]
	doc.set("fabric_value_mappings", preserved)
	for sequence, process in managed_sequences.items():
		attribute = managed[process]
		pin_attribute = _pinned_fabric_attribute(attribute)
		for mapping_index, (from_value, to_value, pin_value) in enumerate(resolved[process]):
			doc.append(
				"fabric_value_mappings",
				{
					"sequence": sequence,
					"mapping_index": mapping_index,
					"attribute": attribute,
					"role": "Change",
					"from_value": from_value,
					"to_value": to_value,
				},
			)
			doc.append(
				"fabric_value_mappings",
				{
					"sequence": sequence,
					"mapping_index": mapping_index,
					"attribute": pin_attribute,
					"role": "Pin",
					"from_value": pin_value,
					"to_value": pin_value,
				},
			)

	# Keep compatibility readers and a later Build Cloth Program refresh aligned
	# with the rebased generic source of truth.
	if doc.get("dyeing_process") in resolved:
		doc.set(
			"dyeing_colour_details",
			[
				{"from_colour": source, "to_colour": target, "dia": dia}
				for source, target, dia in resolved[doc.dyeing_process]
			],
		)
	if doc.get("compacting_process") in resolved:
		doc.set(
			"compacting_dia_details",
			[
				{"from_dia": source, "to_dia": target, "colour": colour}
				for source, target, colour in resolved[doc.compacting_process]
			],
		)


def _pinned_fabric_attribute(changed_attribute):
	"""The fabric attribute held constant while the other one changes."""
	colour_attribute = get_colour_attribute()
	return get_dia_attribute() if changed_attribute == colour_attribute else colour_attribute


def _solve_authored_fabric_routes(doc, rows, route, managed):
	"""Return every equally best first->last path for an exact route.

	Several input states may legally converge on one output state (for example
	Red -> White and Bleached -> White). Those are process alternatives, not an
	invalid IPD, so retain every best authored path instead of forcing the IPD to
	choose one.
	"""
	start = {
		"item": doc.item,
		"attrs": {
			get_dia_attribute(): _attribute_value(route.knitting_output_dia),
			get_colour_attribute(): _attribute_value(route.knitting_output_colour),
		},
	}
	target = {
		"item": doc.item,
		"attrs": {
			get_dia_attribute(): _attribute_value(route.finished_dia),
			get_colour_attribute(): _attribute_value(route.finished_colour),
		},
	}
	operations = [row for row in rows if not is_cloth_recipe_conversion(doc, row)]
	managed_values = {
		attribute: list(
			dict.fromkeys(
				[start["attrs"].get(attribute), target["attrs"].get(attribute)]
				+ [
					entry.get(side)
					for row in operations
					for entry in _entries(row)
					if entry.get("attribute") == attribute
					for side in ("from_value", "to_value")
					if entry.get(side)
				]
			)
		)
		for attribute in (get_dia_attribute(), get_colour_attribute())
	}

	# state key -> (custom transitions applied, equally-best paths)
	frontier = {_fabric_state_key(start): (0, [[]])}
	for row in operations:
		next_frontier = {}
		process = row.get("fabric_process")
		for _key, (score, paths) in frontier.items():
			for path in paths:
				state = path[-1]["after"] if path else start
				if process in managed:
					attribute = managed[process]
					candidates = []
					for value in managed_values[attribute]:
						candidate = _copy_fabric_state(state)
						candidate["attrs"][attribute] = value
						candidates.append((candidate, 0, None))
				else:
					candidates = _custom_route_candidates(doc, row, state)
				for after, score_delta, mapping_index in candidates:
					part = {
						"row": row,
						"before": _copy_fabric_state(state),
						"after": _copy_fabric_state(after),
						"mapping_index": mapping_index,
					}
					candidate_score = score + score_delta
					candidate_path = [*path, part]
					candidate_key = _fabric_state_key(after)
					current = next_frontier.get(candidate_key)
					if current is None or candidate_score > current[0]:
						next_frontier[candidate_key] = (candidate_score, [candidate_path])
					elif candidate_score == current[0] and candidate_path not in current[1]:
						current[1].append(candidate_path)
		frontier = next_frontier

	result = frontier.get(_fabric_state_key(target))
	label = f"{_attribute_value(route.finished_colour)} / {_attribute_value(route.finished_dia)}"
	if not result:
		frappe.throw(
			frappe._(
				"Fabric Route {0} cannot pass through the current Fabric Process order. "
				"Correct the custom transition values."
			).format(label)
		)
	return result[1]


def _solve_authored_fabric_route(doc, rows, route, managed):
	"""Compatibility helper for callers that need any one reachable path."""
	return _solve_authored_fabric_routes(doc, rows, route, managed)[0]


def _custom_route_candidates(doc, row, state):
	"""Matching custom mapping groups plus a legal same-item bypass."""
	entries = _entries(row)
	if not entries:
		return [(_copy_fabric_state(state), 0, None)]
	candidates = []
	for mapping_index, group in _group_by_mapping_index(entries):
		after = _apply_mapping_group(doc, row, group, state)
		if after is None:
			continue
		real_change = _fabric_state_key(after) != _fabric_state_key(state)
		# Same-value Dyeing rows are route declarations, not work. The identical
		# same-item bypass below represents them without manufacturing ambiguity.
		if real_change or not is_dyeing_process(row.get("fabric_process")):
			candidates.append((after, 1, mapping_index))
	input_item = row.get("input_item") or doc.item
	output_item = row.get("output_item") or doc.item
	if input_item == output_item:
		candidates.append((_copy_fabric_state(state), 0, None))
	return candidates


def _apply_mapping_group(doc, row, group, state):
	input_item = row.get("input_item") or doc.item
	output_item = row.get("output_item") or doc.item
	if state.get("item") != input_item:
		return None
	attrs = state.get("attrs") or {}
	for entry in group:
		role = entry.get("role")
		if role in ("Change", "Consume"):
			if attrs.get(entry.get("attribute")) != entry.get("from_value"):
				return None
		elif role == "Pin" and entry.get("from_value"):
			if attrs.get(entry.get("attribute")) != entry.get("from_value"):
				return None

	after_attrs = dict(attrs) if input_item == output_item else {}
	for entry in group:
		role = entry.get("role")
		attribute = entry.get("attribute")
		if role == "Change":
			after_attrs[attribute] = entry.get("to_value")
		elif role == "Introduce":
			after_attrs[attribute] = entry.get("to_value")
		elif role == "Consume":
			after_attrs.pop(attribute, None)
		elif role == "Pin" and entry.get("from_value"):
			after_attrs[attribute] = entry.get("to_value") or entry.get("from_value")
	return {"item": output_item, "attrs": after_attrs}


def _copy_fabric_state(state):
	return {"item": state.get("item"), "attrs": dict(state.get("attrs") or {})}


def _fabric_state_key(state):
	return state.get("item"), tuple(sorted((state.get("attrs") or {}).items()))


def get_yarn_ratio_inputs(doc):
	"""The IPD-owned conversion recipe as item-aware input rows.

	New cloth IPDs persist one Yarn Ratio row per input Item and require the
	total to be 100.  The legacy ``yarn_item`` field remains a one-yarn fallback
	so existing IPDs generate the same matrix until the migration/backfill runs.
	Quantities are expressed on a one-kilogram total-blend basis.
	"""
	rows = [
		frappe._dict(
			{
				"item": row.get("yarn_item"),
				"ratio": flt(row.get("ratio")),
				"quantity": flt(row.get("ratio")) / 100.0,
			}
		)
		for row in (doc.get("yarn_ratio_details") or [])
		if row.get("yarn_item")
	]
	if rows:
		return rows
	if doc.get("yarn_item"):
		return [
			frappe._dict(
				{
					"item": doc.get("yarn_item"),
					"ratio": 100.0,
					"quantity": 1.0,
				}
			)
		]
	return []


def get_colour_yarn_inputs(doc, colour):
	"""The conversion recipe for one final/target fabric colour.

	Colour-aware IPD rows are authoritative for their physical input Colour. The
	IPD-wide recipe remains the fallback for documents without colour routing.
	"""
	rows = [
		frappe._dict(
			{
				"item": row.get("yarn_item"),
				"colour": _attribute_value(row.get("yarn_colour")),
				"ratio": flt(row.get("ratio")),
				"quantity": flt(row.get("ratio")) / 100.0,
			}
		)
		for row in (doc.get("colour_yarn_recipes") or [])
		if row.get("cloth_item") == doc.item
		and _attribute_value(row.get("colour")) == colour
		and row.get("yarn_item")
	]
	return rows or get_yarn_ratio_inputs(doc)


def is_cloth_recipe_conversion(doc, row):
	"""Whether this row consumes the cloth IPD's multi-item material recipe.

	This is shape/data driven: the IPD is for a cloth Item, the Process master is
	marked as a cloth Item Conversion, and the row produces that IPD's Item.  No
	Process name or yarn/Dia/Colour field identifies the conversion.
	"""
	if not is_cloth_ipd(doc) or row.get("output_item") != doc.get("item"):
		return False
	process = row.get("fabric_process")
	if not process or not frappe.db.exists("YRP Process", process):
		return False
	process_doc = frappe.get_cached_doc("YRP Process", process)
	return bool(process_doc.get("is_cloth_process") and process_doc.get("is_item_conversion"))


def build_cloth_conversion_rule_mappings(doc, row):
	"""Build editable conversion rules from explicit physical IPD data.

	The Process master owns only the input/output attribute names.  Concrete
	values remain on the IPD and come from two process-specific fields populated
	by Build Cloth Program:

	* ``yarn_colour`` is the Colour physically consumed by this conversion;
	* ``knitting_output_dia/colour`` is the Dia/Colour physically produced.

	``finished_dia`` and ``finished_colour`` are route endpoints used only to
	locate the matching recipe.  They are deliberately never copied into a
	conversion rule.  Returning ``None`` preserves the legacy Introduce-Dia
	adapter for documents without a configured contract or exact physical data.
	"""
	if not is_cloth_recipe_conversion(doc, row):
		return None
	process_doc = frappe.get_cached_doc("YRP Process", row.get("fabric_process"))
	input_attributes = list(
		dict.fromkeys(
			entry.attribute
			for entry in process_doc.get("conversion_input_attributes") or []
			if entry.attribute
		)
	)
	output_attributes = list(
		dict.fromkeys(
			entry.attribute
			for entry in process_doc.get("conversion_output_attributes") or []
			if entry.attribute
		)
	)
	if not input_attributes or not output_attributes:
		return None

	routes = [
		route
		for route in doc.get("fabric_routes") or []
		if _attribute_value(route.get("finished_colour"))
		and _attribute_value(route.get("knitting_output_dia"))
		and _attribute_value(route.get("knitting_output_colour"))
	]
	if not routes or not doc.get("colour_yarn_recipes"):
		return None

	unsupported_inputs = set(input_attributes) - {get_colour_attribute()}
	unsupported_outputs = set(output_attributes) - {
		get_dia_attribute(),
		get_colour_attribute(),
	}
	if unsupported_inputs or unsupported_outputs:
		unsupported = ", ".join(sorted(unsupported_inputs | unsupported_outputs))
		frappe.throw(
			frappe._(
				"Cloth {0}: Build Cloth Program has no physical value source for {1} "
				"on Process {2}. Enter that conversion directly in the IPD."
			).format(doc.item, unsupported, row.get("fabric_process"))
		)

	recipes_by_finished_colour = {}
	for recipe in doc.get("colour_yarn_recipes") or []:
		if recipe.get("cloth_item") == doc.item and _attribute_value(recipe.get("colour")):
			recipes_by_finished_colour.setdefault(_attribute_value(recipe.get("colour")), []).append(recipe)

	mappings = []
	seen_rules = set()
	for route in routes:
		recipes = recipes_by_finished_colour.get(_attribute_value(route.get("finished_colour")), [])
		if not recipes:
			frappe.throw(
				frappe._("Cloth {0}: add a Yarn Recipe for the final route {1}.").format(
					doc.item, _attribute_value(route.get("finished_colour"))
				)
			)

		consumed_colours = list(
			dict.fromkeys(
				_attribute_value(recipe.get("yarn_colour"))
				for recipe in recipes
				if _attribute_value(recipe.get("yarn_colour"))
			)
		)
		if get_colour_attribute() in input_attributes:
			if not consumed_colours:
				frappe.throw(
					frappe._(
						"Cloth {0} / final route {1}: Process {2} requires a consumed "
						"Colour, but its IPD yarn recipe has no Yarn Colour."
					).format(
						doc.item,
						_attribute_value(route.get("finished_colour")),
						row.get("fabric_process"),
					)
				)
			if len(consumed_colours) != 1:
				frappe.throw(
					frappe._(
						"Cloth {0} / final route {1}: Process {2} has one consumed "
						"Colour field, but its combined yarns use {3}."
					).format(
						doc.item,
						_attribute_value(route.get("finished_colour")),
						row.get("fabric_process"),
						", ".join(consumed_colours),
					)
				)

		input_values = {
			get_colour_attribute(): (consumed_colours[0] if consumed_colours else None),
		}
		output_values = {
			get_dia_attribute(): _attribute_value(route.get("knitting_output_dia")),
			get_colour_attribute(): _attribute_value(route.get("knitting_output_colour")),
		}
		rule = (
			tuple((attr, input_values.get(attr)) for attr in input_attributes),
			tuple((attr, output_values.get(attr)) for attr in output_attributes),
		)
		if rule in seen_rules:
			continue
		seen_rules.add(rule)
		mapping_index = len(seen_rules) - 1
		for attribute in input_attributes:
			mappings.append(
				frappe._dict(
					{
						"mapping_index": mapping_index,
						"attribute": attribute,
						"role": "Consume",
						"from_value": input_values[attribute],
						"to_value": None,
					}
				)
			)
		for attribute in output_attributes:
			mappings.append(
				frappe._dict(
					{
						"mapping_index": mapping_index,
						"attribute": attribute,
						"role": "Introduce",
						"from_value": None,
						"to_value": output_values[attribute],
					}
				)
			)
	return mappings


def _matrix_input_specs(doc, row, default_uom):
	"""Item/quantity/UOM rows emitted on the matrix Input side."""
	if is_cloth_recipe_conversion(doc, row):
		yarns = get_yarn_ratio_inputs(doc)
		if yarns:
			return [
				frappe._dict(
					{
						"item": yarn.item,
						"quantity": yarn.quantity,
						"uom": frappe.db.get_value("Item", yarn.item, "stock_uom") or default_uom,
					}
				)
				for yarn in yarns
			]
	input_item = row.get("input_item")
	return [
		frappe._dict(
			{
				"item": input_item,
				"quantity": 1.0,
				"uom": (frappe.db.get_value("Item", input_item, "stock_uom") if input_item else None)
				or default_uom,
			}
		)
	]


def _attach_persisted_mappings(doc, process_rows):
	"""Rebuild the in-memory generic rows from the PERSISTED sibling tables.

	Each persisted `IPD Fabric Process` row gets its `value_mappings` list back by
	matching the IPD's own `fabric_value_mappings` rows on `sequence`. The result
	is shaped exactly like the adapter's synthesized rows (frappe._dict with a
	`value_mappings` list), so build_fabric_matrix / values_entering are UNCHANGED
	— only the source of the mappings differs."""
	by_seq = {}
	for m in doc.get("fabric_value_mappings") or []:
		by_seq.setdefault(flt(m.get("sequence")), []).append(m)
	rows = []
	for row in process_rows:
		seq = flt(row.get("sequence"))
		# Stable sort by mapping_index keeps each group's entries contiguous while
		# preserving the user's intra-group order (multi_swap group_name / side
		# value stamp order both depend on it).
		step_maps = sorted(by_seq.get(seq, []), key=lambda m: flt(m.get("mapping_index")))
		mappings = [
			frappe._dict(
				{
					"mapping_index": m.get("mapping_index"),
					"attribute": m.get("attribute"),
					"role": m.get("role"),
					"from_value": m.get("from_value") or None,
					"to_value": m.get("to_value") or None,
				}
			)
			for m in step_maps
		]
		rows.append(
			frappe._dict(
				{
					"sequence": row.get("sequence"),
					"fabric_process": row.get("fabric_process"),
					"input_item": row.get("input_item") or None,
					"output_item": row.get("output_item") or None,
					"quantity_ratio": row.get("quantity_ratio"),
					"value_mappings": mappings,
				}
			)
		)
	return rows


def synthesize_fabric_processes_from_tabs(doc):
	"""In-memory generic view of the 3 legacy fabric tabs (adapter + migration
	body, spec §5). Each returned row is a frappe._dict shaped like an
	`IPD Fabric Process` (with a `value_mappings` list of `IPD Fabric Value
	Mapping`-shaped _dicts). Behavior-preserving: the matrices these rows build
	are field-for-field identical to the 3 hardcoded builders.

	  Knitting   -> conversion that INTRODUCES Dia (one row per knitting dia).
	  Dyeing     -> Colour CHANGE + Dia PIN (blank dia = wildcard Pin).
	  Compacting -> Dia CHANGE + Colour PIN (blank colour = wildcard Pin)."""
	rows = []

	if doc.get("knitting_process"):
		mappings = []
		for idx, row in enumerate(doc.get("knitting_dia_details") or []):
			mappings.append(
				frappe._dict(
					{
						"mapping_index": idx,
						"attribute": get_dia_attribute(),
						"role": "Introduce",
						"from_value": None,
						"to_value": _attribute_value(row.get("dia")),
					}
				)
			)
		rows.append(
			frappe._dict(
				{
					"sequence": 10,
					"fabric_process": doc.knitting_process,
					"input_item": doc.get("yarn_item"),
					"output_item": doc.item,
					"quantity_ratio": flt(doc.get("cloth_per_kg_yarn")) or 1,
					"value_mappings": mappings,
				}
			)
		)

	if doc.get("dyeing_process"):
		mappings = []
		for idx, row in enumerate(doc.get("dyeing_colour_details") or []):
			mappings.append(
				frappe._dict(
					{
						"mapping_index": idx,
						"attribute": get_colour_attribute(),
						"role": "Change",
						"from_value": _attribute_value(row.get("from_colour")),
						"to_value": _attribute_value(row.get("to_colour")),
					}
				)
			)
			# CRITIQUE FIX (b): ALWAYS emit the Dia pin, even when blank. A blank
			# from_value marks a WILDCARD pin that build_fabric_matrix expands into
			# one group per derived dia — reproducing the old wildcard-row
			# expansion. Omitting it would collapse the swap into a single
			# dia-less group and lose the per-dia matrices.
			dia = _attribute_value(row.get("dia")) or None
			mappings.append(
				frappe._dict(
					{
						"mapping_index": idx,
						"attribute": get_dia_attribute(),
						"role": "Pin",
						"from_value": dia,
						"to_value": dia,
					}
				)
			)
		rows.append(
			frappe._dict(
				{
					"sequence": 20,
					"fabric_process": doc.dyeing_process,
					"input_item": doc.item,
					"output_item": doc.item,
					"quantity_ratio": 1,
					"value_mappings": mappings,
				}
			)
		)

	if doc.get("compacting_process"):
		mappings = []
		for idx, row in enumerate(doc.get("compacting_dia_details") or []):
			mappings.append(
				frappe._dict(
					{
						"mapping_index": idx,
						"attribute": get_dia_attribute(),
						"role": "Change",
						"from_value": _attribute_value(row.get("from_dia")),
						"to_value": _attribute_value(row.get("to_dia")),
					}
				)
			)
			# CRITIQUE FIX (b): wildcard Colour pin (blank colour) — see dyeing.
			colour = _attribute_value(row.get("colour")) or None
			mappings.append(
				frappe._dict(
					{
						"mapping_index": idx,
						"attribute": get_colour_attribute(),
						"role": "Pin",
						"from_value": colour,
						"to_value": colour,
					}
				)
			)
		rows.append(
			frappe._dict(
				{
					"sequence": 30,
					"fabric_process": doc.compacting_process,
					"input_item": doc.item,
					"output_item": doc.item,
					"quantity_ratio": 1,
					"value_mappings": mappings,
				}
			)
		)

	return rows


def values_entering(doc, position, attribute):
	"""Distinct values of `attribute` flowing INTO the chain step at index
	`position`, walked forward over the generic fabric_processes rows. Drives
	wildcard Pin expansion in build_fabric_matrix (the generalized derive).

	CRITIQUE FIX (a): the SEED is keyed on the PRODUCING step per attribute — the
	first row (chain order) that Introduces or Changes the attribute (Colour <-
	the dyeing step's from-values, Dia <- the knitting step's introduced dias) —
	NOT literally step 0. Seeding from step 0 would leave Colour unseeded on a
	knit->dye chain and fall back to the IPD's FULL Colour mapping, over-reporting
	colours. Falls back to the IPD's attribute-mapping values when no step
	produces the attribute (bought-greige cloth)."""
	from essdee_yrp.ipd_validations import get_ipd_attribute_values

	rows = get_fabric_process_rows(doc)
	values = _seed_entering_values(rows, attribute)
	if not values:
		values = get_ipd_attribute_values(doc, attribute)
	values = list(dict.fromkeys(value for value in values if value))

	for row in rows[:position]:
		swaps = _swap_rows(row, attribute)
		if not swaps:
			continue
		next_values = []
		for value in values:
			matched = [m for m in swaps if m["from_value"] == value]
			if not matched:
				next_values.append(value)
				continue
			next_values.extend(m["to_value"] for m in matched if m["to_value"])
			# A value mapped ONLY by pinned rows still passes through unchanged at
			# every other pin, so it stays alive downstream (mirrors the classic
			# fabric_chain.values_entering rule).
			if all(m["pin_value"] for m in matched):
				next_values.append(value)
		values = list(dict.fromkeys(next_values))
	return values


def _entries(row):
	return row.get("value_mappings") or []


def _group_by_mapping_index(mappings):
	"""Ordered [(mapping_index, [entries])] preserving first-seen index order."""
	groups = {}
	order = []
	for entry in mappings or []:
		mapping_index = entry.get("mapping_index")
		if mapping_index not in groups:
			groups[mapping_index] = []
			order.append(mapping_index)
		groups[mapping_index].append(entry)
	return [(mapping_index, groups[mapping_index]) for mapping_index in order]


def _seed_entering_values(rows, attribute):
	"""The values `attribute` takes as PRODUCED by its producing step — the first
	row (chain order) that Introduces it (-> its introduced to-values) or Changes
	it (-> its from-values). Empty when no step produces it."""
	for row in rows:
		introduced = [
			m.get("to_value")
			for m in _entries(row)
			if m.get("role") == "Introduce" and m.get("attribute") == attribute and m.get("to_value")
		]
		if introduced:
			return introduced
		changed_from = [
			m.get("from_value")
			for m in _entries(row)
			if m.get("role") == "Change" and m.get("attribute") == attribute and m.get("from_value")
		]
		if changed_from:
			return changed_from
	return []


def _swap_rows(row, attribute):
	"""The {pin_value, from_value, to_value} triples of a step's Change entries
	for `attribute` (one per mapping_index group that changes it), carrying the
	group's pinned value for the passthrough rule."""
	swaps = []
	for _idx, entries in _group_by_mapping_index(_entries(row)):
		change = next(
			(e for e in entries if e.get("role") == "Change" and e.get("attribute") == attribute), None
		)
		if not change:
			continue
		pin = next(
			(e.get("from_value") for e in entries if e.get("role") == "Pin" and e.get("from_value")), None
		)
		swaps.append(
			{
				"pin_value": pin,
				"from_value": change.get("from_value"),
				"to_value": change.get("to_value"),
			}
		)
	return swaps


def sync_fabric_process_matrices(doc, method=None):
	"""Regenerate the IPD Process Matrix docs for a cloth IPD's fabric processes.

	Idempotent: every save wipes ALL of the IPD's matrices and rebuilds them from
	the generic fabric_processes rows (persisted, or synthesized from the legacy
	tabs by the adapter). Matrices stay draft — the fabric WO calculation owns how
	they are read. Never hand-authored (standing 2026-06-25 rule).
	"""
	if not is_cloth_ipd(doc):
		return

	uom = frappe.db.get_value("Item", doc.item, "stock_uom")

	# Matrices are NEVER hand-authored (2026-06-25 rule), so wiping every
	# matrix of this IPD is safe and also clears orphans left behind when a
	# process is changed or removed.
	_delete_all_matrices(doc.name)

	rows = get_fabric_process_rows(doc)
	base_matrices = {}
	for row in rows:
		if is_cloth_recipe_conversion(doc, row) and doc.get("colour_yarn_recipes"):
			for matrix in build_colour_recipe_conversion_matrices(doc, row, uom):
				matrix.insert(ignore_permissions=True)
			continue
		matrix = build_fabric_matrix(doc, row, uom)
		if matrix:
			base_matrices[row.get("fabric_process")] = matrix

	if doc.get("fabric_routes"):
		for matrix in build_stage_route_matrices(doc, rows, base_matrices):
			matrix.insert(ignore_permissions=True)
	else:
		for matrix in base_matrices.values():
			matrix.insert(ignore_permissions=True)
	_validate_exact_route_reachability(doc)


def _validate_exact_route_reachability(doc):
	"""Prove every persisted final route against the matrices just generated.

	This is intentionally value-agnostic: it exercises the same backward solver
	the Lot uses, so manual IPDs cannot save a route whose Colour/Dia changes are
	missing or incompatible. No process, colour, or Dia name is hardcoded.
	"""
	routes = doc.get("fabric_routes") or []
	if not routes:
		return

	from yrp.yrp.doctype.yrp_item.yrp_item import get_or_create_variant

	from essdee_yrp.fabric_plan import solve_chain_backward

	problems = []
	matrix_cache = {}
	for row in routes:
		attrs = {
			get_dia_attribute(): _attribute_value(row.finished_dia),
			get_colour_attribute(): _attribute_value(row.finished_colour),
		}
		reference = get_or_create_variant(doc.item, attrs)
		_step_plans, unreachable = solve_chain_backward(
			doc,
			{(reference, frozenset(attrs.items())): 1.0},
			matrix_cache=matrix_cache,
			allow_ambiguous=True,
		)
		if unreachable:
			failed = unreachable[0]
			problems.append(
				f"{_attribute_value(row.finished_colour)} / {_attribute_value(row.finished_dia)} "
				f"(stops at {failed['process_name']})"
			)
	if problems:
		frappe.throw(
			frappe._(
				"These Fabric Routes do not have a complete process-matrix path: "
				"{0}. Correct the Fabric Process mappings and save again."
			).format(", ".join(problems))
		)


def _delete_all_matrices(ipd_name):
	"""Bulk-delete generated matrices and their children.

	These records are an internal materialized view of the cloth IPD and have no
	external Link consumers. Running Frappe's full document deletion lifecycle
	for every generated matrix creates a Deleted Document audit row and a
	dynamic-link cleanup job per matrix, which made large IPDs slow to save.
	"""
	names = frappe.get_all(
		"YRP IPD Process Matrix",
		filters={"ipd": ipd_name},
		pluck="name",
	)
	if not names:
		return

	parent_filter = {
		"parent": ["in", names],
		"parenttype": "YRP IPD Process Matrix",
	}
	for child_doctype in (
		"YRP IPD Matrix Attribute",
		"YRP IPD Matrix Combination",
		"YRP IPD Matrix Combination Attribute",
	):
		frappe.db.delete(child_doctype, parent_filter)
	frappe.db.delete("YRP IPD Process Matrix", {"name": ["in", names]})
	frappe.clear_document_cache("YRP IPD Process Matrix")


def _new_matrix(doc, process):
	return frappe.get_doc(
		{
			"doctype": "YRP IPD Process Matrix",
			"ipd": doc.name,
			"process_name": process,
			"output_item": doc.item,
		}
	)


def _colour_recipe_conversion_targets(doc):
	"""Distinct initial-conversion output -> finished-cloth routes.

	Each row is ``(conversion Dia, conversion Colour, final Dia, final Colour)``.

	Manual cloth IPDs are authored only through the generic Fabric Processes
	tables, so this cannot depend on the hidden legacy dyeing/knitting tabs.  The
	first Colour-changing step is authoritative: each transition's target Colour
	and held/output Dia identify the exact finished reference variant.  A blank
	Dia pin expands over the Dias entering that step, matching the matrix builder.
	"""
	exact_routes = [
		(
			_attribute_value(row.knitting_output_dia),
			_attribute_value(row.knitting_output_colour),
			_attribute_value(row.finished_dia),
			_attribute_value(row.finished_colour),
		)
		for row in doc.get("fabric_routes") or []
		if _attribute_value(row.knitting_output_dia)
		and _attribute_value(row.knitting_output_colour)
		and _attribute_value(row.finished_dia)
		and _attribute_value(row.finished_colour)
	]
	if exact_routes:
		return list(dict.fromkeys(exact_routes))

	targets = []

	for position, process_row in enumerate(get_fabric_process_rows(doc)):
		groups = _group_by_mapping_index(_entries(process_row))
		has_colour_change = any(
			entry.get("role") == "Change" and entry.get("attribute") == get_colour_attribute()
			for _mapping_index, entries in groups
			for entry in entries
		)
		if not has_colour_change:
			continue

		entering_dias = values_entering(doc, position, get_dia_attribute())
		for _mapping_index, entries in groups:
			colour_change = next(
				(
					entry
					for entry in entries
					if entry.get("role") == "Change"
					and entry.get("attribute") == get_colour_attribute()
					and entry.get("to_value")
				),
				None,
			)
			if not colour_change:
				continue
			dia_change = next(
				(
					entry
					for entry in entries
					if entry.get("role") == "Change"
					and entry.get("attribute") == get_dia_attribute()
					and entry.get("to_value")
				),
				None,
			)
			dia_pin = next(
				(
					entry.get("from_value")
					for entry in entries
					if entry.get("role") == "Pin"
					and entry.get("attribute") == get_dia_attribute()
					and entry.get("from_value")
				),
				None,
			)
			dias = [dia_change.get("to_value")] if dia_change else ([dia_pin] if dia_pin else entering_dias)
			targets.extend(
				(
					dia,
					colour_change.get("from_value") or colour_change.get("to_value"),
					dia,
					colour_change.get("to_value"),
				)
				for dia in dias
				if dia
			)
		break

	if targets:
		return list(dict.fromkeys(targets))

	# Legacy tab IPDs remain supported by the same exact routes.
	for row in doc.get("dyeing_colour_details") or []:
		if _attribute_value(row.get("dia")) and _attribute_value(row.get("to_colour")):
			targets.append(
				(
					_attribute_value(row.get("dia")),
					_attribute_value(row.get("from_colour")) or _attribute_value(row.get("to_colour")),
					_attribute_value(row.get("dia")),
					_attribute_value(row.get("to_colour")),
				)
			)
	if not targets:
		dias = [
			entry.get("to_value")
			for process_row in get_fabric_process_rows(doc)
			for entry in _entries(process_row)
			if entry.get("role") == "Introduce"
			and entry.get("attribute") == get_dia_attribute()
			and entry.get("to_value")
		]
		if not dias:
			dias = [
				_attribute_value(r.dia)
				for r in doc.get("knitting_dia_details") or []
				if _attribute_value(r.dia)
			]
		if not dias:
			from essdee_yrp.ipd_validations import get_ipd_attribute_values

			dias = get_ipd_attribute_values(doc, get_dia_attribute())
		colours = [
			_attribute_value(r.colour)
			for r in doc.get("colour_yarn_recipes") or []
			if r.cloth_item == doc.item and _attribute_value(r.colour)
		]
		targets = [(dia, colour, dia, colour) for dia in dias for colour in colours]
	return list(dict.fromkeys(targets))


def build_colour_recipe_conversion_matrices(doc, row, uom):
	"""One exact-reference recipe-conversion matrix per final Dia/Colour.

	The matrix is the complete physical contract: every input combination carries
	its Yarn Colour, and the output combination carries the exact Colour and Dia
	received from this configured conversion Process. ``reference_item_variant``
	separately retains the final Dia/Colour required after downstream processes.
	"""
	from yrp.yrp.doctype.yrp_item.yrp_item import get_or_create_variant

	output_qty = flt(row.get("quantity_ratio")) or 1
	matrices = []
	for conversion_dia, conversion_colour, final_dia, colour in _colour_recipe_conversion_targets(doc):
		inputs = get_colour_yarn_inputs(doc, colour)
		if not inputs:
			frappe.throw(frappe._("Add a Colour-wise Yarn Recipe for {0} / {1}.").format(doc.item, colour))
		matrix = _new_matrix(doc, row.get("fabric_process"))
		matrix.reference_item_variant = get_or_create_variant(
			doc.item,
			{
				get_dia_attribute(): final_dia,
				get_colour_attribute(): colour,
			},
		)
		matrix.output_item = row.get("output_item") or doc.item
		# The header can represent only one Item.  Showing the first yarn for a
		# multi-yarn blend is misleading (the combination rows are authoritative),
		# so keep it only for a genuine single-yarn recipe.
		input_items = list(dict.fromkeys(yarn.item for yarn in inputs if yarn.item))
		matrix.input_item = input_items[0] if len(input_items) == 1 else None
		if any(_attribute_value(yarn.colour) for yarn in inputs):
			matrix.append("input_attributes", {"attribute": get_colour_attribute()})
		matrix.append("output_attributes", {"attribute": get_dia_attribute()})
		if conversion_colour:
			matrix.append("output_attributes", {"attribute": get_colour_attribute()})
		for combo_index, yarn in enumerate(inputs):
			matrix.append(
				"combinations",
				{
					"group_index": 0,
					"group_name": f"{colour} · {final_dia}",
					"side": "Input",
					"item": yarn.item,
					"combo_index": combo_index,
					"quantity": yarn.quantity,
					"uom": frappe.db.get_value("Item", yarn.item, "stock_uom") or uom,
					"wastage_pct": 0,
				},
			)
			if _attribute_value(yarn.colour):
				matrix.append(
					"combination_attributes",
					{
						"group_index": 0,
						"side": "Input",
						"combo_index": combo_index,
						"attribute": get_colour_attribute(),
						"attribute_value": _attribute_value(yarn.colour),
					},
				)
		matrix.append(
			"combinations",
			{
				"group_index": 0,
				"group_name": f"{colour} · {final_dia}",
				"side": "Output",
				"item": matrix.output_item,
				"combo_index": 0,
				"quantity": output_qty,
				"uom": uom,
				"wastage_pct": 0,
			},
		)
		matrix.append(
			"combination_attributes",
			{
				"group_index": 0,
				"side": "Output",
				"combo_index": 0,
				"attribute": get_dia_attribute(),
				"attribute_value": conversion_dia,
			},
		)
		if conversion_colour:
			matrix.append(
				"combination_attributes",
				{
					"group_index": 0,
					"side": "Output",
					"combo_index": 0,
					"attribute": get_colour_attribute(),
					"attribute_value": conversion_colour,
				},
			)
		matrices.append(matrix)
	return matrices


def build_stage_route_matrices(doc, rows, base_matrices):
	"""Stamp exact finished references on every transformation actually used.

	Endpoint-only matching is insufficient once White Wash is inserted: neither
	Greige -> Bleached nor Bleached -> Red individually equals the route's
	Greige -> Red endpoints. Resolve the complete ordered path first, then clone
	the concrete matrix group at each traversed stage with the same stable final
	reference. Bypassed groups deliberately get no reference matrix for that route.
	"""
	matrices = []
	seen = set()
	for route in doc.get("fabric_routes") or []:
		for path in _solve_authored_fabric_routes(doc, rows, route, managed={}):
			for part in path:
				before_key = _fabric_state_key(part["before"])
				after_key = _fabric_state_key(part["after"])
				if part["mapping_index"] is None and before_key == after_key:
					continue
				process = part["row"].get("fabric_process")
				key = (
					_attribute_value(route.finished_colour),
					_attribute_value(route.finished_dia),
					process,
					before_key,
					after_key,
				)
				if key in seen:
					continue
				seen.add(key)
				base_matrix = base_matrices.get(process)
				if not base_matrix:
					frappe.throw(
						frappe._(
							"Fabric Route {0} / {1}: process {2} changes the route but generated no matrix."
						).format(
							_attribute_value(route.finished_colour),
							_attribute_value(route.finished_dia),
							process,
						)
					)
				group = _matrix_group_for_states(base_matrix, part["before"], part["after"])
				if not group:
					frappe.throw(
						frappe._(
							"Fabric Route {0} / {1}: no {2} matrix group connects the previous "
							"process output to the next process input."
						).format(
							_attribute_value(route.finished_colour),
							_attribute_value(route.finished_dia),
							process,
						)
					)
				matrices.append(_clone_route_matrix(doc, base_matrix, group, route))
	return matrices


def _matrix_group_for_states(matrix, before, after):
	for _group_index, group in matrix.get_combinations_grouped().items():
		inputs = group.get("input") or []
		outputs = group.get("output") or []
		if not inputs or not outputs:
			continue
		input_matches = any(
			(combo.get("item") or matrix.input_item) == before.get("item")
			and (combo.get("attrs") or {}) == (before.get("attrs") or {})
			for combo in inputs
		)
		output_matches = any(
			(combo.get("item") or matrix.output_item) == after.get("item")
			and (combo.get("attrs") or {}) == (after.get("attrs") or {})
			for combo in outputs
		)
		if input_matches and output_matches:
			return group
	return None


def _clone_route_matrix(doc, base_matrix, group, route):
	from yrp.yrp.doctype.yrp_item.yrp_item import get_or_create_variant

	inputs = group.get("input") or []
	outputs = group.get("output") or []
	matrix = _new_matrix(doc, base_matrix.process_name)
	matrix.input_item = base_matrix.input_item
	matrix.output_item = base_matrix.output_item
	matrix.reference_item_variant = get_or_create_variant(
		doc.item,
		{
			get_dia_attribute(): _attribute_value(route.finished_dia),
			get_colour_attribute(): _attribute_value(route.finished_colour),
		},
	)
	for attribute in dict.fromkeys(attribute for combo in inputs for attribute in (combo.get("attrs") or {})):
		matrix.append("input_attributes", {"attribute": attribute})
	for attribute in dict.fromkeys(
		attribute for combo in outputs for attribute in (combo.get("attrs") or {})
	):
		matrix.append("output_attributes", {"attribute": attribute})
	for side, combos in (("Input", inputs), ("Output", outputs)):
		for combo_index, combo in enumerate(combos):
			matrix.append(
				"combinations",
				{
					"group_index": 0,
					"group_name": group.get("group_name"),
					"side": side,
					"item": combo.get("item"),
					"combo_index": combo_index,
					"quantity": flt(combo.get("qty")),
					"uom": combo.get("uom"),
					"wastage_pct": flt(combo.get("wastage_pct")),
				},
			)
			for attribute, value in (combo.get("attrs") or {}).items():
				matrix.append(
					"combination_attributes",
					{
						"group_index": 0,
						"side": side,
						"combo_index": combo_index,
						"attribute": attribute,
						"attribute_value": value,
					},
				)
	return matrix


def build_fabric_matrix(doc, row, uom):
	"""Build the ONE draft IPD Process Matrix for a generic fabric-process row —
	the single builder that replaces _build_knitting/_dyeing/_compacting/
	_value_swap (spec §2). Returns None when the row carries no value mappings.

	Shape-agnostic: Change = value swap (attr on both sides, from->to); Introduce
	= new attribute (output side only — keeps a conversion's input attr-less);
	Pin = passthrough (same value both sides, blank from = wildcard expanded into
	one group per derived value); Consume = consumed attribute (input side only,
	from_value — the exact mirror of Introduce; never wildcards). Consume pairs
	with Introduce entries in the SAME mapping group to convert between items
	whose attribute NAMES differ (the group IS the correspondence: Consume stamps
	the input combo, Introduce the output combo), or drops an attribute outright
	when nothing re-introduces it. For the adapter's synthesized rows the emitted
	combinations & combination_attributes are field-for-field identical to the 3
	old builders."""
	entries = _entries(row)
	if not entries:
		return None

	row.get("input_item")
	output_item = row.get("output_item") or doc.item
	output_uom = uom
	output_qty = flt(row.get("quantity_ratio")) or 1
	input_specs = _matrix_input_specs(doc, row, uom)

	position = _row_position(doc, row)
	groups = _group_by_mapping_index(entries)
	groups = _add_carry_pins(doc, row, groups)
	expanded = _expand_mapping_indexes(doc, position, groups)
	# On the default Dyeing Process, a route whose value is already the required
	# finished value is routing metadata, not manufacturing work.  Example: AMEL ->
	# AMEL at the Colour step records that knitting returns finished AMEL, but must not create a
	# dyeing matrix/WO row.  Keep the persisted mapping so the exact
	# (finished-colour, Dia) knitting route remains derivable, and omit only its
	# no-op matrix group.  Mixed steps can therefore contain both real dye
	# groups (Greige -> Red) and direct groups (AMEL -> AMEL).
	if is_dyeing_process(row.get("fabric_process")):
		expanded = [group for group in expanded if not _is_noop_change_group(group)]
	if not expanded:
		return None

	matrix = _new_matrix(doc, row.get("fabric_process"))
	matrix.output_item = output_item
	# Only stamp input_item when the row carries one — a conversion with a blank
	# input leaves it unset so the engine falls back to the IPD item (old
	# knitting-with-blank-yarn behavior).
	if input_specs and input_specs[0].item:
		# Compatibility/display fallback.  Every generated combination also owns
		# its real Item, which is authoritative when there is more than one yarn.
		matrix.input_item = input_specs[0].item

	input_attributes, output_attributes = _attribute_sets(expanded)
	for attribute in input_attributes:
		matrix.append("input_attributes", {"attribute": attribute})
	for attribute in output_attributes:
		matrix.append("output_attributes", {"attribute": attribute})

	for group_index, group in enumerate(expanded):
		group_name = _group_name(group)
		for combo_index, spec in enumerate(input_specs):
			matrix.append(
				"combinations",
				{
					"group_index": group_index,
					"group_name": group_name,
					"side": "Input",
					"item": spec.item,
					"combo_index": combo_index,
					"quantity": spec.quantity,
					"uom": spec.uom,
					"wastage_pct": 0,
				},
			)
		matrix.append(
			"combinations",
			{
				"group_index": group_index,
				"group_name": group_name,
				"side": "Output",
				"item": output_item,
				"combo_index": 0,
				"quantity": output_qty,
				"uom": output_uom,
				"wastage_pct": 0,
			},
		)
		for combo_index, _spec in enumerate(input_specs):
			for attribute, value in _side_values(group, "Input"):
				matrix.append(
					"combination_attributes",
					{
						"group_index": group_index,
						"side": "Input",
						"combo_index": combo_index,
						"attribute": attribute,
						"attribute_value": value,
					},
				)
		for attribute, value in _side_values(group, "Output"):
			matrix.append(
				"combination_attributes",
				{
					"group_index": group_index,
					"side": "Output",
					"combo_index": 0,
					"attribute": attribute,
					"attribute_value": value,
				},
			)
	return matrix


def is_dyeing_process(process_name):
	"""Whether `process_name` is the IPD Settings default Dyeing Process."""
	return bool(process_name) and process_name == frappe.db.get_single_value(
		"SD YRP IPD Settings", "default_dyeing_process"
	)


def is_dyeing_route_declaration(process_name, changes):
	"""Same-value Change rows on the Dyeing Process declare a bypass route, not work."""
	return (
		bool(changes)
		and is_dyeing_process(process_name)
		and all(change.get("from_value") == change.get("to_value") for change in changes)
	)


def _is_noop_change_group(group):
	"""Whether every value changed by this group already equals its output.

	Pins merely constrain the route and do not make an otherwise no-op group
	operational.  A multi-attribute group is skipped only when *all* Change
	entries are no-ops; changing Dia while holding Colour remains real work.
	"""
	changes = [entry for entry in group if entry.get("role") == "Change"]
	return bool(changes) and all(entry.get("from_value") == entry.get("to_value") for entry in changes)


def _add_carry_pins(doc, row, groups):
	"""SAME-ITEM (swap) rows carry the item's OTHER attributes through UNCHANGED
	by default: every IPD item attribute a Change group does not mention gets an
	implicit WILDCARD Pin (blank from -> expanded per derived value), exactly like
	the old dyeing/compacting builders always emitting the sibling attribute.
	Without it an unpinned swap builds combos that cannot mint a variant of a
	multi-attribute item ("Please mention Colour attribute in TT-CLOTH" at WO
	calc). The user never has to say "this attribute doesn't change" — an explicit
	Hold entry only NARROWS the group to one value (mentioned -> no implicit pin).
	Conversion rows are untouched: their input/output attribute sets differ by
	design (Consume/Introduce own the sides)."""
	in_item = row.get("input_item") or doc.item
	out_item = row.get("output_item") or doc.item
	# Same-item AND the IPD's own item: the pins come from doc.item_attributes,
	# which describe the IPD item — pinning the cloth's attributes onto a swap
	# modelled on another item (e.g. a yarn-side Colour swap) would fail matrix
	# validation against that item's own attribute set.
	if in_item != out_item or in_item != doc.item:
		return groups
	attributes = [r.attribute for r in doc.get("item_attributes") or []]
	dependent = doc.get("dependent_attribute")
	carried = []
	for idx, group in groups:
		if any(e.get("role") == "Change" for e in group):
			mentioned = {e.get("attribute") for e in group}
			for attribute in attributes:
				if attribute in mentioned or attribute == dependent:
					continue
				# Appended AFTER the group's own entries so explicit entry order
				# (group_name / side value stamps) is untouched.
				group = [
					*group,
					frappe._dict(
						{
							"mapping_index": idx,
							"attribute": attribute,
							"role": "Pin",
							"from_value": None,
							"to_value": None,
						}
					),
				]
		carried.append((idx, group))
	return carried


def _row_position(doc, row):
	"""The 0-based chain index of `row` among the ordered fabric-process rows
	(matched by its distinct Process). Feeds values_entering's forward walk."""
	target = row.get("fabric_process")
	for index, candidate in enumerate(get_fabric_process_rows(doc)):
		if candidate.get("fabric_process") == target:
			return index
	return 0


def _attribute_sets(expanded):
	"""Ordered (input_attributes, output_attributes) across all groups. Change ->
	both sides; Introduce -> output only; Consume -> input only; Pin -> both sides
	ONLY when it carries a concrete value (a blank/unexpanded wildcard pin
	contributes nothing, matching the old `any(row.get(passthrough_field))` rule)."""
	input_attrs, output_attrs = {}, {}
	for group in expanded:
		for entry in group:
			role = entry.get("role")
			attribute = entry.get("attribute")
			if role == "Change":
				input_attrs.setdefault(attribute)
				output_attrs.setdefault(attribute)
			elif role == "Introduce":
				output_attrs.setdefault(attribute)
			elif role == "Consume":
				input_attrs.setdefault(attribute)
			elif role == "Pin" and entry.get("from_value"):
				input_attrs.setdefault(attribute)
				output_attrs.setdefault(attribute)
	return list(input_attrs), list(output_attrs)


def _side_values(group, side):
	"""The (attribute, value) entries stamped on one side of a group's combo, in
	entry order. Change -> from/to; Introduce -> to (output only, ALWAYS, to match
	knitting's unconditional Dia stamp); Consume -> from (input only — the mirror
	of Introduce); Pin -> the pinned value (both sides) when concrete, else
	dropped."""
	values = []
	for entry in group:
		role = entry.get("role")
		if role == "Change":
			values.append(
				(
					entry.get("attribute"),
					entry.get("from_value") if side == "Input" else entry.get("to_value"),
				)
			)
		elif role == "Introduce":
			if side == "Output":
				values.append((entry.get("attribute"), entry.get("to_value")))
		elif role == "Consume":
			if side == "Input":
				values.append((entry.get("attribute"), entry.get("from_value")))
		elif role == "Pin":
			pin = entry.get("from_value")
			if pin:
				values.append((entry.get("attribute"), pin))
	return values


def _group_name(group):
	"""Preserve the classic matrix labels: swap -> "from -> to" (pin-prefixed
	"pin: from -> to"); conversion introduce -> the introduced value(s). Groups
	WITHOUT a Change: Consume+Introduce -> "consumed value(s) -> introduced
	value(s)" (the cross-item correspondence); Consume-only (dropped attribute)
	-> the consumed value(s). Groups WITH a Change keep the classic label."""
	changes = [e for e in group if e.get("role") == "Change"]
	introduces = [e for e in group if e.get("role") == "Introduce"]
	consumes = [e for e in group if e.get("role") == "Consume"]
	pins = [e.get("from_value") for e in group if e.get("role") == "Pin" and e.get("from_value")]
	if changes:
		froms = [e.get("from_value") for e in changes]
		tos = [e.get("to_value") for e in changes]
		core = (
			f"{froms[0]} -> {tos[0]}"
			if len(changes) == 1
			else " · ".join(map(str, froms)) + " -> " + " · ".join(map(str, tos))
		)
	elif consumes and introduces:
		core = (
			" · ".join(str(e.get("from_value")) for e in consumes)
			+ " -> "
			+ " · ".join(str(e.get("to_value")) for e in introduces)
		)
	elif consumes:
		froms = [e.get("from_value") for e in consumes]
		core = froms[0] if len(consumes) == 1 else " · ".join(map(str, froms))
	elif introduces:
		tos = [e.get("to_value") for e in introduces]
		core = tos[0] if len(introduces) == 1 else " · ".join(map(str, tos))
	else:
		core = None
	if pins:
		prefix = pins[0] if len(pins) == 1 else " · ".join(map(str, pins))
		core = f"{prefix}: {core}" if core else prefix
	return core


def _is_wildcard_pin(entry):
	return entry.get("role") == "Pin" and not entry.get("from_value")


def _change_from_key(group):
	return tuple(
		sorted(e.get("from_value") for e in group if e.get("role") == "Change" and e.get("from_value"))
	)


def _expand_mapping_indexes(doc, position, groups):
	"""Expand wildcard Pin groups into concrete ones, mirroring the classic
	_expand_wildcard_rows: concrete groups first, then each wildcard group cloned
	per derived value of its blank-from Pin(s) (cross-product for several), while
	EXCLUDING (pin_value, change_from) keys a concrete group already covers — a
	specific mapping always wins over applies-to-all. No derivable values -> the
	wildcard group passes through unchanged (its blank pin is dropped at emit)."""
	import itertools

	concrete, wildcard = [], []
	for _idx, group in groups:
		(wildcard if any(_is_wildcard_pin(e) for e in group) else concrete).append(group)
	if not wildcard:
		return concrete

	covered = set()
	for group in concrete:
		change_from = _change_from_key(group)
		for entry in group:
			if entry.get("role") == "Pin" and entry.get("from_value"):
				covered.add((entry.get("attribute"), entry.get("from_value"), change_from))

	expanded = list(concrete)
	for group in wildcard:
		wild_attrs = [e.get("attribute") for e in group if _is_wildcard_pin(e)]
		value_lists = [values_entering(doc, position, attribute) for attribute in wild_attrs]
		if not all(value_lists):
			# nothing derivable for at least one wildcard attr -> pass through
			expanded.append(group)
			continue
		change_from = _change_from_key(group)
		for combo in itertools.product(*value_lists):
			# NOTE: specific-beats-wildcard dedup only handles the single-wildcard
			# case. On a 3+-attribute IPD, _add_carry_pins can inject >=2 implicit
			# wildcard pins into one Change group and a concrete explicitly-held
			# sibling would then be DUPLICATED by this cross-product (same input
			# combo in two groups). Unreachable with Dia/Colour data — extend the
			# covered-key to tuples before a third fabric attribute arrives.
			if len(wild_attrs) == 1 and (wild_attrs[0], combo[0], change_from) in covered:
				continue
			expanded.append(_clone_group(group, dict(zip(wild_attrs, combo, strict=False))))
	return expanded


def _clone_group(group, assignment):
	"""Clone a mapping group, stamping each wildcard Pin's blank value with its
	assigned concrete value. Preserves the frappe._dict clone quirk: on a
	frappe._dict `row.as_dict` is a MISSING KEY (None) so hasattr() lies — branch
	on the real type instead."""
	clones = []
	for entry in group:
		clone = frappe._dict(dict(entry) if isinstance(entry, dict) else entry.as_dict())
		if _is_wildcard_pin(entry) and clone.get("attribute") in assignment:
			value = assignment[clone["attribute"]]
			clone["from_value"] = value
			clone["to_value"] = value
		clones.append(clone)
	return clones
