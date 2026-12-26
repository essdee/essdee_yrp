import { canAccessItem } from "@/permissions"
import { getVisibleTabs } from "./tabs"

const TAB_TYPES = { list: "list", report: "report", component: "component" }
const cache = new WeakMap()

/** Unique tab keys, and each tab carries the list, report or component its type needs. */
export function validateWorkspace(workspace) {
	const keys = workspace.tabs.map((tab) => tab.key)
	if (new Set(keys).size !== keys.length) throw new Error(`${workspace.key}: duplicate tab keys`)
	for (const tab of workspace.tabs) {
		const field = TAB_TYPES[tab.type]
		if (!field || !tab[field]) throw new Error(`${workspace.key}.${tab.key}: a ${tab.type} tab needs "${field ?? "type"}"`)
	}
	return workspace
}

/** A workspace opens when its own gate passes and at least one tab is visible; memoized so direct and barrel imports share identity. */
export function withWorkspaceDefaults(workspace) {
	if (cache.has(workspace)) return cache.get(workspace)
	validateWorkspace(workspace)
	const config = { ...workspace }
	config.access = () => canAccessItem({ access: workspace.gate }) && getVisibleTabs(config).length > 0
	cache.set(workspace, config)
	return config
}
