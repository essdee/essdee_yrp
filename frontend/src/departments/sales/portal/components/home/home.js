import { formatDate } from "@/components/list/format"

/** Legacy Home groups; a group shows only the tiles the user may open. */
export const HOME_GROUPS = [
	{
		key: "operations",
		title: "Daily operations",
		description: "The workspaces used to move an order from request to fulfilment.",
		items: ["orders", "order-process", "packing-slips", "return-goods", "fabric-bills"],
	},
	{
		key: "relationships",
		title: "Partners and relationships",
		description: "Customer conversations, agents, suppliers and field teams.",
		items: ["agent", "sales-representative", "supplier"],
	},
	{
		key: "insight",
		title: "Control and insight",
		description: "Monitor demand, stock, accounts and partner programmes.",
		items: ["stock", "accounts", "scheme"],
	},
	{
		key: "tools",
		title: "Business tools",
		description: "Pricing, masters and merchandising utilities.",
		items: ["item-price", "masters", "merchandiser"],
	},
]

export function getGreeting(hour) {
	if (hour < 12) return "Good morning"
	if (hour < 17) return "Good afternoon"
	return "Good evening"
}

export function getFirstName(fullName, user) {
	return fullName?.trim().split(/\s+/)[0] || user || "Partner"
}

export function formatToday(date) {
	const pad = (value) => String(value).padStart(2, "0")
	return formatDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`)
}

export function getHomeGroups(items, groups = HOME_GROUPS) {
	const byName = new Map(items.map((item) => [item.name, item]))
	return groups
		.map((group) => ({ ...group, links: group.items.map((name) => byName.get(name)).filter(Boolean) }))
		.filter((group) => group.links.length)
}
