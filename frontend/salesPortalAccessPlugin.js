import { existsSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { rolldown } from "rolldown"

const FRONTEND_DIR = fileURLToPath(new URL(".", import.meta.url))
const PORTAL_DIR = path.resolve(FRONTEND_DIR, "src/departments/sales/portal")
const VIRTUAL_ID = "virtual:sales-portal-access"
const RESOLVED_VIRTUAL_ID = "\0" + VIRTUAL_ID

const EXTERNAL_STUBS = new Set([
	"vue",
	"pinia",
	"vue-router",
	"reka-ui",
	"socket.io-client",
	"@tanstack/vue-virtual",
	"@tanstack/vue-table",
	"dompurify",
	"html-to-image",
	"cropperjs",
	"@internationalized/date",
	"primevue/config",
])

function resolveFile(base) {
	for (const ext of ["", ".js", "/index.js", ".vue"]) {
		const candidate = base + ext
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
	}
	return null
}

function normalizePath(value) {
	if (typeof value !== "string") return ""
	const trimmed = value.replace(/\/+$/, "")
	return trimmed.startsWith("/") ? trimmed : `/${trimmed}`
}

function joinPartnerPath(parentPath, childPath) {
	if (typeof childPath !== "string") return parentPath
	if (childPath.startsWith("/")) return normalizePath(childPath)
	const base = parentPath === "/" ? "" : parentPath.replace(/\/+$/, "")
	const seg = childPath.replace(/^\/+/, "")
	return normalizePath(seg ? `${base}/${seg}` : base || "/")
}

function serializeAccess(access, workspaceByAccessFn) {
	if (access === undefined) return undefined
	if (Array.isArray(access)) return access.map((item) => serializeAccess(item, workspaceByAccessFn))
	if (typeof access === "function") {
		if (workspaceByAccessFn.has(access)) {
			return { workspace: workspaceByAccessFn.get(access) }
		}
		const src = Function.prototype.toString.call(access)
		if (/\bcanOpenRelay\b/.test(src)) return { fn: "canOpenRelay" }
		if (/\bisInternal\b/.test(src)) return { fn: "isInternal" }
		throw new Error(`salesPortalAccessPlugin: unrecognized access predicate: ${src}`)
	}
	if (access && typeof access === "object") {
		if ("policy" in access) return { policy: access.policy }
		if ("report" in access) return { report: access.report }
		if ("doctype" in access) return { doctype: access.doctype, ...(access.ptype ? { ptype: access.ptype } : {}) }
	}
	throw new Error(`salesPortalAccessPlugin: unrecognized access rule: ${JSON.stringify(access)}`)
}

function serializeMeta(meta, workspaceByAccessFn) {
	const out = {}
	if (meta?.access !== undefined) out.access = serializeAccess(meta.access, workspaceByAccessFn)
	if (meta?.workspace?.key) out.workspaceKey = meta.workspace.key
	if (meta?.list?.key) out.listKey = meta.list.key
	if (meta?.bare) out.bare = true
	if (meta?.public) out.public = true
	return out
}

export async function extractPortalAccessData() {
	const watchedFiles = new Set()
	const entryId = "\0portal-access-entry"

	const bundle = await rolldown({
		input: entryId,
		plugins: [
			{
				name: "portal-access-extract-resolver",
				resolveId(source, importer) {
					if (source === entryId) return entryId
					if (source.endsWith(".vue") || source.endsWith(".css")) return "\0stub-empty"
					if (EXTERNAL_STUBS.has(source) || source.startsWith("primevue/")) return `\0stub-pkg:${source}`
					if (source.startsWith("@/")) {
						const resolved = resolveFile(path.resolve(PORTAL_DIR, source.slice(2)))
						if (!resolved) throw new Error(`salesPortalAccessPlugin: cannot resolve ${source} from ${importer}`)
						if (resolved.endsWith(".vue") || resolved.endsWith(".css")) return "\0stub-empty"
						watchedFiles.add(resolved)
						return resolved
					}
					if (source.startsWith(".") && importer && !importer.startsWith("\0")) {
						const resolved = resolveFile(path.resolve(path.dirname(importer), source))
						if (resolved) {
							if (resolved.endsWith(".vue") || resolved.endsWith(".css")) return "\0stub-empty"
							watchedFiles.add(resolved)
							return resolved
						}
					}
					return null
				},
				load(id) {
					if (id === entryId) {
						return `
							export { routes } from "@/router/routes"
							export { navigation } from "@/config/navigation"
							export { workspaces } from "@/config/workspaces"
							export { getTabAccess } from "@/config/workspaces/tabs"
						`
					}
					if (id === "\0stub-empty") return "export default {};"
					if (id === "\0stub-pkg:vue") {
						return `
							const noop = () => {};
							export const defineAsyncComponent = (fn) => fn;
							export const defineComponent = (def) => def;
							export const h = () => null;
							export const ref = (v) => ({ value: v });
							export const shallowRef = (v) => ({ value: v });
							export const reactive = (v) => v;
							export const computed = (fn) => ({ get value() { return fn(); } });
							export const watch = () => noop;
							export const onMounted = noop;
							export const onBeforeUnmount = noop;
							export const toValue = (v) => (typeof v === "function" ? v() : v?.value ?? v);
							export const triggerRef = noop;
							export const nextTick = () => Promise.resolve();
						`
					}
					if (id === "\0stub-pkg:pinia") {
						return "export const defineStore = () => () => ({});"
					}
					if (id.startsWith("\0stub-pkg:")) {
						return "export default {}; export const io = () => ({});"
					}
					return null
				},
			},
		],
	})

	const { output } = await bundle.generate({ format: "cjs", codeSplitting: false })
	await bundle.close()

	const mod = { exports: {} }
	const fn = new Function("module", "exports", "require", "BroadcastChannel", output[0].code)
	fn(mod, mod.exports, () => ({}), undefined)

	const { routes, navigation, workspaces, getTabAccess } = mod.exports
	const workspaceByAccessFn = new Map(workspaces.map((ws) => [ws.access, ws.key]))

	const workspacesAccess = {}
	const listPrefetch = {}
	for (const ws of workspaces) {
		workspacesAccess[ws.key] = {
			gate: serializeAccess(ws.gate, workspaceByAccessFn) ?? { allow: true },
			tabAccesses: ws.tabs.map((tab) => serializeAccess(getTabAccess(tab), workspaceByAccessFn) ?? { allow: true }),
		}
		listPrefetch[ws.key] = ws.tabs.map((tab) => {
			const entry = {
				key: tab.key,
				type: tab.type,
				access: serializeAccess(getTabAccess(tab), workspaceByAccessFn) ?? { allow: true },
				default: tab.default === true ? true : (serializeAccess(tab.default, workspaceByAccessFn) ?? false),
			}
			if (tab.panelQuery?.length) entry.panelQuery = [...tab.panelQuery]
			if (tab.type === "list" && tab.list && !tab.list.localState) {
				const listTabs = tab.list.tabs ?? []
				const targetTab = tab.fixedTab
					? listTabs.find((item) => item.key === tab.fixedTab)
					: (listTabs.find((item) => item.default) ?? listTabs[0])
				if (targetTab?.api?.__method && tab.list.sort) {
					entry.listKey = tab.list.key
					entry.tabKey = targetTab.key
					entry.method = targetTab.api.__method
					entry.sort = `${tab.list.sort.fieldname} ${tab.list.sort.order}`
					entry.pageLength = tab.list.pageLengths?.[0] ?? 20
					entry.unpaged = Boolean(targetTab.unpaged)
					if (tab.list.serverSearch) entry.serverSearch = true
				}
			}
			if (tab.preloadCount && tab.list && tab.fixedTab) {
				const countTab = tab.list.tabs?.find((item) => item.key === tab.fixedTab)
				if (countTab?.count?.__method) {
					entry.preloadCount = {
						listKey: tab.list.key,
						tabKey: tab.fixedTab,
						method: countTab.count.__method,
					}
				}
			}
			return entry
		})
	}

	const navAccess = navigation.map((entry) => ({
		name: entry.name,
		label: entry.label,
		icon: entry.icon,
		to: entry.to,
		access: serializeAccess(entry.access, workspaceByAccessFn),
	}))

	const routeAccess = { byName: {}, byPath: {} }
	function collectRoutes(routeList, parentPath = "") {
		for (const route of routeList) {
			const fullPath = joinPartnerPath(parentPath, route.path ?? "")
			const meta = serializeMeta(route.meta ?? {}, workspaceByAccessFn)
			if (route.name) routeAccess.byName[route.name] = meta
			const isShellRoot = route.path === "/" && Array.isArray(route.children)
			if (!isShellRoot && fullPath) {
				routeAccess.byPath[fullPath] = meta
				const aliases = route.alias ? (Array.isArray(route.alias) ? route.alias : [route.alias]) : []
				for (const alias of aliases) {
					routeAccess.byPath[joinPartnerPath(parentPath, alias)] = meta
				}
			}
			if (Array.isArray(route.children)) collectRoutes(route.children, fullPath)
		}
	}
	collectRoutes(routes)

	return {
		watchedFiles: [...watchedFiles],
		data: {
			PORTAL_NAV_ACCESS: navAccess,
			PORTAL_WORKSPACES_ACCESS: workspacesAccess,
			PORTAL_ROUTE_ACCESS: routeAccess,
			PORTAL_LIST_PREFETCH: listPrefetch,
		},
	}
}

export function salesPortalAccessPlugin() {
	let cached = null

	return {
		name: "essdee-sales-portal-access",
		buildStart() {
			cached = null
		},
		resolveId(id) {
			if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID
			return null
		},
		async load(id) {
			if (id !== RESOLVED_VIRTUAL_ID) return null
			if (!cached) cached = await extractPortalAccessData()
			for (const file of cached.watchedFiles) {
				this.addWatchFile(file)
			}
			const { PORTAL_NAV_ACCESS, PORTAL_WORKSPACES_ACCESS, PORTAL_ROUTE_ACCESS, PORTAL_LIST_PREFETCH } = cached.data
			return [
				`export const PORTAL_NAV_ACCESS = ${JSON.stringify(PORTAL_NAV_ACCESS)}`,
				`export const PORTAL_WORKSPACES_ACCESS = ${JSON.stringify(PORTAL_WORKSPACES_ACCESS)}`,
				`export const PORTAL_ROUTE_ACCESS = ${JSON.stringify(PORTAL_ROUTE_ACCESS)}`,
				`export const PORTAL_LIST_PREFETCH = ${JSON.stringify(PORTAL_LIST_PREFETCH)}`,
			].join("\n")
		},
		handleHotUpdate(ctx) {
			if (ctx.file.startsWith(PORTAL_DIR)) {
				cached = null
			}
		},
	}
}
