import { formatDate } from "@/components/list/format"
import { getStatusColor } from "@/config/status"

const DOCTYPE = "YRP Sales Order"

export function getOrderFields(doc, { groups }) {
	return [
		{ label: "Order", value: doc.name, strong: true },
		{ label: "Status", type: "status", value: doc.essdee_status, color: getStatusColor(DOCTYPE, doc.essdee_status) },
		{ label: "Customer", type: "customer", value: doc.customer, customerLabel: doc.customer_name },
		{ label: "Order Date", type: "date", value: doc.transaction_date },
		{ label: "Order Type", value: doc.order_type },
		{ label: "Price List", value: doc.selling_price_list },
		{ label: "Transport", value: doc.transport || doc.transport_1 },
		{ label: "UOM", value: getOrderUom(groups) },
	]
}

/** Fusion shows the order's own unit ("Box"); lines in different units read "Mixed". */
export function getOrderUom(groups) {
	const uoms = [...new Set(groups.map((group) => group.uom))]
	return uoms.length > 1 ? "Mixed" : (uoms[0] ?? "")
}

export function getOrderInfo(doc) {
	return [
		{ label: "Order Sheet No.", value: String(doc.order_sheet_no ?? 0) },
		{ label: "Retail Order", value: doc.retail_order },
		{ label: "Retail Order Summary", value: doc.retail_order_summary },
		{ label: "Combo Order", value: doc.is_combo_order ? "Yes" : "No" },
		{ label: "Combo", value: doc.combo },
		{ label: "Agent Projection", value: doc.agent_projection },
		{ label: "Sales Person", value: doc.sales_person_name || doc.sales_person },
		{ label: "Alternate Transport", value: doc.transport_1 },
		{ label: "Commitment Level", value: doc.commitment_level_label },
		{ label: "Commitment Date", value: doc.commitment_date ? formatDate(doc.commitment_date) : null },
		{ label: "Commitment Amount", value: doc.commitment_amount },
	]
}

/** Fusion Proceed Order / Close Order: a Draft, the policy, and the server's `can_approve_draft`
 * (the commitment tracker's approvers, or the submit policy for an editor draft). */
export function canActOnDraft(doc, key, can) {
	return doc.docstatus === 0 && Boolean(doc.can_approve_draft) && can(key)
}

export function hasOriginal(doc) {
	return [1, 2].includes(doc.docstatus) && Boolean(doc.grid?.groups?.length)
}

/** Fusion detail footer: Edit Order for editors, else Edit Comment for comment-only roles, on open orders (server `is_open`). */
export function getEditActions(doc, can) {
	if (!doc.is_open) return { edit: false, comment: false }
	const edit = can("components.orderActions.edit")
	return { edit, comment: !edit && can("components.orderActions.editComment") }
}

/** Fusion Make Picklist: submitted open orders with pending lines, for picklist roles. */
export function canPicklist(doc, pendingGroups, can) {
	return doc.docstatus === 1 && Boolean(doc.is_open) && pendingGroups.length > 0 && can("components.orderActions.picklist")
}

/** Fusion Close Selected Items: as Make Picklist, for the close-lines policy. */
export function canCloseLines(doc, pendingGroups, can) {
	return doc.docstatus === 1 && Boolean(doc.is_open) && pendingGroups.length > 0 && can("components.orderActions.closeLines")
}

/** The shared grid displays a ratio; each section retains its own multiplier and full total. */
export function orderSection(grid, set) {
	const original = set === "original"
	return { ...grid, groups: grid.groups.filter((group) => original || Object.values(group[set] ?? {}).some(Number)).map((group) => ({
		...group,
		dispatch_detail: group.dispatch_detail || "---",
		qty: original ? group.base_qty : group[`${set}_base`],
		multiplier: original ? group.multiplier : group[`${set}_multiplier`],
		full_total: Object.values(original ? group.qty : group[set] ?? {}).reduce((sum, value) => sum + Number(value || 0), 0),
	})) }
}
