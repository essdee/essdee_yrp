import { cuttingRatiosList } from "@/config/lists/cutting-ratios"
import { withListDefaults } from "@/config/lists/defaults"

const ratios = withListDefaults(cuttingRatiosList)

/** Fusion /merchandiser: the Cutting Ratio list; /merchandiser/:name opens its editor. */
export const merchandiserWorkspace = {
	key: "merchandiser",
	path: "merchandiser",
	label: "Merchandiser",
	title: "Merchandiser",
	subtitle: "Customer requirement capture and merchandising activity",
	description: "CRC and merchandising work",
	icon: "scissors",
	gate: ratios.access,
	tabless: true,
	actions: [{ key: "create", label: "New", icon: "plus", to: { name: "merchandiser-new" }, access: { policy: "routePolicies.merchandiserCreate" } }],
	tabs: [{ key: "all", label: "Cutting Ratios", type: "list", list: ratios, fixedTab: "all", badge: "records", detailPath: "details/:name", default: true }],
}
