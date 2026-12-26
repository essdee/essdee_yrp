/** Copy only editable fields, preserving Fusion's source date and issued quantities. */
export function productDraft(detail) {
	const { doc, editor_items } = JSON.parse(JSON.stringify(detail))
	return {
		target_type: doc.target_type,
		sales_person: doc.sales_person || "",
		customer: doc.customer || "",
		sales_partner: doc.sales_partner || "",
		posting_date: doc.posting_date,
		product_type: doc.product_type,
		price_list: doc.price_list,
		remarks: doc.remarks || "",
		items: editor_items,
	}
}

/** Fusion labels goods in transit as Pending while storing Dispatched. */
export function productStatus(status) {
	return status === "Dispatched" ? "Pending" : status
}
