import { describe, expect, it } from "vitest"
import { CUSTOMER_COLUMNS, INVOICE_COLUMNS, VOUCHER_LISTS, fromAgents, getAgentBalance, getAllocated, getAllocationChanges, getAllocationError, getBalance, getCell, getCommissionTiles, getCustomerGroups, getPartnerNames, getPeriodError, getSelectionError, getToday, getUnallocated, getWorkingFields, searchAgents } from "./commission-statement"

const statement = {
	actual_sale: 400000,
	total_commission: 16000,
	allocated_amount: 13000,
	unallocated_amount: 3000,
	settled_amount: 5000,
	sales_partners: [
		{ sales_partner: "P1", partner_name: "Partner One" },
		{ sales_partner: "P2", partner_name: "" },
		{ sales_partner: "P3", partner_name: "Partner Three" },
	],
	agents: [
		{ supplier: "X", supplier_name: "Agent X", actual_sale: 100000, calculated_amount: 5000, allocated_amount: 5000, settled_amount: 5000 },
		{ supplier: "Y", actual_sale: 200000, calculated_amount: 8000, allocated_amount: 8000, settled_amount: 0 },
	],
	customers: [
		{ customer: "C", sales_partner: "P2", customer_name: "Three", supplier: null, actual_sale: 100000, commission_rate: 3, commission_amount: 3000 },
		{ customer: "A", sales_partner: "P1", customer_name: "One", supplier: "X", supplier_name: "Agent X", actual_sale: 100000, commission_rate: 5, commission_amount: 5000 },
	],
}
const cells = (columns, row) => columns.map((column) => getCell(column, row))

describe("commission statement", () => {
	it("needs both dates in order", () => {
		expect(getPeriodError({ from_date: "", to_date: "2026-09-30" })).toBe("Select the from and to dates")
		expect(getPeriodError({ from_date: "2026-10-01", to_date: "2026-09-30" })).toBe("From Date cannot be after To Date")
		expect(getPeriodError({ from_date: "2026-07-01", to_date: "2026-07-01" }, "2026-07-01")).toBe("")
		expect(getPeriodError({ from_date: "2026-07-01", to_date: "2026-07-02" }, "2026-07-01")).toBe("To Date cannot be after today")
		expect(getToday(new Date(2026, 0, 5, 1, 30))).toBe("2026-01-05")
	})

	it("shows the working and the Sales Partner's commission as a whole", () => {
		expect(getWorkingFields(statement).map((item) => item.label)).toEqual(["Sales Invoice Total", "Returns/Credit Note", "Taxes and Charges", "Journal Credit Notes", "Journal Debit Notes", "Excluded Journal Amount", "Actual Sale"])
		expect(getCommissionTiles(statement).map((item) => [item.label, item.value])).toEqual([["Total Commission", "₹16,000.00"], ["Settled", "₹5,000.00"], ["Balance", "₹11,000.00"]])
		expect(getBalance(statement)).toBe(11000)
	})

	it("moves the commission among sales agents within the total", () => {
		const form = fromAgents(statement)
		expect(form).toEqual({ X: 5000, Y: 8000 })
		expect([getAllocated(form), getUnallocated(statement, form), getAllocationChanges(statement, form)]).toEqual([13000, 3000, {}])
		Object.assign(form, { X: 6000.005, Y: 10000 })
		expect([getAllocated(form), getUnallocated(statement, form)]).toEqual([16000.01, -0.01])
		expect(getAllocationError(statement, form)).toBe("Sales agents are allocated ₹0.01 more than the total commission")
		form.X = 6000
		expect([getAllocationError(statement, form), getAllocationChanges(statement, form)]).toEqual(["", { X: 6000, Y: 10000 }])
		expect(getAgentBalance(statement.agents[0], form)).toBe(1000)
		expect(getAllocationError(statement, { X: "", Y: 1 })).toBe("Enter an amount for every sales agent")
		expect(getAllocationError(statement, { X: -1, Y: 1 })).toBe("An amount cannot be negative")
		expect(getAllocationError(statement, { X: 4999.99, Y: 8000 })).toBe("Agent X cannot go below the ₹5,000.00 already settled")
		expect(getAllocationError(statement, { X: 5000, Y: 11000 })).toBe("")
	})

	it("stops a selection of invoices above what the agent is still owed", () => {
		const invoices = [
			{ name: "P1", supplier: "Y", base_net_total: 5000 },
			{ name: "P2", supplier: "Y", base_net_total: 3000.01 },
			{ name: "P3", supplier: "X", base_net_total: 1 },
		]
		expect(getSelectionError(statement, invoices, ["P1"])).toBe("")
		expect(getSelectionError(statement, invoices, ["P1", "P2"])).toBe("Y has ₹8,000.00 left to settle; the selected invoices are ₹8,000.01")
		expect(getSelectionError(statement, invoices, ["P3"])).toContain("Agent X has ₹0.00 left to settle")
	})

	it("lists the customers under each Sales Partner that has any", () => {
		expect(getPartnerNames(statement)).toBe("Partner One, P2, Partner Three")
		expect(getCustomerGroups(statement).map((group) => [group.key, group.name, group.total, group.rows.map((row) => row.customer)])).toEqual([
			["P1", "Partner One", "₹5,000.00", ["A"]],
			["P2", "P2", "₹3,000.00", ["C"]],
		])
	})

	it("offers only the statement's sales agents in the Sales Agent link", () => {
		expect(searchAgents(statement)).toEqual([{ value: "X", label: "Agent X", description: "X" }, { value: "Y", label: "Y", description: "Y" }])
		expect(searchAgents(statement, " agent ").map((option) => option.value)).toEqual(["X"])
		expect(searchAgents(statement, "nobody")).toEqual([])
	})

	it("formats every cell of every table from its row", () => {
		const voucher = { posting_date: "2026-08-15", voucher_no: "INV-1", url: "/desk/sales-invoice/INV-1", customer_name: "One", accounts: "", grand_total: -105000, tax_amount: -5000, excluded_amount: 0, amount: -100000 }
		const journal = { posting_date: "2026-08-20", voucher_no: "JV-1", customer_name: "One", accounts: "Scheme", grand_total: -1000, excluded_amount: 300, amount: -700 }
		const [invoices, journals] = VOUCHER_LISTS
		const invoice = { posting_date: "2026-10-05", name: "PINV-1", supplier: "X", supplier_name: "Agent X", base_grand_total: 5900, base_net_total: 5000, returned_amount: 1500 }
		expect(cells(CUSTOMER_COLUMNS, statement.customers[1])).toEqual(["One", "Agent X", "₹1,00,000.00", "5%", "₹5,000.00"])
		expect(cells(CUSTOMER_COLUMNS, statement.customers[0])).toEqual(["Three", "-", "₹1,00,000.00", "3%", "₹3,000.00"])
		expect(INVOICE_COLUMNS[1].href({ ...invoice, url: "/desk/purchase-invoice/PINV-1" })).toBe("/desk/purchase-invoice/PINV-1")
		expect(cells(INVOICE_COLUMNS, invoice)).toEqual(["05-10-2026", "PINV-1", "Agent X", "₹5,900.00", "₹5,000.00", "₹1,500.00"])
		expect(invoices.columns.map((column) => column.label)).toEqual(["Date", "Voucher", "Customer", "Type", "Amount", "Taxes and Charges"])
		expect(cells(invoices.columns, voucher)).toEqual(["15-08-2026", "INV-1", "One", "Return", "₹1,05,000.00", "₹5,000.00"])
		expect(invoices.columns[1].href(voucher)).toBe("/desk/sales-invoice/INV-1")
		expect(cells(journals.columns, journal)).toEqual(["20-08-2026", "JV-1", "One", "Credit Note", "Scheme", "₹700.00"])
		expect(cells(journals.columns, { ...journal, amount: 700 })[3]).toBe("Debit Note")
	})
})
