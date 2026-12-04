import { callMethod } from "./frappe.js"

const METHOD = "essdee_yrp.fabric_bill.api"

export const getFabricBills = ({ status = "", search = "", start = 0, pageLength = 20 } = {}) => callMethod(`${METHOD}.get_fabric_bills`, { status: status || null, search: search || null, start, page_length: pageLength })
export const getFabricBill = (name) => callMethod(`${METHOD}.get_fabric_bill`, { name })
export const linkFabricBillWorkOrder = (fabricBill, workOrder) => callMethod(`${METHOD}.link_work_order`, { fabric_bill: fabricBill, work_order: workOrder })
export const closeFabricBill = (fabricBill) => callMethod(`${METHOD}.close_bill`, { fabric_bill: fabricBill })
export const getFabricBillWorkOrderDefaults = (fabricBill) => callMethod(`${METHOD}.get_work_order_defaults`, { fabric_bill: fabricBill })
export const searchFabricBillWorkOrders = (fabricBill, text = "", pageLength = 20) => callMethod(`${METHOD}.search_work_orders`, { doctype: "YRP Work Order", txt: text, searchfield: "name", start: 0, page_len: pageLength, filters: { fabric_bill: fabricBill } })
