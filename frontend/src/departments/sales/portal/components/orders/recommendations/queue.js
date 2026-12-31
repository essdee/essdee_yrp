export const PAGE_LENGTH = 100
const MAX_ROWS = 500
const MAX_PAGES = 50

/** The list filters Fusion's queue sends: the host's customers, sales partner and order type. */
export function getQueueFilters({ customers = [], salesPartner = "", orderType = "" } = {}) {
	return [
		...(customers.length ? [["customer", "in", customers]] : []),
		...(salesPartner ? [["sales_partner", "=", salesPartner]] : []),
		...(orderType ? [["order_type", "=", orderType]] : []),
	]
}

/** Fusion loadQueue: pages of 100 until a short page, at most 500 rows or 50 pages. */
export async function loadQueue(fetchPage, filters) {
	const rows = []
	for (let page = 0; page < MAX_PAGES && rows.length < MAX_ROWS; page += 1) {
		const batch = (await fetchPage(filters, { start: page * PAGE_LENGTH, pageLength: PAGE_LENGTH })) ?? []
		rows.push(...batch)
		if (batch.length < PAGE_LENGTH) break
	}
	return rows
}

export const tierTone = (tier) => (tier === "Recommend" ? "green" : "orange")
