import { createApi } from "./client"

const api = createApi("essdee_yrp_partner.api.sales_rep")

/** One visit for the Visit Details dialog: names, order boxes per product, location point. */
export const getVisit = (name) => api.get("get_visit", { name })
/** Sales Person detail header: the person's `sales_person_name`. */
export const getSalesPersonLabel = (name) => api.get("get_sales_person_label", { name }, { toastErrors: true })
/** Fusion's Sales Person picker: `[{value, label, description}]` matched on name or ID. */
export const searchSalesPersons = (txt, { signal } = {}) => api.get("search_sales_persons", { txt }, { signal })
export const getAttendance = (filters) => api.get("get_attendance", { filters })
export const getAttendanceDay = (sales_person, date) => api.get("get_attendance_day", { sales_person, date })
export const saveAttendance = (sales_person, date, values) => api.post("save_attendance", { sales_person, date, values })
const toast = { toastErrors: true }
export const getSalesPerson = (name) => api.get("get_sales_person", { name }, toast)
export const createSalesPerson = (values) => api.post("create_sales_person", { values }, toast)
export const updateSalesPerson = (name, values, modified) => api.post("update_sales_person", { name, values, modified }, toast)
export const saveSalesPersonContact = (salesPerson, values, name, modified) =>
	api.post("save_sales_person_contact", { sales_person: salesPerson, values, name, modified }, toast)
export const removeSalesPersonContact = (salesPerson, name) => api.post("remove_sales_person_contact", { sales_person: salesPerson, name }, toast)
export const getDailySummaries = (filters) => api.get("get_daily_summaries", filters)
export const getDailySummary = (date) => api.get("get_daily_summary", { date })
export const setDailySummaryStatus = (date, status) => api.post("set_daily_summary_status", { date, status })
/** EYP Salesman Product list and its count, for the list kit. */
export const salesmanProductsApi = api.listPair("get_salesman_products")
export const getSalesmanProduct = (name) => api.get("get_salesman_product", { name })
export const saveSalesmanProduct = (form, name) => api.post("save_salesman_product", { form, name })
export const salesmanProductAction = (name, action, values) => api.post("salesman_product_action", { name, action, values })
