import { describe, expect, it } from "vitest"
import { getInvoicePdfUrl } from "./invoices"
import { getPriceListPrintUrl } from "./masters"
import { getEwaybillPdfUrl, getPackingSlipPrintUrl } from "./packing-slips"

const query = (url) => Object.fromEntries(new URL(url, "http://portal").searchParams)
const path = (url) => new URL(url, "http://portal").pathname

describe("print URLs", () => {
	it("serve packing slip, e-Waybill and invoice prints through partner APIs", () => {
		const slip = getPackingSlipPrintUrl("PS/0001", "html")
		expect(path(slip)).toBe("/api/method/essdee_yrp_partner.api.packing_slips.download_document")
		expect(query(slip)).toEqual({ name: "PS/0001", format: "html" })
		expect(path(getEwaybillPdfUrl("PS/0001"))).toBe("/api/method/essdee_yrp_partner.api.packing_slips.download_ewaybill")
		const invoice = getInvoicePdfUrl("SINV & 1")
		expect(path(invoice)).toBe("/api/method/essdee_yrp_partner.api.invoices.download_invoice")
		expect(query(invoice)).toEqual({ name: "SINV & 1" })
	})

	it("sends the price list letter head only when one is chosen", () => {
		expect(path(getPriceListPrintUrl("Retail"))).toBe("/api/method/essdee_yrp_partner.api.masters.print_price_list")
		expect(query(getPriceListPrintUrl("Retail"))).toEqual({ name: "Retail", filters: "[]" })
		expect(query(getPriceListPrintUrl("Retail", [["name", "=", "T1"]], "Essdee"))).toEqual({ name: "Retail", filters: '[["name","=","T1"]]', letter_head: "Essdee" })
		expect(query(getPriceListPrintUrl("Retail", [], undefined, "Box"))).toEqual({ name: "Retail", filters: "[]", display_uom: "Box" })
		expect(query(getPriceListPrintUrl("Retail", [], "Test Letterhead", "Box"))).toEqual({ name: "Retail", filters: "[]", letter_head: "Test Letterhead", display_uom: "Box" })
	})
})
