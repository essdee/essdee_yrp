import { getSlotLabel, SIZE_SLOTS } from "@/components/detail/grid/grid"
import { formatCurrency } from "@/components/list/format"

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100
const sum = (rows, read) => rows.reduce((total, row) => total + (Number(read(row)) || 0), 0)

/** Fusion metaFields: only the facts the entry has. */
export function getFields(detail) {
	const fields = [
		{ label: "Customer", value: detail.customer, type: "customer", customerLabel: detail.customer_name, icon: "bank" },
		{ label: "Sales Partner", value: detail.sales_partner },
		{ label: "City", value: detail.city },
		{ label: "Type", value: detail.type },
		{ label: "Customer Receipt Type", value: detail.customer_receipt_type },
		{ label: "Received", value: detail.received_date, type: "datetime", icon: "calendar" },
		{ label: "Opened", value: detail.opened_at, type: "datetime", icon: "calendar" },
		{ label: "Verified By", value: detail.verified_by },
		{ label: "Transport", value: detail.transport, icon: "truck" },
		{ label: "Warehouse", type: "link", doctype: "Warehouse", value: detail.warehouse, icon: "mapPin" },
		{ label: "LR Number", value: detail.lr_number, icon: "fileText" },
		{ label: "LR Date", value: detail.lr_date, type: "date" },
		{ label: "LR Amount", value: detail.lr_amount ? formatCurrency(detail.lr_amount) : null },
		{ label: "E-Way Bill No", value: detail.ewaybill_no },
		{ label: "No of Cartons", value: detail.no_of_cartons },
		{ label: "Customer Doc No", value: detail.customer_doc_no },
		{ label: "Customer Doc Date", value: detail.customer_doc_date, type: "date" },
		{ label: "Credit Note", value: detail.credit_note, icon: "fileText" },
	]
	return fields.filter((field) => field.value)
}

/** Fusion buildSplitGroups: one priced group per item size and UOM over its dispatch rows, with the
 * billing-UOM unit rate the rows average to (value / billing quantity). */
export function getPriceGroups(lineItems = []) {
	const groups = new Map()
	for (const line of lineItems) {
		const key = `${line.item_variant}__${line.uom}`
		if (!groups.has(key)) {
			groups.set(key, { key, item_variant: line.item_variant, product: line.product, product_name: line.product_name, size: line.size, uom: line.uom, quantity: 0, billing_qty: 0, value: 0 })
		}
		const group = groups.get(key)
		group.quantity += Number(line.quantity) || 0
		group.billing_qty += (Number(line.quantity) || 0) * (Number(line.billing_factor) || 1)
		group.value += (Number(line.quantity) || 0) * (Number(line.rate) || 0)
	}
	return [...groups.values()].map((group) => ({ ...group, unit_rate: group.billing_qty ? round2(group.value / group.billing_qty) : 0 }))
}

/** A group whose shown rate the user changed; untouched groups keep their exact rows. */
export function isChanged(group, rates) {
	const rate = rates[group.key]
	return rate !== undefined && rate !== "" && Number(rate) !== group.unit_rate
}

/** An edited group's rate over its billing quantity, an untouched group's own value (its shown rate is rounded). */
export function getGroupAmount(group, rates) {
	return isChanged(group, rates) ? Number(rates[group.key]) * group.billing_qty : group.value
}

/** Fusion Size-wise Rates: one row per item and one rate cell per size slot it holds; a cell carries the
 * price group keys (one per UOM) its rate sets. Null when a priced line has no size slot (plain items). */
export function getRateRows(grid, groups) {
	const keys = new Map()
	for (const group of groups) {
		const id = `${group.product}\u0000${group.size}`
		keys.set(id, [...(keys.get(id) ?? []), group.key])
	}
	const rows = new Map()
	for (const group of grid?.groups ?? []) {
		if (rows.has(group.product)) continue
		const cells = SIZE_SLOTS.map((slot) => {
			const label = getSlotLabel(grid.size_types, group.size_type, slot)
			return (label && keys.get(`${group.product}\u0000${label}`)) || null
		})
		rows.set(group.product, { product: group.product, product_name: group.product_name, size_type: group.size_type, cells })
	}
	const covered = new Set([...rows.values()].flatMap((row) => row.cells.flat().filter(Boolean)))
	return groups.every((group) => covered.has(group.key)) ? [...rows.values()] : null
}

/** Fusion estimatedCnValue / Final / Total while editing. */
export function getEstimate(groups, rates, deductions, taxAmount) {
	const cnValue = sum(groups, (group) => getGroupAmount(group, rates))
	const totalDeductions = sum(deductions, (row) => row.amount)
	const finalCn = cnValue - totalDeductions
	return { cnValue, totalDeductions, finalCn, total: finalCn + (Number(taxAmount) || 0) }
}

/** Fusion allPricesSet: every group carries a rate of zero or more. */
export function hasAllRates(groups, rates) {
	return groups.every((group) => {
		const rate = rates[group.key] ?? group.unit_rate
		return rate !== "" && rate !== null && Number(rate) >= 0
	})
}

/** The rates Save Prices sends: one billing-UOM rate per edited item size and UOM, so saving deductions
 * alone never re-prices rows at a rounded rate. */
export function toRates(groups, rates) {
	return groups.filter((group) => isChanged(group, rates)).map((group) => ({ item_variant: group.item_variant, uom: group.uom, rate: Number(rates[group.key]) || 0 }))
}

/** "- ₹20.00" for a deduction, "+ ₹20.00" for an addition (Fusion's signed deduction lines). */
export function signedAmount(amount) {
	const value = Number(amount) || 0
	return `${value > 0 ? "- " : "+ "}${formatCurrency(Math.abs(value))}`
}

/** Fusion ChecklistDialog totals. */
export function getChecklistTotals(detail, form, customRows) {
	const finalCnValue = detail.final_cn_value ?? detail.cn_value ?? 0
	const taxAmount = Number(form.checklist_tax_amount) || detail.cn_total_taxes || 0
	const grandTotal = detail.cn_grand_total || finalCnValue + taxAmount
	const customTotal = sum(customRows, (row) => row.amount)
	return {
		itemsTotal: detail.cn_value || 0,
		finalCnValue,
		taxAmount,
		grandTotal,
		totalDeductions: sum(detail.deductions ?? [], (row) => row.amount) + customTotal,
		difference: (Number(form.checklist_party_bill_value) || 0) - grandTotal,
	}
}

export function parseCustomRows(raw) {
	try {
		const rows = JSON.parse(raw || "[]")
		return Array.isArray(rows) ? rows : []
	} catch {
		return []
	}
}

/** Fusion confirm dialogs and toasts for the footer actions, word for word. */
export function getConfirm(action, detail) {
	const name = detail.name
	const confirms = {
		verify: { title: "Verify Return Goods", message: `Verify ${name}? This will mark it Verified.`, success: ["Verified", `${name} has been verified`] },
		submitForApproval: {
			title: "Submit for Approval",
			message: `Submit ${name} for approval? Ensure all prices are set correctly.`,
			success: ["Submitted", `${name} submitted for approval`],
		},
		revertApproval: {
			title: "Revert Approval",
			message: `Revert ${name} from Approved back to Verified? This will allow re-editing prices and deductions.`,
			success: ["Reverted", `${name} reverted to Verified status`],
		},
		createPS: {
			title: "Generate Return Packing Slip",
			message: `Raise the Return Packing Slip for ${name}? Choose Credit Note or Journal Entry as the settlement on the Packing Slip afterwards.`,
			success: ["PS Created", `Return packing slip created for ${name}`],
		},
		cancelReturnPS: {
			title: "Cancel Return Packing Slip",
			message: `Cancel Return PS "${detail.return_packing_slip}"? This will revert ${name} to Approved status.`,
			danger: true,
			success: ["PS Cancelled", `Return PS cancelled for ${name}`],
		},
		cancelExchangePS: {
			title: "Cancel Exchange Packing Slip",
			message: detail.exchange_ps_invoice_no
				? `This will first cancel the invoice (${detail.exchange_ps_invoice_no}) and then cancel Exchange PS "${detail.exchange_packing_slip}". Continue?`
				: `Cancel Exchange PS "${detail.exchange_packing_slip}"?`,
			danger: true,
			success: ["PS Cancelled", `Exchange PS cancelled for ${name}`],
		},
		submitJE: {
			title: "Submit Journal Entry",
			message: `Submit Journal Entry ${detail.journal_entry} for ${name}?`,
			success: ["Journal Entry", `Journal entry submitted for ${name}`],
			failTitle: "Submit Failed",
		},
	}
	return { failTitle: "Action Failed", ...confirms[action] }
}

/** Keep dispatch provenance in stored row order, including overrides and repeated sizes. */
export function getReturnTotals(detail) {
	const totals = { items: detail.grid?.groups?.length ?? 0, boxes: 0, pieces: 0, boxAmount: 0, pieceAmount: 0 }
	for (const line of detail.line_items ?? []) {
		const box = /^(box|boxes)$/i.test(line.uom)
		totals[box ? "boxes" : "pieces"] += Number(line.quantity) || 0
		totals[box ? "boxAmount" : "pieceAmount"] += (Number(line.quantity) || 0) * (Number(line.rate) || 0)
	}
	return totals
}
