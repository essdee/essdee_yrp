from collections import defaultdict, deque

import frappe
from frappe.utils import flt

from essdee_yrp.valuation_tree.graph import LEAF_STAGES

CLOTH_GROUP_TOKENS = ("cloth", "yarn", "fabric")
GARMENT_GROUPS = frozenset({"Products", "M_Products", "Semi-Finished Goods", "Garment", "Other Products"})
PIECE_UOMS = frozenset({"pieces", "piece", "pcs", "nos", "no", "unit", "units"})
PANEL_BALANCE_MIN_RATIO = 0.9
LINE_SPECS = (
	("cloth", "Cloth"),
	("cmt", "CMT"),
	("trims", "Trims"),
	("packing_materials", "Packing materials"),
	("not_assigned", "Not assigned"),
)
SUM_TOLERANCE = 1e-4


def map_budget_lines(sheet, trims_rows=None):
	"""Map one Lotwise Item Profit row (and its trims child rows) to Cloth, CMT, Trims, Packing materials and Total."""
	qty = flt(sheet.get("total_qty"))
	cloth = flt(sheet.get("total_cloth_value")) / qty if qty > 0 else None
	base_cmt = flt(sheet.get("total_cmt"))
	trims_total = flt(sheet.get("trims_total"))
	packing_materials = flt(sheet.get("packing_materials_total"))

	print_rows = [
		{"name": (row.get("costing_name") or "").strip(), "cost": flt(row.get("cost"))}
		for row in (trims_rows or [])
		if "print" in (row.get("costing_name") or "").lower() and flt(row.get("cost"))
	]
	print_total = sum(row["cost"] for row in print_rows)

	cmt = base_cmt + print_total
	# Keep any difference between trims child rows and trims_total inside Trims so total never changes.
	trims = trims_total - print_total
	total = cloth + cmt + trims + packing_materials if cloth is not None else None
	return {
		"cloth": cloth,
		"cmt": cmt,
		"trims": trims,
		"packing_materials": packing_materials,
		"total": total,
		"base_cmt": base_cmt,
		"print_in_trims": print_total,
		"print_rows": print_rows,
		"trims_total": trims_total,
		"packing_materials_total": packing_materials,
	}


def get_lot_budget(lot):
	"""Latest active Cutting Qty Lotwise Item Profit for `lot`, or None when none exists."""
	rows = frappe.get_all(
		"SD YRP Lotwise Item Profit",
		filters={"lot": lot, "lot_costing_type": "Cutting Qty", "disabled": 0},
		fields=[
			"name",
			"lot",
			"lot_costing_type",
			"creation",
			"total_qty",
			"total_cloth_value",
			"total_cmt",
			"trims_total",
			"packing_materials_total",
		],
		order_by="creation desc, name desc",
		limit=1,
	)
	if not rows:
		return None
	row = rows[0]
	trims_rows = frappe.get_all(
		"SD YRP Lotwise Item Profit Breakup",
		filters={"parent": row.name, "parenttype": "SD YRP Lotwise Item Profit", "parentfield": "trims"},
		fields=["costing_name", "cost"],
		order_by="idx asc",
	)
	return {
		"sheet": {
			"name": row.name,
			"lot_costing_type": row.lot_costing_type,
			"creation": str(row.creation or ""),
			"total_qty": flt(row.total_qty),
			"total_cloth_value": flt(row.total_cloth_value),
			"total_cmt": flt(row.total_cmt),
			"trims_total": flt(row.trims_total),
			"packing_materials_total": flt(row.packing_materials_total),
		},
		"lines": map_budget_lines(row, trims_rows),
	}


def get_ipd_piece_spec(ipd_name):
	"""Load panel-per-piece and set-part metadata for an IPD, or None if absent."""
	if not ipd_name or not frappe.db.exists("YRP Item Production Detail", ipd_name):
		return None
	ipd = frappe.db.get_value(
		"YRP Item Production Detail",
		ipd_name,
		["is_set_item", "stiching_attribute", "set_item_attribute"],
		as_dict=True,
	)
	if not ipd:
		return None
	rows = frappe.get_all(
		"SD YRP Stiching Item Detail",
		filters={"parent": ipd_name, "parenttype": "YRP Item Production Detail"},
		fields=["stiching_attribute_value", "quantity", "set_item_attribute_value"],
		order_by="idx asc",
	)
	iav_ids = {
		val
		for row in rows
		for val in (row.stiching_attribute_value, row.set_item_attribute_value)
		if val
	}
	iav_names = (
		dict(
			frappe.get_all(
				"YRP Item Attribute Value",
				filters={"name": ["in", list(iav_ids)]},
				fields=["name", "attribute_value"],
				as_list=True,
			)
		)
		if iav_ids
		else {}
	)
	panels = {}
	panel_parts = {}
	set_parts = set()
	for row in rows:
		panel_name = iav_names.get(row.stiching_attribute_value) or row.stiching_attribute_value
		if panel_name and flt(row.quantity) > 0:
			panels[panel_name] = flt(row.quantity)
		if ipd.is_set_item and row.set_item_attribute_value:
			part_name = iav_names.get(row.set_item_attribute_value) or row.set_item_attribute_value
			if part_name:
				set_parts.add(part_name)
				if panel_name:
					panel_parts[panel_name] = part_name
	return {
		"is_set_item": bool(ipd.is_set_item),
		"panel_attr": ipd.stiching_attribute or "",
		"set_attr": ipd.set_item_attribute if ipd.is_set_item else "",
		"panels": panels,
		"panel_parts": panel_parts,
		"set_parts": sorted(set_parts),
	}


def _load_variant_attrs(items):
	if not items:
		return {}
	rows = frappe.get_all(
		"Item Variant Attribute",
		filters={"parent": ["in", list(items)]},
		fields=["parent", "attribute", "attribute_value"],
	)
	out = defaultdict(dict)
	for row in rows:
		out[row.parent][row.attribute] = row.attribute_value
	return dict(out)


def _load_uom_factors(items):
	if not items:
		return {}
	rows = frappe.get_all(
		"UOM Conversion Detail",
		filters={"parent": ["in", list(items)]},
		fields=["parent", "uom", "conversion_factor"],
	)
	out = defaultdict(dict)
	for row in rows:
		out[row.parent][row.uom] = flt(row.conversion_factor)
	return dict(out)


def is_cloth_item(node):
	group = (node.get("item_group") or "").lower()
	return any(token in group for token in CLOTH_GROUP_TOKENS)


def is_garment_item(node, reader, lot_item):
	item = node.get("item") or ""
	template = reader.item(item).template if reader else item
	if lot_item and (template == lot_item or item == lot_item or item.startswith(f"{lot_item}-")):
		return True
	return (node.get("item_group") or "") in GARMENT_GROUPS


def resolve_finished_pieces(
	nodes,
	reader,
	lot_item,
	stage,
	is_packing,
	ipd_spec=None,
	variant_attrs=None,
	uom_factors=None,
):
	"""Derive finished-piece count for root nodes without guessing; return (qty_or_None, basis, reason)."""
	raw_qty = sum(node["qty"] for node in nodes)
	if is_packing:
		return raw_qty, "", ""

	garment_nodes = [node for node in nodes if is_garment_item(node, reader, lot_item)]
	non_garment_valued = [
		node for node in nodes if not is_garment_item(node, reader, lot_item) and abs(node["value"]) > 1e-6
	]
	if not garment_nodes:
		uoms = ", ".join(sorted({node["uom"] or "units" for node in nodes}))
		return None, "", f"{stage} receipts are cloth or material ({uoms}), not garment pieces."
	if non_garment_valued:
		return None, "", f"{stage} receipts mix garment and non-garment valued items; per-piece count is not reliable."

	items = sorted({node["item"] for node in garment_nodes})
	attrs_map = variant_attrs if variant_attrs is not None else _load_variant_attrs(items)
	uoms_map = uom_factors if uom_factors is not None else None

	piece_qtys = []
	for node in garment_nodes:
		factor = _piece_uom_factor(node, uoms_map, items)
		if factor is None:
			return None, "", f"{stage} receipts are in {node['uom']}, so finished piece count cannot be derived."
		piece_qtys.append((node, node["qty"] * factor))

	panel_attr = (ipd_spec or {}).get("panel_attr") or "Panel"
	has_panel = [panel_attr in attrs_map.get(node["item"], {}) for node, _ in piece_qtys]
	if any(has_panel):
		if not all(has_panel):
			return None, "", f"{stage} receipts mix panel and non-panel items; per-piece count is not reliable."
		return _pieces_from_panels(piece_qtys, attrs_map, ipd_spec, stage)

	return _pieces_from_garments(piece_qtys, attrs_map, ipd_spec, stage)


def _piece_uom_factor(node, uoms_map, all_items):
	uom = (node.get("uom") or "").strip()
	if uom.lower() in PIECE_UOMS:
		return 1.0
	if uoms_map is None:
		uoms_map = _load_uom_factors(all_items)
	item_uoms = uoms_map.get(node["item"], {})
	factor = item_uoms.get(uom)
	pieces_factor = next((val for key, val in item_uoms.items() if key.lower() in PIECE_UOMS and val > 0), None)
	if factor and pieces_factor:
		return factor / pieces_factor
	return None


def _pieces_from_panels(piece_qtys, attrs_map, ipd_spec, stage):
	panels_spec = (ipd_spec or {}).get("panels") or {}
	if not panels_spec:
		return None, "", "IPD panel counts are missing; cannot convert panels to finished pieces."

	panel_attr = (ipd_spec or {}).get("panel_attr") or "Panel"
	is_set = bool((ipd_spec or {}).get("is_set_item"))
	panel_parts = (ipd_spec or {}).get("panel_parts") or {}

	received = defaultdict(float)
	group_received = defaultdict(lambda: defaultdict(float))
	for node, qty in piece_qtys:
		amap = attrs_map.get(node["item"], {})
		panel = amap.get(panel_attr)
		if panel not in panels_spec:
			return None, "", f"Panel '{panel}' is not defined in the IPD; cannot convert panels to finished pieces."
		received[panel] += qty
		# Check colour/size balance within each garment (or per Size across a multi-colour set).
		if is_set:
			gkey = ("set", amap.get("Size", ""))
		else:
			gkey = tuple(sorted((k, v) for k, v in amap.items() if k not in (panel_attr, "Stage")))
		group_received[gkey][panel] += qty

	missing = sorted(set(panels_spec) - set(received))
	if missing:
		return (
			None,
			"",
			f"Only {len(received)} of {len(panels_spec)} IPD panels received at {stage} (missing {', '.join(missing)}); per-piece cost would be incomplete.",
		)

	equiv = {panel: received[panel] / panels_spec[panel] for panel in panels_spec}
	min_p = min(equiv, key=equiv.get)
	max_p = max(equiv, key=equiv.get)
	if equiv[max_p] <= 0 or (equiv[min_p] / equiv[max_p]) < PANEL_BALANCE_MIN_RATIO:
		return (
			None,
			"",
			f"Panels at {stage} are unevenly received ({min_p}: {equiv[min_p]:g} vs {max_p}: {equiv[max_p]:g} pcs); per-piece cost is not reliable yet.",
		)

	if not _groups_balanced(group_received, panels_spec):
		return None, "", f"Panels across sizes or colours at {stage} do not match up yet; per-piece cost is not reliable."

	total_panels = sum(received.values())
	panels_per_piece = sum(panels_spec.values())
	pieces = total_panels / panels_per_piece
	unit_word = "finished sets" if is_set and len(set(panel_parts.values())) >= 2 else "finished pcs"
	basis = f"{pieces:,.0f} {unit_word} ({total_panels:,.0f} panels ÷ {panels_per_piece:g} panels/pc)"
	return pieces, basis, ""


def _groups_balanced(group_received, panels_spec):
	"""Verify panels also match within each size/colour group so opposing partial receipts cannot cancel out."""
	total_panels = sum(sum(g.values()) for g in group_received.values())
	if total_panels <= 0:
		return False
	panels_per_piece = sum(panels_spec.values())
	unmatched_panels = 0.0
	for panel_map in group_received.values():
		g_total = sum(panel_map.values())
		g_pieces = g_total / panels_per_piece
		for panel, per_pc in panels_spec.items():
			expected = g_pieces * per_pc
			unmatched_panels += abs(panel_map.get(panel, 0.0) - expected)
	return (unmatched_panels / total_panels) <= (1.0 - PANEL_BALANCE_MIN_RATIO) * 2


def _pieces_from_garments(piece_qtys, attrs_map, ipd_spec, stage):
	is_set = bool((ipd_spec or {}).get("is_set_item"))
	set_attr = (ipd_spec or {}).get("set_attr") or ""
	set_parts = (ipd_spec or {}).get("set_parts") or []

	if is_set and set_attr and len(set_parts) >= 2:
		has_part = [set_attr in attrs_map.get(node["item"], {}) for node, _ in piece_qtys]
		if any(has_part):
			if not all(has_part):
				return None, "", f"{stage} receipts mix set parts and full sets; per-piece count is not reliable."
			by_part = defaultdict(float)
			for node, qty in piece_qtys:
				part = attrs_map[node["item"]][set_attr]
				if part not in set_parts:
					return None, "", f"Set part '{part}' is not defined in the IPD; per-piece count is not reliable."
				by_part[part] += qty
			missing = sorted(set(set_parts) - set(by_part))
			if missing:
				return (
					None,
					"",
					f"Only {len(by_part)} of {len(set_parts)} set parts received at {stage} (missing {', '.join(missing)}); per-piece cost would be incomplete.",
				)
			lo, hi = min(by_part.values()), max(by_part.values())
			if hi <= 0 or (lo / hi) < PANEL_BALANCE_MIN_RATIO:
				return None, "", f"Set parts at {stage} are unevenly received; per-piece cost is not reliable yet."
			total_parts = sum(by_part.values())
			sets = total_parts / len(set_parts)
			basis = f"{sets:,.0f} finished sets ({total_parts:,.0f} part pcs ÷ {len(set_parts)} parts/set)"
			return sets, basis, ""

	total_pcs = sum(qty for _, qty in piece_qtys)
	basis = f"{total_pcs:,.0f} pcs at {stage}"
	return total_pcs, basis, ""


def _load_packing_processes(graph):
	"""Batch-load which production process names in `graph` have YRP Process.includes_packing ticked."""
	processes = sorted(
		{
			node["stage"]
			for node in graph.nodes.values()
			if node.get("kind") == "production" and node.get("stage")
		}
	)
	if not processes:
		return set()
	return set(
		frappe.get_all(
			"YRP Process",
			filters={"name": ["in", processes], "includes_packing": 1},
			pluck="name",
		)
	)


def build_budget_actuals(
	graph,
	reader,
	lot_item,
	root_names,
	is_packing,
	root_stage="",
	ipd=None,
	ipd_spec=None,
	variant_attrs=None,
	uom_factors=None,
	packing_processes=None,
):
	"""Split a ValuationGraph (at packing or any earlier stage) into Cloth, CMT, Trims, Packing materials and Not assigned."""
	nodes = [graph.nodes[name] for name in root_names]
	stage = root_stage or nodes[0]["stage"]
	ledger = sum(node["value"] for node in nodes)
	raw_qty = sum(node["qty"] for node in nodes)
	resolved_ipd_spec = ipd_spec if ipd_spec is not None else (get_ipd_piece_spec(ipd) if not is_packing and ipd else None)

	pieces, piece_basis, piece_reason = resolve_finished_pieces(
		nodes,
		reader,
		lot_item,
		stage,
		is_packing,
		ipd_spec=resolved_ipd_spec,
		variant_attrs=variant_attrs,
		uom_factors=uom_factors,
	)

	collector = _ActualCollector(graph, reader, lot_item, packing_processes=packing_processes)
	collector.collect(root_names)
	lines = collector.finalize(ledger)
	return {
		"available": True,
		"is_packing": bool(is_packing),
		"stage": stage,
		"qty": round(pieces, 6) if pieces is not None else None,
		"raw_qty": round(raw_qty, 6),
		"uom": "Pieces" if pieces is not None else nodes[0]["uom"],
		"piece_basis": piece_basis,
		"piece_reason": piece_reason,
		"ledger_value": round(ledger, 6),
		"lines": lines,
	}


class _ActualCollector:
	"""DAG weight-accumulating traversal partitioning every ValuationGraph contribution into the five lines."""

	def __init__(self, graph, reader, lot_item, packing_processes=None):
		self.graph = graph
		self.reader = reader
		self.lot_item = lot_item
		self.packing_processes = (
			set(packing_processes) if packing_processes is not None else _load_packing_processes(graph)
		)
		self.entries = {key: {} for key, _ in LINE_SPECS}
		self.has_reco_cloth = False

	def template_of(self, item):
		return self.reader.item(item).template if self.reader else item

	def _accessory_line(self, consumer_stage):
		return "packing_materials" if consumer_stage in self.packing_processes else "trims"

	def _is_consuming_wo_node(self, node):
		"""True for a non-accessory Work Order production node that owns the consuming stage for its inputs."""
		if node.get("kind") != "production":
			return False
		if self.graph.is_accessory(node["item"]):
			return False
		voucher_type = node.get("voucher_type") or ""
		if voucher_type == "YRP Work Order":
			return True
		if voucher_type == "YRP Goods Received Note":
			return (node.get("against") or "") in ("", "YRP Work Order")
		return False

	def _issue_voucher_type(self, edge):
		issue = edge.get("issue") if edge else None
		if not issue or not self.reader or not hasattr(self.reader, "sle"):
			return ""
		return self.reader.sle(issue).get("voucher_type") or ""

	def add(self, line_key, entry_key, name, note, value, order_hint=""):
		if not value:
			return
		bucket = self.entries[line_key]
		if entry_key not in bucket:
			bucket[entry_key] = {"name": name, "note": note, "total": 0.0, "order": order_hint}
		bucket[entry_key]["total"] += value

	def _reachable_non_wo(self, root_names):
		seen = set()
		stack = list(root_names)
		while stack:
			node_id = stack.pop()
			if node_id in seen:
				continue
			seen.add(node_id)
			for child in self.graph.nodes[node_id]["children"]:
				if child["link"] != "wo_close" and child["id"] not in seen:
					stack.append(child["id"])
		return seen

	def collect(self, root_names):
		"""Accumulate path weights in topological order so every node is processed once."""
		reachable = self._reachable_non_wo(root_names)
		in_degree = dict.fromkeys(reachable, 0)
		for node_id in reachable:
			for child in self.graph.nodes[node_id]["children"]:
				if child["link"] != "wo_close" and child["id"] in reachable:
					in_degree[child["id"]] += 1

		node_weight = defaultdict(float)
		consumed_weights = defaultdict(lambda: defaultdict(float))
		for name in root_names:
			node_weight[name] += 1.0
			consumed_weights[name][""] += 1.0

		queue = deque(node_id for node_id, deg in in_degree.items() if deg == 0)
		visited = 0
		while queue:
			node_id = queue.popleft()
			visited += 1
			weight = node_weight[node_id]
			node = self.graph.nodes[node_id]
			if weight:
				self._collect_node(node, weight, consumed_weights[node_id])
			is_consumer = self._is_consuming_wo_node(node)
			for child in node["children"]:
				child_weight = weight * child["fraction"]
				if child["link"] == "wo_close":
					if child_weight:
						wo_consumers = (
							{node["stage"]: child_weight}
							if is_consumer
							else {
								stage: cw * child["fraction"]
								for stage, cw in consumed_weights[node_id].items()
								if cw
							}
						)
						self._collect_wo_close(node, self.graph.nodes[child["id"]], child_weight, child, wo_consumers)
				else:
					cid = child["id"]
					if child_weight:
						node_weight[cid] += child_weight
						if is_consumer:
							consumed_weights[cid][node["stage"]] += child_weight
						else:
							for consumer_stage, cw in consumed_weights[node_id].items():
								if cw:
									consumed_weights[cid][consumer_stage] += cw * child["fraction"]
					in_degree[cid] -= 1
					if in_degree[cid] == 0:
						queue.append(cid)

		if visited != len(reachable):
			frappe.throw(
				f"Valuation graph contains an unexpected cycle ({visited} of {len(reachable)} nodes visited)."
			)

	def _collect_node(self, node, weight, by_consumer):
		own = node["own"]
		stage = node["stage"]
		posting = node.get("posting") or ""
		template = self.template_of(node["item"])
		cloth = is_cloth_item(node)
		garment = is_garment_item(node, self.reader, self.lot_item)
		accessory = self.graph.is_accessory(node["item"])

		for consumed_by, consumer_weight in by_consumer.items():
			if consumer_weight:
				self._add_material_and_accessories(node, own, consumer_weight, consumed_by, template, cloth, posting)
		self._add_process_and_adjustments(node, own, weight, by_consumer, template, cloth, garment, accessory, stage, posting)
		self._add_unattributed(node, own, weight, template, cloth, stage, posting)

	def _add_material_and_accessories(self, node, own, weight, consumed_by, template, cloth, posting):
		rounding_cat = node["info"].get("rounding_category", "process")
		mat_val = own.get("material", 0.0) + (own.get("rounding", 0.0) if rounding_cat == "material" else 0.0)
		if mat_val:
			group = node["item_group"] or "Material"
			if cloth:
				note = f"via {consumed_by}" if consumed_by else node["voucher_type"]
				self.add("cloth", ("mat", group, template), f"{group} — {template}", note, weight * mat_val, f"02|{posting}")
			else:
				note = "Material Receipt (cannot split)" if node["kind"] == "stock_entry" else node["voucher_type"]
				self.add("not_assigned", ("mat", group, template, node["kind"]), f"{group} — {template}", note, weight * mat_val, f"01|{posting}")

		acc_val = own.get("accessories", 0.0) + (own.get("rounding", 0.0) if rounding_cat == "accessories" else 0.0)
		if acc_val:
			line_key = self._accessory_line(consumed_by)
			note = f"via {consumed_by}" if consumed_by else "Purchased accessory"
			self.add(line_key, ("acc", template, consumed_by), template, note, weight * acc_val, f"01|{template}")

	def _add_process_and_adjustments(self, node, own, weight, by_consumer, template, cloth, garment, accessory, stage, posting):
		rounding_cat = node["info"].get("rounding_category", "process")
		proc_val = (
			own.get("process", 0.0)
			+ own.get("freight", 0.0)
			+ (own.get("rounding", 0.0) if rounding_cat == "process" else 0.0)
		)
		if proc_val:
			if garment:
				self.add("cmt", ("proc", stage), stage, "Process cost", weight * proc_val, f"01|{posting}")
			elif cloth:
				self.add("cloth", ("proc", stage), stage, "Pre-cutting process cost", weight * proc_val, f"03|{posting}")
			elif accessory:
				for consumed_by, consumer_weight in by_consumer.items():
					if not consumer_weight:
						continue
					line_key = self._accessory_line(consumed_by)
					note = f"Accessory process cost (via {consumed_by})" if consumed_by else "Accessory process cost"
					self.add(
						line_key,
						("proc", stage, template, consumed_by),
						f"{stage} — {template}",
						note,
						consumer_weight * proc_val,
						f"02|{posting}",
					)
			else:
				self.add("not_assigned", ("proc", stage), f"{stage} cost", "Unclassified process cost", weight * proc_val, f"05|{posting}")

		pi_val = own.get("pi", 0.0)
		if pi_val:
			if node["kind"] in ("purchase", "stock_entry"):
				if accessory:
					for consumed_by, consumer_weight in by_consumer.items():
						if not consumer_weight:
							continue
						line_key = self._accessory_line(consumed_by)
						note = (
							f"Purchase invoice rate difference (via {consumed_by})"
							if consumed_by
							else "Purchase invoice rate difference"
						)
						self.add(
							line_key,
							("pi", template, consumed_by),
							f"{template} PI adjustment",
							note,
							consumer_weight * pi_val,
							f"03|{template}",
						)
				elif cloth:
					self.add("cloth", ("pi_mat", template), f"{template} PI adjustment", "Purchase invoice rate difference", weight * pi_val, f"04|{posting}")
				else:
					self.add("not_assigned", ("pi", stage, template), f"{template} PI adjustment", "Purchase invoice rate difference", weight * pi_val, f"06|{posting}")
			elif garment:
				self.add("cmt", ("pi", stage), f"{stage} PI adjustment", "Purchase invoice rate difference", weight * pi_val, f"01|{posting}|z")
			elif cloth:
				self.add("cloth", ("pi", stage), f"{stage} PI adjustment", "Purchase invoice rate difference", weight * pi_val, f"03|{posting}|z")
			elif accessory:
				for consumed_by, consumer_weight in by_consumer.items():
					if not consumer_weight:
						continue
					line_key = self._accessory_line(consumed_by)
					note = (
						f"Purchase invoice rate difference (via {consumed_by})"
						if consumed_by
						else "Purchase invoice rate difference"
					)
					self.add(
						line_key,
						("pi", stage, template, consumed_by),
						f"{stage} — {template} PI adjustment",
						note,
						consumer_weight * pi_val,
						f"03|{posting}|z",
					)
			else:
				self.add("not_assigned", ("pi", stage), f"{stage} PI adjustment", "Purchase invoice rate difference", weight * pi_val, f"06|{posting}")

		own_wo = own.get("wo_close", 0.0)
		if own_wo:
			if garment:
				self.add("cmt", ("own_wo", stage), f"{stage} WO close", "Work order close process charge", weight * own_wo, f"01|{posting}|zz")
			elif cloth:
				self.add("cloth", ("own_wo", stage), f"{stage} WO close", "Pre-cutting WO close", weight * own_wo, f"03|{posting}|zz")
			else:
				self.add("not_assigned", ("own_wo", stage), f"{stage} WO close", "Unclassified WO close", weight * own_wo, f"07|{posting}")

	def _add_unattributed(self, node, own, weight, template, cloth, stage, posting):
		leaf_val = own.get("unattributed_leaf", 0.0)
		if leaf_val:
			if node["kind"] == "reconciliation" and cloth:
				self.has_reco_cloth = True
				self.add(
					"cloth",
					("reco", template),
					f"Stock Reconciliation — {template}",
					"Yarn / knitting / dyeing split not available",
					weight * leaf_val,
					f"01|{posting}",
				)
			else:
				label = LEAF_STAGES.get(node["kind"], "Unattributed")
				note = f"via {node['voucher_type']}" if node["voucher_type"] else stage
				self.add("not_assigned", ("leaf", label, template, node["voucher_type"]), f"{label} — {template}", note, weight * leaf_val, f"02|{label}")

		for key, label in (
			("pending", "Pending adjustment"),
			("unexplained", "Unexplained"),
			("inactive_link", "Adjustment via inactive link"),
		):
			val = own.get(key, 0.0)
			if val:
				self.add("not_assigned", ("res", key, stage), f"{label} — {stage}", "", weight * val, f"08|{label}")

	def _collect_wo_close(self, parent_node, child_node, weight, edge=None, wo_consumers=None):
		val = weight * child_node["value"]
		if not val:
			return
		parent_stage = parent_node["stage"]
		posting = parent_node.get("posting") or ""
		child_template = self.template_of(child_node["item"])
		parent_is_cloth = is_cloth_item(parent_node) and not is_garment_item(parent_node, self.reader, self.lot_item)

		if parent_is_cloth:
			self.add("cloth", ("wo", parent_stage, child_template), f"{parent_stage} WO close — {child_template}", "Pre-cutting WO close", val, f"03|{posting}|zz")
		elif self.graph.is_accessory(child_node["item"]):
			issue_vt = self._issue_voucher_type(edge)
			note = "Material issue on WO close" if issue_vt == "YRP Stock Entry" else "Excess accessory consumed on WO close"
			consumers = wo_consumers if wo_consumers is not None else {parent_stage: weight}
			for consumed_by, consumer_weight in consumers.items():
				c_val = consumer_weight * child_node["value"]
				if not c_val:
					continue
				line_key = self._accessory_line(consumed_by)
				self.add(
					line_key,
					("wo", parent_stage, child_template, issue_vt, consumed_by),
					f"{parent_stage} WO close — {child_template}",
					note,
					c_val,
					f"04|{child_template}",
				)
		elif is_cloth_item(child_node):
			self.add("cloth", ("wo", parent_stage, child_template), f"{parent_stage} WO close — {child_template}", "Excess cloth consumed on WO close", val, f"05|{posting}")
		else:
			self.add("not_assigned", ("wo", parent_stage, child_template), f"{parent_stage} WO close — {child_template}", "Mixed / non-cloth item consumed on WO close", val, f"04|{posting}")

	def finalize(self, ledger_value):
		lines = []
		grand_total = 0.0
		for key, label in LINE_SPECS:
			raw_items = [item for item in self.entries[key].values() if abs(item["total"]) > 1e-9]
			if key in ("trims", "packing_materials", "not_assigned"):
				raw_items.sort(key=lambda item: (-abs(item["total"]), item["name"]))
			else:
				raw_items.sort(key=lambda item: (item["order"], -abs(item["total"]), item["name"]))
			total = sum(item["total"] for item in raw_items)
			grand_total += total
			subnote = (
				"Entered via Stock Reconciliation — yarn / knitting / dyeing split is not available."
				if key == "cloth" and self.has_reco_cloth
				else ""
			)
			lines.append(
				{
					"key": key,
					"label": label,
					"total": round(total, 6),
					"subnote": subnote,
					"items": [
						{"name": item["name"], "note": item["note"], "total": round(item["total"], 6)}
						for item in raw_items
					],
				}
			)
		if abs(grand_total - ledger_value) > SUM_TOLERANCE:
			frappe.throw(
				f"Budget actuals total ({grand_total:.6f}) does not match ledger value ({ledger_value:.6f})."
			)
		return lines
