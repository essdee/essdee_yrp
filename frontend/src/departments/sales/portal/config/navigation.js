import { pageLists } from "./lists"
import { workspaces } from "./workspaces"

/** Sidebar and bottom-nav order: Fusion's `config/navigation.json` sidebar order. */
const NAV_ORDER = [
	"orders",
	"order-process",
	"packing-slips",
	"stock",
	"scheme",
	"accounts",
	"supplier",
	"agent",
	"return-goods",
	"sales-representative",
	"distributor-stock",
	"masters",
	"merchandiser",
	"fabric-bills",
	"audit",
]

/** Fusion pages that are not workspaces or page lists. */
const pages = [
	{ key: "order-process", label: "Process Order", description: "Categorise and fulfil demand", icon: "package", access: { policy: "pages.orderProcess" } },
]

const entries = Object.fromEntries([...workspaces, ...pageLists, ...pages].map((entry) => [entry.key, entry]))

/** Legacy Fusion has no Home item; the brand mark links home. */
export const navigation = NAV_ORDER.map((key) => entries[key]).map((entry) => ({
	name: entry.key,
	label: entry.label,
	description: entry.tileDescription ?? entry.description,
	icon: entry.navIcon ?? entry.icon,
	to: { name: entry.key },
	access: entry.navAccess ? [entry.navAccess, entry.access] : entry.access,
}))
