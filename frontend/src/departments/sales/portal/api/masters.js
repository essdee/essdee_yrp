import { createApi } from "./client"

export const MASTERS_MODULE = "essdee_yrp_partner.api.masters"
const api = createApi(MASTERS_MODULE)
const toast = { toastErrors: true }
const get = (method, args, options) => api.get(method, args, { ...toast, ...options })
const post = (method, args, options) => api.post(method, args, { ...toast, ...options })

export const customersApi = api.listPair("get_customers")
export const templatesApi = api.listPair("get_templates")
export const priceListsApi = api.listPair("get_price_lists")
export const schemesApi = api.listPair("get_schemes")
export const schemeItemGroupsApi = api.listPair("get_scheme_item_groups")
export const salesPartnersApi = api.listPair("get_sales_partners")

export const getCustomer = (name) => get("get_customer", { name })
export const createCustomer = (values) => post("create_customer", { values })
export const updateCustomer = (name, values, modified) => post("update_customer", { name, values, modified })
export const setCustomerDisabled = (name, disabled, modified) => post("set_customer_disabled", { name, disabled: disabled ? 1 : 0, modified })
export const saveCustomerAddress = (customer, values, name, modified) => post("save_customer_address", { customer, values, name, modified })
export const saveCustomerContact = (customer, values, name, modified) => post("save_customer_contact", { customer, values, name, modified })
export const removeCustomerLink = (customer, doctype, name) => post("remove_customer_link", { customer, doctype, name })

export const getSalesPartner = (name) => get("get_sales_partner", { name })
export const createSalesPartner = (values) => post("create_sales_partner", { values })
export const updateSalesPartner = (name, values, modified) => post("update_sales_partner", { name, values, modified })
export const saveSalesPartnerContact = (salesPartner, values, name, modified) =>
	post("save_sales_partner_contact", { sales_partner: salesPartner, values, name, modified })
export const removeSalesPartnerContact = (salesPartner, name) => post("remove_sales_partner_contact", { sales_partner: salesPartner, name })

export const getTemplate = (name) => get("get_template", { name, include_prices: 0 })
export const getMasterTemplate = (name) => get("get_master_template", { name })
export const createTemplate = (values) => post("create_template", { values })
export const updateTemplate = (name, values, modified) => post("update_template", { name, values, modified })
/** Item dialog writes (Fusion ItemDetailDialog); the caller toasts their errors with Fusion's titles. */
const quiet = { toastErrors: false }
export const updateTemplateCategorization = (name, modified, { categories, tags }) =>
	post("update_template_categorization", { name, modified, categories, tags }, quiet)
export const createItemTag = (tag) => post("create_item_tag", { tag }, quiet)
export const uploadTemplateMedia = (name, field, filename, content) =>
	post("upload_template_media", { name, field, filename, content }, { ...quiet, timeout: 300_000 })
export const deleteTemplateMedia = (name, field, rows) => post("delete_template_media", { name, field, rows }, quiet)
export const reorderCatalogueImages = (name, rows) => post("reorder_catalogue_images", { name, rows }, quiet)

export const getPriceList = (name) => get("get_price_list", { name })
export const createPriceList = (values) => post("create_price_list", { values })
export const updatePriceList = (name, values, modified) => post("update_price_list", { name, values, modified })
export const getPriceGrid = (args, { signal } = {}) => get("get_price_grid", args, { signal })
export const getPriceGridCount = (args, { signal } = {}) => get("get_price_grid_count", args, { signal })
export const savePrices = (priceList, changes) => post("save_prices", { price_list: priceList, changes }, { timeout: 120_000 })


export const getScheme = (name) => get("get_scheme", { name })
export const createScheme = (values) => post("create_scheme", { values })
export const updateScheme = (name, values, modified) => post("update_scheme", { name, values, modified })
export const getSchemeItemGroup = (name) => get("get_scheme_item_group", { name })
export const createSchemeItemGroup = (values) => post("create_scheme_item_group", { values })
export const updateSchemeItemGroup = (name, values, modified) => post("update_scheme_item_group", { name, values, modified })

/** Excel of the filtered prices in the selected display unit, else the order unit. */
export function getPriceFileUrl(priceList, filters, displayUom) {
	const params = new URLSearchParams({ price_list: priceList, filters: JSON.stringify(filters ?? []) })
	if (displayUom) params.set("display_uom", displayUom)
	return `/api/method/${MASTERS_MODULE}.download_price_file?${params}`
}

/** PDF of the filtered prices in the selected display unit, with the selected or default letterhead. */
export function getPriceListPrintUrl(priceList, filters, letterHead, displayUom) {
	const params = new URLSearchParams({ name: priceList, filters: JSON.stringify(filters ?? []) })
	if (letterHead) params.set("letter_head", letterHead)
	if (displayUom) params.set("display_uom", displayUom)
	return `/api/method/${MASTERS_MODULE}.print_price_list?${params}`
}
