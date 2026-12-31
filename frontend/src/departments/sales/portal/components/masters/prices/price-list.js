export const USES = { Selling: { selling: 1, buying: 0 }, Buying: { selling: 0, buying: 1 }, "Selling and Buying": { selling: 1, buying: 1 } }

function getUse(priceList) {
	if (priceList.selling && priceList.buying) return "Selling and Buying"
	return priceList.buying ? "Buying" : "Selling"
}

/** The form view of a Price List: one Used For instead of two checks. */
export function fromPriceList(priceList) {
	if (!priceList) return { price_list_name: "", currency: "INR", used_for: "Selling", enabled: true }
	return {
		price_list_name: priceList.price_list_name,
		currency: priceList.currency,
		used_for: getUse(priceList),
		enabled: Boolean(priceList.enabled),
	}
}

/** API values; an edit sends only what changed. */
export function toPriceListValues(form, priceList) {
	const values = {
		currency: form.currency,
		...USES[form.used_for],
		enabled: form.enabled ? 1 : 0,
	}
	if (!priceList) return { price_list_name: form.price_list_name.trim(), ...values }
	return Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== priceList[field]))
}
